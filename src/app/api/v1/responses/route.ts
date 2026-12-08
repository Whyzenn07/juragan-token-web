import { NextRequest, NextResponse } from "next/server";
import {
  acquireStreamSlot,
  authenticateGatewayKey,
  calculateUsageCost,
  checkGatewayRateLimit,
  deductKeyBalance,
  estimateMinimumRequestCost,
  estimateResponsesInputTokens,
  estimateTokensFromText,
  getLivePricingMap,
  getLiveUsdIdrRate,
  getPublicPortalUrl,
  getUpstreamEngineStatus,
  MAX_CONCURRENT_STREAMS,
  normalizeUpstreamErrorStatus,
  recordUsageLog,
  releaseStreamSlot,
  resolveResponsesUpstreamModel,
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

function openaiError(status: number, message: string, type: string, code: string) {
  return NextResponse.json(
    {
      error: {
        message,
        type,
        param: null,
        code,
      },
    },
    { status, headers: CORS_HEADERS }
  );
}

type ResponsesUsage = {
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
};

type ResponsesStreamEvent = {
  usage?: ResponsesUsage;
  response?: { usage?: ResponsesUsage };
  delta?: unknown;
};

type NonStreamResponsesPayload = {
  usage?: ResponsesUsage;
  output_text?: string;
  output?: Array<{
    content?: Array<{ text?: string; value?: string }>;
  }>;
};

function extractNonStreamOutputText(data: NonStreamResponsesPayload): string {
  if (typeof data.output_text === "string" && data.output_text) {
    return data.output_text;
  }
  if (!Array.isArray(data.output)) return "";
  const parts: string[] = [];
  for (const item of data.output) {
    if (!item || !Array.isArray(item.content)) continue;
    for (const block of item.content) {
      if (typeof block?.text === "string") parts.push(block.text);
      else if (typeof block?.value === "string") parts.push(block.value);
    }
  }
  return parts.join("");
}

/**
 * Endpoint OpenAI Responses API Native (`POST /api/v1/responses` & rewrite `POST /v1/responses`)
 * untuk kompatibilitas penuh OpenAI Codex CLI (`wire_api = "responses"`).
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || req.headers.get("x-api-key");
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const auth = await authenticateGatewayKey(authHeader, clientIp);
  if (!auth.ok || !auth.keyRecord || !auth.keyHash) {
    const status = auth.status || 401;
    const type =
      status === 402
        ? "insufficient_quota"
        : status === 403
        ? "permission_error"
        : "invalid_request_error";
    const code =
      status === 402
        ? "insufficient_quota"
        : status === 403
        ? "ip_not_whitelisted_or_inactive"
        : "invalid_api_key";
    return openaiError(status, auth.error || "API Key tidak valid.", type, code);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return openaiError(
        400,
        "Payload JSON harus berupa objek.",
        "invalid_request_error",
        "invalid_json"
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return openaiError(
      400,
      "Format JSON tidak valid dalam body request.",
      "invalid_request_error",
      "invalid_json"
    );
  }

  if (body.input === undefined && typeof body.previous_response_id !== "string") {
    return openaiError(
      400,
      "Parameter 'input' wajib diisi untuk OpenAI Responses API.",
      "invalid_request_error",
      "missing_input"
    );
  }

  const requestedModel =
    typeof body.model === "string" && body.model.trim()
      ? body.model.trim().slice(0, 100)
      : "gpt-6.2-astra";

  const [{ rate: activeUsdRate }] = await Promise.all([
    getLiveUsdIdrRate(),
    getLivePricingMap().catch(() => null),
  ]);
  const estimatedInputTokens = estimateResponsesInputTokens(body.input, body.instructions);
  const minRequiredIdr = estimateMinimumRequestCost(requestedModel, estimatedInputTokens, activeUsdRate);

  if (auth.keyRecord.balanceIdr < minRequiredIdr) {
    return openaiError(
      402,
      `Saldo kredit Anda (Rp ${auth.keyRecord.balanceIdr}) tidak mencukupi estimasi biaya minimum request ini (Rp ${minRequiredIdr}). Silakan lakukan top-up di ${getPublicPortalUrl()}`,
      "insufficient_quota",
      "insufficient_quota"
    );
  }

  const rateCheck = checkGatewayRateLimit(auth.keyHash, requestedModel);
  if (rateCheck.limited) {
    return openaiError(
      429,
      `Batas laju permintaan (Rate Limit ${rateCheck.rpmLimit} req/menit) terlampaui untuk kunci API ini.`,
      "rate_limit_error",
      "rate_limit_exceeded"
    );
  }

  if (!acquireStreamSlot(auth.keyHash)) {
    return openaiError(
      429,
      `Batas konkurensi maksimal (${MAX_CONCURRENT_STREAMS} stream simultan per API Key) tercapai.`,
      "rate_limit_error",
      "too_many_concurrent_requests"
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
    return openaiError(
      503,
      "Master API Key LLM (UPSTREAM_ENGINE_KEY) belum dikonfigurasi oleh tim developer.",
      "server_error",
      "upstream_not_configured"
    );
  }

  const upstreamModel = resolveResponsesUpstreamModel(requestedModel);
  const upstreamPayload = {
    ...body,
    model: upstreamModel,
  };
  const search = req.nextUrl.search || "";

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 25_000);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(`${engineStatus.engineUrl}/responses${search}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${engineKey}`,
        "x-juragan-client-key": auth.keyHash,
        "x-juragan-retail-origin": "juragan-token-web",
      },
      body: JSON.stringify(upstreamPayload),
      signal: ac.signal,
    });
  } catch {
    clearTimeout(timer);
    freeSlot();
    return openaiError(
      504,
      "Engine upstream sedang melambat/timeout. Silakan coba kembali sesaat lagi.",
      "server_error",
      "upstream_timeout"
    );
  }
  clearTimeout(timer);

  if (!upstreamRes.ok) {
    freeSlot();
    const errBody = (await upstreamRes.json().catch(() => ({}))) as {
      message?: string;
      error?: { message?: string; type?: string; code?: string };
    };
    const msg = sanitizeUpstreamErrorMessage(
      String(errBody?.error?.message || errBody?.message || `Engine upstream mengembalikan status ${upstreamRes.status}.`)
    );
    const normalized = normalizeUpstreamErrorStatus(upstreamRes.status, msg);
    return openaiError(
      normalized.status,
      msg || `Engine upstream mengembalikan status ${upstreamRes.status}.`,
      normalized.status === 503 ? normalized.openaiType : errBody?.error?.type || "api_error",
      normalized.status === 503 ? normalized.openaiCode : errBody?.error?.code || "upstream_error"
    );
  }

  try {
    const isStream = Boolean(body.stream);
    if (isStream && upstreamRes.body) {
      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let deltaChars = 0;
      let inputTokens = estimatedInputTokens;
      let outputTokens = 0;

      const parseSseLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) return;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") return;
        try {
          const parsed = JSON.parse(dataStr) as ResponsesStreamEvent;
          const usage = parsed.response?.usage || parsed.usage;
          if (usage) {
            if (typeof usage.input_tokens === "number") inputTokens = usage.input_tokens;
            else if (typeof usage.prompt_tokens === "number") inputTokens = usage.prompt_tokens;
            if (typeof usage.output_tokens === "number") outputTokens = usage.output_tokens;
            else if (typeof usage.completion_tokens === "number") outputTokens = usage.completion_tokens;
          }
          if (typeof parsed.delta === "string") {
            deltaChars += parsed.delta.length;
          }
        } catch {
          // ignore partial or non-JSON SSE lines
        }
      };

      const passthrough = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                if (sseBuffer.trim()) {
                  for (const tailLine of sseBuffer.split("\n")) {
                    parseSseLine(tailLine);
                  }
                }
                const finalOut = outputTokens || Math.max(10, Math.ceil(deltaChars / 4));
                const costIdr = calculateUsageCost(requestedModel, inputTokens, finalOut, activeUsdRate);
                const remainingBal = await deductKeyBalance(auth.keyHash!, costIdr);
                await recordUsageLog({
                  keyHash: auth.keyHash!,
                  keyLast4: auth.keyRecord!.last4,
                  model: requestedModel,
                  provider: "openai-responses",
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
              sseBuffer += chunkStr;
              const lines = sseBuffer.split("\n");
              sseBuffer = lines.pop() || "";
              for (const line of lines) {
                parseSseLine(line);
              }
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
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "x-juragan-model": requestedModel,
          "x-juragan-upstream-model": upstreamModel,
          "x-juragan-usd-rate": String(activeUsdRate),
        },
      });
    }

    const data = (await upstreamRes.json()) as NonStreamResponsesPayload;
    const promptTokens =
      data.usage?.input_tokens ?? data.usage?.prompt_tokens ?? estimatedInputTokens;
    const textReply = extractNonStreamOutputText(data);
    const completionTokens =
      data.usage?.output_tokens ??
      data.usage?.completion_tokens ??
      Math.max(10, estimateTokensFromText(textReply));
    const totalTokens = promptTokens + completionTokens;
    const costIdr = calculateUsageCost(requestedModel, promptTokens, completionTokens, activeUsdRate);
    const remainingBal = await deductKeyBalance(auth.keyHash, costIdr);

    await recordUsageLog({
      keyHash: auth.keyHash,
      keyLast4: auth.keyRecord.last4,
      model: requestedModel,
      provider: "openai-responses",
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
        "x-juragan-upstream-model": upstreamModel,
        "x-juragan-usd-rate": String(activeUsdRate),
        "x-juragan-cost-idr": String(costIdr),
        "x-juragan-balance-remaining-idr": String(remainingBal),
      },
    });
  } catch (err) {
    freeSlot();
    console.error("[OPENAI RESPONSES GATEWAY ERROR]", err);
    return openaiError(
      502,
      "Gagal memproses respons dari engine upstream OpenAI Responses API.",
      "server_error",
      "upstream_error"
    );
  }
}
