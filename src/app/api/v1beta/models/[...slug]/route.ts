import { NextRequest, NextResponse } from "next/server";
import {
  acquireStreamSlot,
  authenticateGatewayKey,
  calculateUsageCost,
  checkGatewayRateLimit,
  deductKeyBalance,
  estimateMinimumRequestCost,
  estimateTokensFromText,
  getGeminiDirectCandidates,
  getLivePricingMap,
  getLiveUsdIdrRate,
  getPublicPortalUrl,
  getUpstreamEngineOrigin,
  getUpstreamEngineStatus,
  MAX_CONCURRENT_STREAMS,
  normalizeUpstreamErrorStatus,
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

function geminiError(code: number, status: string, message: string) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        status,
      },
    },
    { status: code, headers: CORS_HEADERS }
  );
}

/**
 * Endpoint Google Gemini Native (`POST /api/v1beta/models/{model}:generateContent`, `:streamGenerateContent`, `:countTokens`,
 * serta rewrite `POST /v1beta/models/...`).
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await ctx.params;
  const rawSlug = (slug || []).join("/");
  const [rawModelPart, rawAction = "generateContent"] = rawSlug.split(":");
  const requestedModel = (rawModelPart || "gemini-4-carbon").trim().slice(0, 100);
  const action = rawAction.trim() || "generateContent";

  const authHeader =
    req.headers.get("x-goog-api-key") ||
    req.headers.get("authorization") ||
    req.nextUrl.searchParams.get("key");
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const auth = await authenticateGatewayKey(authHeader, clientIp);
  if (!auth.ok || !auth.keyRecord || !auth.keyHash) {
    const code = auth.status || 401;
    const statusLabel =
      code === 402 ? "RESOURCE_EXHAUSTED" : code === 403 ? "PERMISSION_DENIED" : "UNAUTHENTICATED";
    return geminiError(code, statusLabel, auth.error || "API Key tidak valid.");
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return geminiError(400, "INVALID_ARGUMENT", "Payload JSON harus berupa objek.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return geminiError(400, "INVALID_ARGUMENT", "Format JSON tidak valid dalam body request.");
  }

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return geminiError(
      400,
      "INVALID_ARGUMENT",
      "Parameter 'contents' wajib diisi berupa array konten Gemini."
    );
  }

  const [{ rate: activeUsdRate }] = await Promise.all([
    getLiveUsdIdrRate(),
    getLivePricingMap().catch(() => null),
  ]);
  const isCountTokens = action === "countTokens";
  const estimatedInputTokens = Math.max(10, Math.ceil(JSON.stringify(body.contents).length / 4));
  const minRequiredIdr = estimateMinimumRequestCost(requestedModel, estimatedInputTokens, activeUsdRate);

  if (!isCountTokens && auth.keyRecord.balanceIdr < minRequiredIdr) {
    return geminiError(
      402,
      "RESOURCE_EXHAUSTED",
      `Saldo kredit Anda (Rp ${auth.keyRecord.balanceIdr}) tidak mencukupi estimasi biaya minimum request ini (Rp ${minRequiredIdr}). Silakan lakukan top-up di ${getPublicPortalUrl()}`
    );
  }

  const rateCheck = checkGatewayRateLimit(auth.keyHash, requestedModel);
  if (rateCheck.limited) {
    return geminiError(
      429,
      "RESOURCE_EXHAUSTED",
      `Batas laju permintaan (Rate Limit ${rateCheck.rpmLimit} req/menit) terlampaui untuk kunci API ini.`
    );
  }

  if (!acquireStreamSlot(auth.keyHash)) {
    return geminiError(
      429,
      "RESOURCE_EXHAUSTED",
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
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || "";

  if (!geminiKey && !engineKey) {
    freeSlot();
    return geminiError(
      503,
      "UNAVAILABLE",
      "Master Key Google Gemini (GEMINI_API_KEY / UPSTREAM_ENGINE_KEY) belum dikonfigurasi di server Juragan Token."
    );
  }

  const querySuffix = req.nextUrl.searchParams.get("alt")
    ? `?alt=${encodeURIComponent(req.nextUrl.searchParams.get("alt")!)}`
    : "";
  const isDirectGemini = Boolean(geminiKey) && !engineStatus.routeAllToCentralEngine;
  const resolvedEngineModel = resolveUpstreamModelAlias(requestedModel);
  const engineOrigin = getUpstreamEngineOrigin(engineStatus.engineUrl);

  const engineHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${engineKey}`,
    "x-goog-api-key": engineKey,
    "x-juragan-client-key": auth.keyHash,
    "x-juragan-retail-origin": "juragan-token-web",
  };

  type GeminiTarget = {
    url: string;
    headers: Record<string, string>;
    modelUsed: string;
  };
  const targets: GeminiTarget[] = [];

  if (isDirectGemini) {
    const keyPool = geminiKey.split(",").map((k) => k.trim()).filter(Boolean);
    const googleKey = keyPool[Math.floor(Math.random() * keyPool.length)] || geminiKey;
    const directHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      "x-goog-api-key": googleKey,
    };
    for (const candidate of getGeminiDirectCandidates(requestedModel)) {
      targets.push({
        url: `https://generativelanguage.googleapis.com/v1beta/models/${candidate}:${action}${querySuffix}`,
        headers: directHeaders,
        modelUsed: candidate,
      });
    }
    if (engineKey) {
      targets.push({
        url: `${engineOrigin}/v1beta/models/${resolvedEngineModel}:${action}${querySuffix}`,
        headers: engineHeaders,
        modelUsed: resolvedEngineModel,
      });
    }
  } else {
    targets.push({
      url: `${engineOrigin}/v1beta/models/${resolvedEngineModel}:${action}${querySuffix}`,
      headers: engineHeaders,
      modelUsed: resolvedEngineModel,
    });
    if (resolvedEngineModel.toLowerCase() !== "gemini-3.5-flash") {
      targets.push({
        url: `${engineOrigin}/v1beta/models/gemini-3.5-flash:${action}${querySuffix}`,
        headers: engineHeaders,
        modelUsed: "gemini-3.5-flash",
      });
    }
  }

  try {
    const TOTAL_BUDGET_MS = 20_000;
    const PER_ATTEMPT_TIMEOUT_MS = 7_500;
    const startedAt = Date.now();

    let upstreamRes: Response | null = null;
    let usedUpstreamModel = resolvedEngineModel;
    let lastStatus = 502;
    let lastErrStatus = "UNAVAILABLE";
    let lastMsg = "";

    for (const target of targets) {
      const remainingMs = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remainingMs < 1500) {
        break;
      }

      const attemptTimeoutMs = Math.min(PER_ATTEMPT_TIMEOUT_MS, remainingMs);
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), attemptTimeoutMs);

      let res: Response;
      try {
        res = await fetch(target.url, {
          method: "POST",
          headers: target.headers,
          body: JSON.stringify(body),
          signal: ac.signal,
        });
      } catch {
        clearTimeout(timer);
        lastStatus = 504;
        lastErrStatus = "DEADLINE_EXCEEDED";
        lastMsg =
          "Engine Gemini upstream sedang melambat/timeout. Silakan coba kembali sesaat lagi.";
        continue;
      }
      clearTimeout(timer);

      if (res.ok) {
        upstreamRes = res;
        usedUpstreamModel = target.modelUsed;
        break;
      }

      lastStatus = res.status;
      const errBody = (await res.json().catch(() => ({}))) as {
        type?: string;
        message?: string;
        error?: { message?: string; status?: string };
      };
      lastMsg = sanitizeUpstreamErrorMessage(
        String(errBody?.error?.message || errBody?.message || "")
      );
      lastErrStatus = errBody?.error?.status || errBody?.type || "INTERNAL";

      const isRetryable =
        res.status === 503 ||
        res.status === 502 ||
        res.status === 429 ||
        res.status === 404 ||
        res.status === 500;
      if (!isRetryable) {
        break;
      }
    }

    if (!upstreamRes) {
      freeSlot();
      const normalized = normalizeUpstreamErrorStatus(lastStatus, lastMsg);
      return geminiError(
        normalized.status,
        normalized.status === 503 ? "UNAVAILABLE" : lastErrStatus,
        lastMsg || `Engine Gemini mengembalikan status ${lastStatus}.`
      );
    }

    const isStream = action === "streamGenerateContent";
    if (isStream && upstreamRes.body) {
      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let streamPromptTokens = estimatedInputTokens;
      let streamOutputTokens = 0;
      let fallbackTextChars = 0;

      const parseGeminiLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;
        const jsonStr = line.startsWith("data:") ? line.slice(5).trim() : line;
        if (!jsonStr || jsonStr === "[DONE]") return;
        try {
          const parsed = JSON.parse(jsonStr) as {
            usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          if (parsed.usageMetadata) {
            if (typeof parsed.usageMetadata.promptTokenCount === "number") {
              streamPromptTokens = parsed.usageMetadata.promptTokenCount;
            }
            if (typeof parsed.usageMetadata.candidatesTokenCount === "number") {
              streamOutputTokens = parsed.usageMetadata.candidatesTokenCount;
            }
          }
          const parts = parsed.candidates?.[0]?.content?.parts;
          if (Array.isArray(parts)) {
            for (const part of parts) {
              if (typeof part?.text === "string") {
                fallbackTextChars += part.text.length;
              }
            }
          }
        } catch {
          // ignore partial JSON chunks
        }
      };

      const passthrough = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                if (sseBuffer.trim()) {
                  for (const tail of sseBuffer.split("\n")) {
                    parseGeminiLine(tail);
                  }
                }
                const outTokens =
                  streamOutputTokens || Math.max(10, Math.ceil(fallbackTextChars / 4));
                const costIdr = calculateUsageCost(
                  requestedModel,
                  streamPromptTokens,
                  outTokens,
                  activeUsdRate
                );
                const remainingBal = await deductKeyBalance(auth.keyHash!, costIdr);
                await recordUsageLog({
                  keyHash: auth.keyHash!,
                  keyLast4: auth.keyRecord!.last4,
                  model: requestedModel,
                  provider: "gemini",
                  promptTokens: streamPromptTokens,
                  completionTokens: outTokens,
                  totalTokens: streamPromptTokens + outTokens,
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
                parseGeminiLine(line);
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
          "Content-Type": upstreamRes.headers.get("content-type") || "text/event-stream",
          "Cache-Control": "no-cache",
          "x-juragan-model": requestedModel,
          "x-juragan-upstream-model": usedUpstreamModel,
          "x-juragan-usd-rate": String(activeUsdRate),
        },
      });
    }

    const data = (await upstreamRes.json()) as {
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    if (isCountTokens) {
      freeSlot();
      return NextResponse.json(data, {
        headers: {
          ...CORS_HEADERS,
          "x-juragan-model": requestedModel,
          "x-juragan-upstream-model": usedUpstreamModel,
        },
      });
    }

    const promptTokens = data.usageMetadata?.promptTokenCount || estimatedInputTokens;
    const replyText =
      data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    const completionTokens =
      data.usageMetadata?.candidatesTokenCount || Math.max(10, estimateTokensFromText(replyText));
    const totalTokens = promptTokens + completionTokens;
    const costIdr = calculateUsageCost(requestedModel, promptTokens, completionTokens, activeUsdRate);
    const remainingBal = await deductKeyBalance(auth.keyHash, costIdr);

    await recordUsageLog({
      keyHash: auth.keyHash,
      keyLast4: auth.keyRecord.last4,
      model: requestedModel,
      provider: "gemini",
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
    console.error("[GEMINI NATIVE GATEWAY ERROR]", err);
    return geminiError(
      502,
      "UNAVAILABLE",
      "Gagal terhubung ke engine Google Gemini. Silakan coba kembali sesaat lagi."
    );
  }
}
