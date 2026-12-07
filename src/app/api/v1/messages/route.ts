import { NextRequest, NextResponse } from "next/server";
import {
  acquireStreamSlot,
  authenticateGatewayKey,
  calculateUsageCost,
  checkGatewayRateLimit,
  deductKeyBalance,
  estimateMinimumRequestCost,
  estimatePromptTokens,
  estimateTokensFromText,
  getClaudeFallbackModels,
  getLiveUsdIdrRate,
  getPublicPortalUrl,
  getUpstreamEngineStatus,
  MAX_CONCURRENT_STREAMS,
  recordUsageLog,
  releaseStreamSlot,
  resolveUpstreamModelAlias,
  sanitizeUpstreamErrorMessage,
} from "@/lib/gateway";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

function anthropicError(status: number, type: string, message: string) {
  return NextResponse.json(
    {
      type: "error",
      error: {
        type,
        message,
      },
    },
    { status, headers: CORS_HEADERS }
  );
}

/**
 * Endpoint Anthropic Messages Native (`POST /api/v1/messages` & rewrite `POST /v1/messages`)
 * untuk kompatibilitas langsung Claude Code CLI dan Anthropic SDK resmi.
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("x-api-key") || req.headers.get("authorization");
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const auth = await authenticateGatewayKey(authHeader, clientIp);
  if (!auth.ok || !auth.keyRecord || !auth.keyHash) {
    const status = auth.status || 401;
    const errType =
      status === 402
        ? "insufficient_quota"
        : status === 403
        ? "permission_error"
        : "authentication_error";
    return anthropicError(status, errType, auth.error || "API Key tidak valid.");
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return anthropicError(400, "invalid_request_error", "Payload JSON harus berupa objek.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return anthropicError(400, "invalid_request_error", "Format JSON tidak valid dalam body request.");
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return anthropicError(
      400,
      "invalid_request_error",
      "Parameter 'messages' wajib diisi berupa array riwayat percakapan."
    );
  }

  if (body.messages.length > 200) {
    return anthropicError(
      400,
      "invalid_request_error",
      "Jumlah pesan maksimal per permintaan adalah 200 pesan."
    );
  }

  const requestedModel =
    typeof body.model === "string" && body.model.trim()
      ? body.model.trim().slice(0, 100)
      : "claude-opus-5-5";

  const { rate: activeUsdRate } = await getLiveUsdIdrRate();
  const estimatedInputTokens = estimatePromptTokens(body.messages);
  const minRequiredIdr = estimateMinimumRequestCost(requestedModel, estimatedInputTokens, activeUsdRate);

  if (auth.keyRecord.balanceIdr < minRequiredIdr) {
    return anthropicError(
      402,
      "insufficient_quota",
      `Saldo kredit Anda (Rp ${auth.keyRecord.balanceIdr}) tidak mencukupi estimasi biaya minimum request ini (Rp ${minRequiredIdr}). Silakan lakukan top-up di ${getPublicPortalUrl()}`
    );
  }

  const rateCheck = checkGatewayRateLimit(auth.keyHash, requestedModel);
  if (rateCheck.limited) {
    return anthropicError(
      429,
      "rate_limit_error",
      `Batas laju permintaan (Rate Limit ${rateCheck.rpmLimit} req/menit) terlampaui untuk kunci API ini.`
    );
  }

  if (!acquireStreamSlot(auth.keyHash)) {
    return anthropicError(
      429,
      "rate_limit_error",
      `Batas konkurensi maksimal (${MAX_CONCURRENT_STREAMS} stream simultan per API Key) tercapai.`
    );
  }

  let slotReleased = false;
  const freeSlot = () => {
    if (!slotReleased && auth.keyHash) {
      slotReleased = true;
      releaseStreamSlot(auth.keyHash);
    }
  };

  const engineStatus = getUpstreamEngineStatus();
  const engineKey =
    process.env.UPSTREAM_ENGINE_KEY?.trim() ||
    process.env.TOKOTOKENAI_API_KEY?.trim() ||
    "";

  if (!engineKey) {
    freeSlot();
    return anthropicError(
      503,
      "api_error",
      "Master API Key LLM (UPSTREAM_ENGINE_KEY) belum dikonfigurasi oleh tim developer."
    );
  }

  const normalizedMaxTokens =
    typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens)
      ? Math.min(Math.max(1, Math.round(body.max_tokens)), 32768)
      : 4096;

  const upstreamModel = resolveUpstreamModelAlias(requestedModel);
  const candidates = getClaudeFallbackModels(upstreamModel);

  const upstreamHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${engineKey}`,
    "x-api-key": engineKey,
    "anthropic-version": req.headers.get("anthropic-version") || "2023-06-01",
    "x-juragan-client-key": auth.keyHash,
    "x-juragan-retail-origin": "juragan-token-web",
  };

  try {
    const TOTAL_BUDGET_MS = 20_000;
    const PER_ATTEMPT_TIMEOUT_MS = 7_500;
    const startedAt = Date.now();

    let upstreamRes: Response | null = null;
    let usedUpstreamModel = upstreamModel;
    let lastStatus = 502;
    let lastType = "api_error";
    let lastMessage = "";

    for (const candidate of candidates) {
      const remainingMs = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remainingMs < 1500) {
        break;
      }

      const upstreamPayload = {
        ...body,
        model: candidate,
        max_tokens: normalizedMaxTokens,
      };
      const attemptTimeoutMs = Math.min(PER_ATTEMPT_TIMEOUT_MS, remainingMs);
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), attemptTimeoutMs);

      let res: Response;
      try {
        res = await fetch(`${engineStatus.engineUrl}/messages`, {
          method: "POST",
          headers: upstreamHeaders,
          body: JSON.stringify(upstreamPayload),
          signal: ac.signal,
        });
      } catch {
        clearTimeout(timer);
        lastStatus = 504;
        lastType = "overloaded_error";
        lastMessage =
          "Engine upstream sedang melambat/timeout. Silakan coba kembali sesaat lagi.";
        continue;
      }
      clearTimeout(timer);

      if (res.ok) {
        upstreamRes = res;
        usedUpstreamModel = candidate;
        break;
      }

      lastStatus = res.status;
      const errBody = (await res.json().catch(() => ({}))) as {
        type?: string;
        message?: string;
        error?: { message?: string; type?: string };
      };
      lastMessage = sanitizeUpstreamErrorMessage(
        String(errBody?.error?.message || errBody?.message || "")
      );
      lastType = errBody?.error?.type || errBody?.type || "api_error";

      const isRetryable =
        res.status === 503 ||
        res.status === 502 ||
        res.status === 404 ||
        res.status === 500 ||
        res.status === 429;
      if (!isRetryable) {
        break;
      }
    }

    if (!upstreamRes) {
      freeSlot();
      return anthropicError(
        lastStatus,
        lastType,
        lastMessage || `Engine upstream mengembalikan status ${lastStatus}.`
      );
    }

    const isStream = Boolean(body.stream);
    if (isStream && upstreamRes.body) {
      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      let accumulatedText = "";
      let inputTokens = estimatedInputTokens;
      let outputTokens = 0;

      const passthrough = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                const finalOut = outputTokens || Math.max(10, estimateTokensFromText(accumulatedText));
                const costIdr = calculateUsageCost(requestedModel, inputTokens, finalOut, activeUsdRate);
                const remainingBal = await deductKeyBalance(auth.keyHash!, costIdr);
                await recordUsageLog({
                  keyHash: auth.keyHash!,
                  keyLast4: auth.keyRecord!.last4,
                  model: requestedModel,
                  provider: "anthropic",
                  promptTokens: inputTokens,
                  completionTokens: finalOut,
                  totalTokens: inputTokens + finalOut,
                  costIdr,
                  remainingBalanceIdr: remainingBal,
                }).catch(() => undefined);
                controller.close();
                break;
              }
              const chunkStr = decoder.decode(value, { stream: true });
              accumulatedText += chunkStr;
              const inMatch = chunkStr.match(/"input_tokens":(\d+)/);
              if (inMatch) inputTokens = Number(inMatch[1]);
              const outMatch = chunkStr.match(/"output_tokens":(\d+)/);
              if (outMatch) outputTokens = Number(outMatch[1]);
              controller.enqueue(value);
            }
          } catch (err) {
            controller.error(err);
          } finally {
            freeSlot();
          }
        },
        cancel() {
          freeSlot();
          reader.cancel().catch(() => undefined);
        },
      });

      return new Response(passthrough, {
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
          "x-juragan-model": requestedModel,
          "x-juragan-upstream-model": usedUpstreamModel,
          "x-juragan-usd-rate": String(activeUsdRate),
        },
      });
    }

    const data = (await upstreamRes.json()) as {
      usage?: { input_tokens?: number; output_tokens?: number };
      content?: Array<{ text?: string }>;
    };
    const promptTokens = data.usage?.input_tokens || estimatedInputTokens;
    const textReply = Array.isArray(data.content)
      ? data.content.map((c) => c.text || "").join("")
      : "";
    const completionTokens =
      data.usage?.output_tokens || Math.max(10, estimateTokensFromText(textReply));
    const totalTokens = promptTokens + completionTokens;
    const costIdr = calculateUsageCost(requestedModel, promptTokens, completionTokens, activeUsdRate);
    const remainingBal = await deductKeyBalance(auth.keyHash, costIdr);

    await recordUsageLog({
      keyHash: auth.keyHash,
      keyLast4: auth.keyRecord.last4,
      model: requestedModel,
      provider: "anthropic",
      promptTokens,
      completionTokens,
      totalTokens,
      costIdr,
      remainingBalanceIdr: remainingBal,
    }).catch(() => undefined);

    freeSlot();

    return NextResponse.json(data, {
      headers: {
        ...CORS_HEADERS,
        "x-juragan-model": requestedModel,
        "x-juragan-upstream-model": usedUpstreamModel,
        "x-juragan-usd-rate": String(activeUsdRate),
        "x-juragan-cost-idr": String(costIdr),
        "x-juragan-balance-remaining-idr": String(remainingBal),
      },
    });
  } catch (err) {
    freeSlot();
    console.error("[ANTHROPIC GATEWAY ERROR]", err);
    return anthropicError(
      502,
      "api_error",
      "Gagal terhubung ke engine upstream Anthropic. Silakan coba kembali sesaat lagi."
    );
  }
}
