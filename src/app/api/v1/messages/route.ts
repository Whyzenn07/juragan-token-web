import { NextRequest, NextResponse } from "next/server";
import {
  acquireStreamSlot,
  authenticateGatewayKey,
  calculateAnthropicBilledInputTokens,
  calculateUsageCost,
  checkGatewayRateLimit,
  deductKeyBalance,
  estimateMinimumRequestCost,
  estimatePromptTokens,
  estimateTokensFromText,
  getAnthropicBackupConfig,
  getClaudeFallbackModels,
  getLivePricingMap,
  getLiveUsdIdrRate,
  getPublicPortalUrl,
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

  if (body.messages.length > 600) {
    return anthropicError(
      400,
      "invalid_request_error",
      "Jumlah pesan maksimal per permintaan adalah 600 pesan."
    );
  }

  const requestedModel =
    typeof body.model === "string" && body.model.trim()
      ? body.model.trim().slice(0, 100)
      : "claude-opus-5-5";

  const [{ rate: activeUsdRate }] = await Promise.all([
    getLiveUsdIdrRate(),
    getLivePricingMap().catch(() => null),
  ]);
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
  const backupAnthropic = getAnthropicBackupConfig();

  if (!engineKey && !backupAnthropic) {
    freeSlot();
    return anthropicError(
      503,
      "api_error",
      "Master API Key LLM (UPSTREAM_ENGINE_KEY) belum dikonfigurasi oleh tim developer."
    );
  }

  const normalizedMaxTokens =
    typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens)
      ? Math.min(Math.max(1, Math.round(body.max_tokens)), 64000)
      : 4096;

  const upstreamModel = resolveUpstreamModelAlias(requestedModel);
  const candidates = getClaudeFallbackModels(upstreamModel);
  const anthropicVersion = req.headers.get("anthropic-version") || "2023-06-01";
  const anthropicBeta = req.headers.get("anthropic-beta")?.trim();
  const search = req.nextUrl.search || "";

  const upstreamHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${engineKey}`,
    "x-api-key": engineKey,
    "anthropic-version": anthropicVersion,
    "x-juragan-client-key": auth.keyHash,
    "x-juragan-retail-origin": "juragan-token-web",
  };
  if (anthropicBeta) {
    upstreamHeaders["anthropic-beta"] = anthropicBeta;
  }

  try {
    const TOTAL_BUDGET_MS = 25_000;
    const startedAt = Date.now();

    let upstreamRes: Response | null = null;
    let usedUpstreamModel = upstreamModel;
    let usedRoute: "primary" | "anthropic-backup" = "primary";
    let lastStatus = 502;
    let lastType = "api_error";
    let lastMessage = "";

    if (engineKey) {
      for (let idx = 0; idx < candidates.length; idx++) {
        const candidate = candidates[idx];
        const remainingMs = TOTAL_BUDGET_MS - (Date.now() - startedAt);
        if (remainingMs < 1500) {
          break;
        }

        const upstreamPayload = {
          ...body,
          model: candidate,
          max_tokens: normalizedMaxTokens,
        };
        const attemptCap =
          candidates.length === 1 && !backupAnthropic
            ? 24_000
            : idx === 0
            ? 13_000
            : idx === 1
            ? 10_000
            : remainingMs;
        const attemptTimeoutMs = Math.min(attemptCap, remainingMs);
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), attemptTimeoutMs);

        let res: Response;
        try {
          res = await fetch(`${engineStatus.engineUrl}/messages${search}`, {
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
        const rawUpstreamMsg = String(errBody?.error?.message || errBody?.message || "");
        const isQuotaExhausted = /代理预付|预授权额度|insufficient_user_quota/i.test(rawUpstreamMsg);
        const isChannelRestricted403 = res.status === 403 && !isQuotaExhausted;
        lastMessage = sanitizeUpstreamErrorMessage(rawUpstreamMsg);
        lastType = errBody?.error?.type || errBody?.type || "api_error";

        const isRetryable =
          res.status === 503 ||
          res.status === 502 ||
          res.status === 529 ||
          res.status === 404 ||
          res.status === 500 ||
          res.status === 429 ||
          isChannelRestricted403;
        if (!isRetryable) {
          break;
        }
      }
    }

    const canFailoverToBackup =
      Boolean(backupAnthropic) &&
      (!engineKey ||
        lastStatus === 503 ||
        lastStatus === 502 ||
        lastStatus === 504 ||
        lastStatus === 529 ||
        lastStatus === 429 ||
        lastStatus === 500 ||
        lastStatus === 404 ||
        lastStatus === 403 ||
        lastStatus === 401);

    if (!upstreamRes && canFailoverToBackup && backupAnthropic) {
      const remainingMs = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      const backupTimeoutMs = engineKey
        ? Math.min(18_000, Math.max(4_000, remainingMs))
        : 24_000;
      if (!engineKey || remainingMs >= 2000) {
        const backupModel = backupAnthropic.overrideModel || requestedModel;
        const backupHeaders: Record<string, string> = {
          "Content-Type": "application/json",
          "x-api-key": backupAnthropic.apiKey,
          "anthropic-version": anthropicVersion,
        };
        if (anthropicBeta) {
          backupHeaders["anthropic-beta"] = anthropicBeta;
        }

        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), backupTimeoutMs);
        try {
          const res = await fetch(`${backupAnthropic.baseUrl}/messages${search}`, {
            method: "POST",
            headers: backupHeaders,
            body: JSON.stringify({
              ...body,
              model: backupModel,
              max_tokens: normalizedMaxTokens,
            }),
            signal: ac.signal,
          });
          clearTimeout(timer);

          if (res.ok) {
            upstreamRes = res;
            usedUpstreamModel = backupModel;
            usedRoute = "anthropic-backup";
          } else {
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
          }
        } catch {
          clearTimeout(timer);
          lastStatus = 504;
          lastType = "overloaded_error";
          lastMessage =
            "Engine upstream cadangan sedang melambat/timeout. Silakan coba kembali sesaat lagi.";
        }
      }
    }

    if (!upstreamRes) {
      freeSlot();
      const normalized = normalizeUpstreamErrorStatus(lastStatus, lastMessage);
      return anthropicError(
        normalized.status,
        normalized.status === 503 ? normalized.anthropicType : lastType,
        lastMessage || `Engine upstream mengembalikan status ${lastStatus}.`
      );
    }

    const isStream = Boolean(body.stream);
    if (isStream && upstreamRes.body) {
      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let deltaChars = 0;
      let streamUsage: {
        input_tokens?: number;
        cache_creation_input_tokens?: number;
        cache_read_input_tokens?: number;
      } = {};
      let outputTokens = 0;

      const parseSseLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) return;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") return;
        try {
          const parsed = JSON.parse(dataStr) as {
            type?: string;
            message?: {
              usage?: {
                input_tokens?: number;
                cache_creation_input_tokens?: number;
                cache_read_input_tokens?: number;
                output_tokens?: number;
              };
            };
            usage?: {
              input_tokens?: number;
              cache_creation_input_tokens?: number;
              cache_read_input_tokens?: number;
              output_tokens?: number;
            };
            delta?: {
              text?: string;
              thinking?: string;
              partial_json?: string;
            };
          };

          const msgUsage = parsed.message?.usage;
          if (msgUsage) {
            streamUsage = {
              input_tokens: msgUsage.input_tokens ?? streamUsage.input_tokens,
              cache_creation_input_tokens:
                msgUsage.cache_creation_input_tokens ?? streamUsage.cache_creation_input_tokens,
              cache_read_input_tokens:
                msgUsage.cache_read_input_tokens ?? streamUsage.cache_read_input_tokens,
            };
            if (typeof msgUsage.output_tokens === "number") {
              outputTokens = Math.max(outputTokens, msgUsage.output_tokens);
            }
          }

          if (parsed.usage) {
            streamUsage = {
              input_tokens: parsed.usage.input_tokens ?? streamUsage.input_tokens,
              cache_creation_input_tokens:
                parsed.usage.cache_creation_input_tokens ?? streamUsage.cache_creation_input_tokens,
              cache_read_input_tokens:
                parsed.usage.cache_read_input_tokens ?? streamUsage.cache_read_input_tokens,
            };
            if (typeof parsed.usage.output_tokens === "number") {
              outputTokens = Math.max(outputTokens, parsed.usage.output_tokens);
            }
          }

          if (parsed.type === "content_block_delta" && parsed.delta) {
            if (typeof parsed.delta.text === "string") deltaChars += parsed.delta.text.length;
            if (typeof parsed.delta.thinking === "string") deltaChars += parsed.delta.thinking.length;
            if (typeof parsed.delta.partial_json === "string") {
              deltaChars += parsed.delta.partial_json.length;
            }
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
                const billedInputTokens = calculateAnthropicBilledInputTokens(
                  streamUsage,
                  estimatedInputTokens
                );
                const finalOut = outputTokens || Math.max(10, Math.ceil(deltaChars / 4));
                const costIdr = calculateUsageCost(
                  requestedModel,
                  billedInputTokens,
                  finalOut,
                  activeUsdRate
                );
                const remainingBal = await deductKeyBalance(auth.keyHash!, costIdr);
                await recordUsageLog({
                  keyHash: auth.keyHash!,
                  keyLast4: auth.keyRecord!.last4,
                  model: requestedModel,
                  provider: "anthropic",
                  promptTokens: billedInputTokens,
                  completionTokens: finalOut,
                  totalTokens: billedInputTokens + finalOut,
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
          "x-juragan-upstream-model": usedUpstreamModel,
          "x-juragan-upstream-route": usedRoute,
          "x-juragan-usd-rate": String(activeUsdRate),
        },
      });
    }

    const data = (await upstreamRes.json()) as {
      usage?: {
        input_tokens?: number;
        cache_creation_input_tokens?: number;
        cache_read_input_tokens?: number;
        output_tokens?: number;
      };
      content?: Array<{ text?: string }>;
    };
    const promptTokens = calculateAnthropicBilledInputTokens(data.usage, estimatedInputTokens);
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
        "x-juragan-upstream-route": usedRoute,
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
