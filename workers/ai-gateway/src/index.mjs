/**
 * Juragan Token — Dedicated Cloudflare Workers Streaming AI Gateway
 * Menghilangkan batas timeout 26-30 detik serverless tradisional untuk sesi panjang
 * Claude Code CLI (/v1/messages), OpenAI Codex CLI (/v1/responses), Chat Completions,
 * dan Gemini Native (/v1beta/models/*) dengan pass-through < 2ms CPU per request.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

const DEFAULT_USD_RATE = 18410;
const DEFAULT_MARKUP = 1.25;
const CACHE_TTL_MS = 15 * 60 * 1000;

let fxCache = { rate: DEFAULT_USD_RATE, source: "fallback", fetchedAt: 0 };
let pricingCache = { map: new Map(), fetchedAt: 0 };
let countTokensUnsupportedUntil = 0;

const ANTHROPIC_PING_BYTES = new TextEncoder().encode('event: ping\ndata: {"type":"ping"}\n\n');

const DEFAULT_MODEL_ALIASES = {
  "claude-fable-5-2": "claude-fable-5-1",
  "gpt-6.2-astra": "gpt-5.5",
  "gpt-6.1-sol": "gpt-6-sol",
  "gemini-4-carbon": "gemini-4-argon",
  "claude-3-5-haiku-20241022": "claude-haiku-4-5",
  "claude-3-5-haiku-latest": "claude-haiku-4-5",
  "claude-sonnet-4-5-20250929": "claude-sonnet-5-5",
  "claude-sonnet-4-5": "claude-sonnet-5-5",
  "claude-3-7-sonnet-20250219": "claude-sonnet-5-5",
  "claude-3-5-sonnet-20241022": "claude-sonnet-5-5",
  "claude-sonnet-4-20250514": "claude-sonnet-5-5",
  "claude-opus-4-1-20250805": "claude-opus-5-5",
  "claude-opus-4-20250514": "claude-opus-5-5",
  "claude-opus-5-5": "claude-opus-5",
};

const STATIC_RATIOS = {
  "gpt-6.2-astra": { ratio: 4.0, completionRatio: 5, tier: "Premium" },
  "gpt-5.5": { ratio: 2.5, completionRatio: 6, tier: "Premium" },
  "gpt-6.1-sol": { ratio: 1.0, completionRatio: 5, tier: "Seimbang" },
  "gpt-5-mini": { ratio: 0.125, completionRatio: 8, tier: "Hemat" },
  "claude-fable-5-2": { ratio: 4.0, completionRatio: 5, tier: "Premium" },
  "claude-fable-5-1": { ratio: 5.0, completionRatio: 5, tier: "Premium" },
  "claude-opus-5-5": { ratio: 2.0, completionRatio: 5, tier: "Premium" },
  "claude-opus-5": { ratio: 2.0, completionRatio: 5, tier: "Premium" },
  "claude-opus-4-6": { ratio: 2.5, completionRatio: 5, tier: "Premium" },
  "claude-sonnet-5-5": { ratio: 1.0, completionRatio: 5, tier: "Seimbang" },
  "claude-sonnet-5": { ratio: 1.0, completionRatio: 5, tier: "Seimbang" },
  "claude-sonnet-4-6": { ratio: 1.5, completionRatio: 5, tier: "Seimbang" },
  "claude-haiku-5-5": { ratio: 0.05, completionRatio: 5, tier: "Hemat" },
  "claude-haiku-4-5": { ratio: 0.5, completionRatio: 5, tier: "Hemat" },
  "gemini-4-carbon": { ratio: 2.0, completionRatio: 5, tier: "Seimbang" },
  "gemini-4-argon": { ratio: 1.0, completionRatio: 5, tier: "Seimbang" },
  "gemini-3.8-flash": { ratio: 0.25, completionRatio: 6, tier: "Hemat" },
  "gemini-3.5-flash": { ratio: 0.25, completionRatio: 6, tier: "Hemat" },
  "gemini-3.5-flash-lite": { ratio: 0.15, completionRatio: 4, tier: "Hemat" },
  "deepseek-v4.1-flash": { ratio: 0.143, completionRatio: 3.997, tier: "Hemat" },
  "deepseek-v4-pro": { ratio: 0.665, completionRatio: 3.008, tier: "Seimbang" },
  "kimi-k3": { ratio: 1.43, completionRatio: 5, tier: "Seimbang" },
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function openaiError(status, message, type = "invalid_request_error", code = "error") {
  return jsonResponse({ error: { message, type, param: null, code } }, status);
}

function anthropicError(status, type, message) {
  return jsonResponse({ type: "error", error: { type, message } }, status);
}

function geminiError(status, statusLabel, message) {
  return jsonResponse({ error: { code: status, message, status: statusLabel } }, status);
}

function getRetailMarkup(env) {
  const parsed = Number(env.RETAIL_MARKUP || DEFAULT_MARKUP);
  if (!Number.isFinite(parsed) || parsed < 1.0 || parsed > 3.0) return DEFAULT_MARKUP;
  return Math.round(parsed * 1000) / 1000;
}

function isValidUpstreamRatio(ratio, completionRatio) {
  if (!Number.isFinite(ratio) || !Number.isFinite(completionRatio)) return false;
  if (ratio <= 0 || completionRatio <= 0) return false;
  if (ratio >= 25 && completionRatio <= 1) return false;
  return true;
}

async function getLiveUsdRate() {
  if (fxCache.fetchedAt && Date.now() - fxCache.fetchedAt < CACHE_TTL_MS) {
    return fxCache;
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 3000);
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: ac.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const idr = Number(data?.rates?.IDR);
      if (Number.isFinite(idr) && idr > 10000) {
        fxCache = { rate: Math.round(idr), source: "live_forex_open_er", fetchedAt: Date.now() };
        return fxCache;
      }
    }
  } catch {
    clearTimeout(timer);
  }
  return fxCache;
}

async function getLivePricingMap() {
  if (pricingCache.fetchedAt && Date.now() - pricingCache.fetchedAt < CACHE_TTL_MS && pricingCache.map.size > 0) {
    return pricingCache.map;
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 3500);
  try {
    const res = await fetch("https://api.tokotokenai.com/api/pricing", { signal: ac.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : data?.data || [];
      const next = new Map();
      for (const item of list) {
        const id = String(item?.model_name || item?.id || item?.model || "").toLowerCase().trim();
        const ratio = Number(item?.model_ratio ?? item?.ratio);
        const comp = Number(item?.completion_ratio ?? item?.completionRatio);
        if (id && isValidUpstreamRatio(ratio, comp)) {
          next.set(id, { ratio, completionRatio: comp });
        }
      }
      if (next.size > 0) {
        pricingCache = { map: next, fetchedAt: Date.now() };
        return next;
      }
    }
  } catch {
    clearTimeout(timer);
  }
  return pricingCache.map;
}

function resolveUpstreamModelAlias(inputModel, env) {
  const clean = String(inputModel || "").trim();
  if (!clean) return clean;
  let custom = {};
  if (env.UPSTREAM_MODEL_ALIAS_JSON) {
    try {
      const parsed = JSON.parse(env.UPSTREAM_MODEL_ALIAS_JSON);
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && v.trim()) custom[k.toLowerCase()] = v.trim();
        }
      }
    } catch {
      // ignore invalid JSON override
    }
  }
  const merged = { ...DEFAULT_MODEL_ALIASES, ...custom };
  return merged[clean.toLowerCase()] || clean;
}

function resolveResponsesUpstreamModel(inputModel, env) {
  const clean = String(inputModel || "").trim();
  if (clean.toLowerCase() === "gpt-6.1-sol" && !env.UPSTREAM_MODEL_ALIAS_JSON) {
    return "gpt-6.1-sol";
  }
  return resolveUpstreamModelAlias(clean, env);
}

function getClaudeFallbackModels(primaryModel) {
  const primary = String(primaryModel || "").trim();
  const lower = primary.toLowerCase();
  if (!lower.includes("claude")) return primary ? [primary] : [];

  let fallbacks;
  if (lower.includes("haiku")) {
    fallbacks = ["claude-haiku-4-5", "claude-haiku-5-5", "claude-opus-5"];
  } else if (lower.includes("opus")) {
    fallbacks = ["claude-opus-5", "claude-opus-5-5", "claude-opus-4-6"];
  } else if (lower.includes("fable")) {
    fallbacks = ["claude-fable-5-1", "claude-fable-5", "claude-opus-5"];
  } else {
    fallbacks = ["claude-sonnet-4-6", "claude-sonnet-5-5", "claude-opus-5"];
  }

  const seen = new Set();
  const ordered = [];
  for (const c of [primary, ...fallbacks]) {
    if (c && !seen.has(c)) {
      seen.add(c);
      ordered.push(c);
      if (ordered.length >= 4) break;
    }
  }
  return ordered;
}

async function sha256Hex(raw) {
  const buf = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeIp(ip) {
  const c = String(ip || "").trim().toLowerCase();
  return c.startsWith("::ffff:") ? c.slice(7) : c;
}

function isIpAllowed(clientIp, allowedIps) {
  if (!Array.isArray(allowedIps) || allowedIps.length === 0) return true;
  if (!clientIp) return false;
  const ip = normalizeIp(clientIp);
  return allowedIps.some((entry) => {
    const rule = normalizeIp(entry);
    if (!rule) return false;
    if (rule === "*" || rule === ip) return true;
    if (rule.endsWith(".*")) return ip.startsWith(rule.slice(0, -1));
    if (rule.endsWith("/24")) {
      const b = rule.slice(0, -3).split(".");
      const p = ip.split(".");
      return b.length === 4 && p.length === 4 && b[0] === p[0] && b[1] === p[1] && b[2] === p[2];
    }
    return false;
  });
}

async function authenticateGatewayKey(authHeader, clientIp, env) {
  if (!authHeader) {
    return { ok: false, status: 401, error: "Header Authorization tidak ditemukan. Gunakan format: 'Authorization: Bearer jt-live-...'" };
  }
  const parts = String(authHeader).split(" ");
  const rawKey = parts.length === 2 && parts[0].toLowerCase() === "bearer" ? parts[1].trim() : String(authHeader).trim();
  if (!rawKey.startsWith("jt-live-") || rawKey.length < 20) {
    return { ok: false, status: 401, error: "Format API Key tidak valid. API Key resmi Juragan Token diawali dengan 'jt-live-'" };
  }
  const sbUrl = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const sbKey = String(env.SUPABASE_SECRET_KEY || "").trim();
  if (!sbUrl || !sbKey) {
    return { ok: false, status: 503, error: "Konfigurasi SUPABASE_SECRET_KEY belum terpasang di Worker." };
  }

  const keyHash = await sha256Hex(rawKey);
  const res = await fetch(
    `${sbUrl}/rest/v1/keys?hash=eq.${encodeURIComponent(keyHash)}&select=hash,last4,balance_idr,status,allowed_ips&limit=1`,
    {
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
      },
    }
  );
  if (!res.ok) {
    return { ok: false, status: 503, error: "Gagal memverifikasi API Key ke database pusat." };
  }
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) {
    return {
      ok: false,
      status: 401,
      error: `API Key tidak terdaftar atau tidak aktif. Periksa kembali kunci Anda di ${env.PUBLIC_PORTAL_URL || "https://juragan-token-web.netlify.app/dashboard"}`,
    };
  }
  if (row.status !== "active") {
    return { ok: false, status: 403, error: `API Key dalam status non-aktif (${row.status}).` };
  }
  if (Array.isArray(row.allowed_ips) && row.allowed_ips.length > 0 && !isIpAllowed(clientIp, row.allowed_ips)) {
    return { ok: false, status: 403, error: `Akses ditolak oleh Enterprise IP Whitelist untuk IP (${clientIp || "tidak dikenal"}).` };
  }
  if (Number(row.balance_idr) <= 0) {
    return {
      ok: false,
      status: 402,
      error: `Saldo kredit Juragan Token Anda telah habis (Rp 0). Silakan top-up di ${env.PUBLIC_PORTAL_URL || "https://juragan-token-web.netlify.app/dashboard"}`,
    };
  }

  return {
    ok: true,
    keyHash,
    keyRecord: {
      keyHash,
      last4: row.last4 || rawKey.slice(-4),
      balanceIdr: Number(row.balance_idr),
      status: row.status,
    },
  };
}

function estimateTokensFromBody(body) {
  try {
    return Math.max(10, Math.ceil(JSON.stringify(body.messages || body.input || body.contents || "").length / 4));
  } catch {
    return 32;
  }
}

function calculateUsageCost(model, promptTokens, completionTokens, usdRate, markup, pricingMap) {
  const m = String(model || "").toLowerCase().trim();
  const live = pricingMap?.get(m);
  const stat = STATIC_RATIOS[m];
  const chosen = live || stat;
  if (chosen) {
    const inRate = chosen.ratio * 2 * usdRate * markup;
    const outRate = inRate * chosen.completionRatio;
    const total = Math.ceil((promptTokens / 1_000_000) * inRate + (completionTokens / 1_000_000) * outRate);
    const tier = stat?.tier || (chosen.ratio >= 2 ? "Premium" : chosen.ratio >= 0.6 ? "Seimbang" : "Hemat");
    const floor = tier === "Hemat" ? 5 : tier === "Seimbang" ? 15 : 25;
    return Math.max(floor, total);
  }
  const fxMul = (usdRate / DEFAULT_USD_RATE) * (markup / DEFAULT_MARKUP);
  const tot = promptTokens + completionTokens;
  if (m.includes("flash") || m.includes("haiku") || m.includes("mini")) {
    return Math.max(5, Math.ceil((tot / 1000) * 20 * fxMul));
  }
  if (m.includes("pro") || m.includes("sonnet")) {
    return Math.max(15, Math.ceil((tot / 1000) * 60 * fxMul));
  }
  return Math.max(25, Math.ceil((tot / 1000) * 200 * fxMul));
}

function calculateAnthropicBilledInput(inputTokens, cacheCreation, cacheRead, fallback) {
  if (inputTokens !== undefined || cacheCreation !== undefined || cacheRead !== undefined) {
    return Math.max(
      1,
      (inputTokens || 0) + Math.ceil((cacheCreation || 0) * 1.25) + Math.ceil((cacheRead || 0) * 0.1)
    );
  }
  return fallback;
}

function sanitizeUpstreamMessage(message) {
  if (!message) return "";
  const clean = String(message)
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_KEY]")
    .replace(/sk-[A-Za-z0-9\-_]{16,}/g, "[REDACTED_KEY]")
    .replace(/jt-live-[A-Za-z0-9\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/\s*\(request id:[^)]*\)/gi, "")
    .trim();
  if (/代理预付|预授权额度|insufficient_user_quota/i.test(clean)) {
    return "Pool kuota upstream untuk model ini sedang terbatas. Silakan coba model lain atau hubungi admin Juragan Token.";
  }
  if (/supply pool unavailable/i.test(clean)) {
    return "Pool server upstream untuk model ini sedang sibuk/tidak tersedia sementara. Silakan coba lagi sesaat lagi.";
  }
  if (/system cpu overloaded/i.test(clean)) {
    return "Server engine upstream sedang mengalami lonjakan trafik sementara. Silakan ulangi permintaan beberapa detik lagi.";
  }
  return clean;
}

function normalizeUpstreamErrorStatus(status) {
  if (status === 401 || status === 403) {
    return { status: 503, anthropicType: "overloaded_error", openaiType: "server_error", openaiCode: "upstream_pool_limited" };
  }
  if (status === 429) {
    return { status: 429, anthropicType: "rate_limit_error", openaiType: "rate_limit_error", openaiCode: "upstream_rate_limited" };
  }
  if (status === 504) {
    return { status: 504, anthropicType: "overloaded_error", openaiType: "server_error", openaiCode: "upstream_timeout" };
  }
  if (status >= 500) {
    return { status, anthropicType: "overloaded_error", openaiType: "server_error", openaiCode: "upstream_unavailable" };
  }
  return { status, anthropicType: "invalid_request_error", openaiType: "api_error", openaiCode: "upstream_error" };
}

async function deductAndLogUsage(env, params) {
  const sbUrl = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const sbKey = String(env.SUPABASE_SECRET_KEY || "").trim();
  if (!sbUrl || !sbKey) return;

  let remainingBalance = Math.max(0, params.initialBalance - params.costIdr);
  try {
    const rpcRes = await fetch(`${sbUrl}/rest/v1/rpc/deduct_token_balance`, {
      method: "POST",
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        target_key_hash: params.keyHash,
        deduct_amount: params.costIdr,
      }),
    });
    if (rpcRes.ok) {
      const rpcData = await rpcRes.json();
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (row?.success === true && row.new_balance !== undefined) {
        remainingBalance = Math.max(0, Number(row.new_balance));
      }
    }
  } catch (err) {
    console.warn(JSON.stringify({ event: "deduct_rpc_error", error: String(err) }));
  }

  try {
    await fetch(`${sbUrl}/rest/v1/usage_logs`, {
      method: "POST",
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        key_hash: params.keyHash,
        key_last4: params.keyLast4,
        model: params.model,
        provider: params.provider,
        prompt_tokens: params.promptTokens,
        completion_tokens: params.completionTokens,
        total_tokens: params.promptTokens + params.completionTokens,
        cost_idr: params.costIdr,
        remaining_balance_idr: remainingBalance,
        created_at: new Date().toISOString(),
      }),
    });
  } catch (err) {
    console.warn(JSON.stringify({ event: "usage_log_error", error: String(err) }));
  }
}

function decodeChunkSlice(chunks, maxBytes) {
  const decoder = new TextDecoder();
  let out = "";
  for (const chunk of chunks) {
    out += decoder.decode(chunk, { stream: true });
  }
  out += decoder.decode();
  return maxBytes > 0 ? out.slice(-maxBytes) : out;
}

/**
 * Zero-copy ring-buffer TransformStream (< 1-5ms CPU meski konteks 200KB+)
 * + Keep-Alive SSE heartbeat resmi Anthropic setiap 20 detik agar thinking >1–30 menit tidak putus.
 */
function createLowCpuMeteredStream(upstreamBody, ctx, onFinalize, enableAnthropicPing = false) {
  const headChunks = [];
  let headBytes = 0;
  const tailChunks = [];
  let tailBytes = 0;
  let totalBytes = 0;
  let lastChunkAt = Date.now();
  let pingTimer = null;
  let finalized = false;
  let atFrameBoundary = true;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;

  const finalizeOnce = () => {
    if (finalized) return;
    finalized = true;
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (totalBytes > 0) {
      ctx.waitUntil(
        (async () => {
          const headStr = decodeChunkSlice(headChunks, 0).slice(0, 4096);
          const tailStr = decodeChunkSlice(tailChunks, 8192);
          await onFinalize(`${headStr}\n${tailStr}`, totalBytes);
        })()
      );
    }
  };

  const ts = new TransformStream({
    start(controller) {
      if (enableAnthropicPing) {
        pingTimer = setInterval(() => {
          if (Date.now() - lastChunkAt >= 18000 && atFrameBoundary) {
            try {
              controller.enqueue(ANTHROPIC_PING_BYTES);
              lastChunkAt = Date.now();
            } catch {
              if (pingTimer) {
                clearInterval(pingTimer);
                pingTimer = null;
              }
            }
          }
        }, 20000);
      }
    },
    transform(chunk, controller) {
      controller.enqueue(chunk);
      const len = chunk.byteLength;
      if (len > 0) {
        lastChunkAt = Date.now();
        totalBytes += len;
        if (len >= 4) {
          b0 = chunk[len - 4];
          b1 = chunk[len - 3];
          b2 = chunk[len - 2];
          b3 = chunk[len - 1];
        } else {
          for (let i = 0; i < len; i++) {
            b0 = b1;
            b1 = b2;
            b2 = b3;
            b3 = chunk[i];
          }
        }
        atFrameBoundary = (b2 === 10 && b3 === 10) || (b0 === 13 && b1 === 10 && b2 === 13 && b3 === 10);
        if (headBytes < 4096) {
          const take = Math.min(len, 4096 - headBytes);
          headChunks.push(take === len ? chunk : chunk.subarray(0, take));
          headBytes += take;
        }
        tailChunks.push(chunk);
        tailBytes += len;
        while (tailChunks.length > 1 && tailBytes - tailChunks[0].byteLength >= 12288) {
          tailBytes -= tailChunks.shift().byteLength;
        }
      }
    },
    flush() {
      finalizeOnce();
    },
  });

  upstreamBody
    .pipeTo(ts.writable)
    .catch(() => finalizeOnce())
    .finally(() => finalizeOnce());
  return ts.readable;
}

function extractLastRegexInt(text, regex) {
  let match;
  let lastVal;
  while ((match = regex.exec(text)) !== null) {
    const n = Number(match[1]);
    if (Number.isFinite(n)) lastVal = n;
  }
  return lastVal;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildAdjustedAnthropicBody(body, candidateModel, maxTokens) {
  const next = { ...body, model: candidateModel, max_tokens: maxTokens };
  if (next.thinking && typeof next.thinking === "object" && !Array.isArray(next.thinking)) {
    const budget = Number(next.thinking.budget_tokens);
    if (Number.isFinite(budget) && budget >= maxTokens) {
      if (maxTokens <= 1536) {
        delete next.thinking;
      } else {
        next.thinking = {
          ...next.thinking,
          budget_tokens: Math.max(1024, Math.min(budget, maxTokens - 1024)),
        };
      }
    }
  }
  return next;
}

async function handleMessages(request, env, ctx, url) {
  const auth = await authenticateGatewayKey(
    request.headers.get("x-api-key") || request.headers.get("authorization"),
    request.headers.get("cf-connecting-ip"),
    env
  );
  if (!auth.ok) {
    const t = auth.status === 402 ? "insufficient_quota" : auth.status === 403 ? "permission_error" : auth.status >= 500 ? "api_error" : "authentication_error";
    return anthropicError(auth.status, t, auth.error);
  }

  let rawText = "";
  let body;
  try {
    rawText = await request.text();
    body = JSON.parse(rawText);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return anthropicError(400, "invalid_request_error", "Payload JSON harus berupa objek.");
    }
  } catch {
    return anthropicError(400, "invalid_request_error", "Format JSON tidak valid.");
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return anthropicError(400, "invalid_request_error", "Parameter 'messages' wajib berupa array.");
  }

  const requestedModel = typeof body.model === "string" && body.model.trim() ? body.model.trim().slice(0, 100) : "claude-opus-5-5";
  const [fx, pricingMap] = await Promise.all([getLiveUsdRate(), getLivePricingMap()]);
  const markup = getRetailMarkup(env);
  const estIn = Math.max(10, Math.ceil(rawText.length / 4));
  const minIdr = calculateUsageCost(requestedModel, Math.max(64, Math.ceil(estIn * 0.25)), 64, fx.rate, markup, pricingMap);
  if (auth.keyRecord.balanceIdr < minIdr) {
    return anthropicError(402, "insufficient_quota", `Saldo kredit (Rp ${auth.keyRecord.balanceIdr}) kurang dari estimasi minimum (Rp ${minIdr}).`);
  }

  const engineUrl = String(env.UPSTREAM_ENGINE_URL || "https://api.tokotokenai.com/v1").trim().replace(/\/+$/, "");
  const engineKey = String(env.UPSTREAM_ENGINE_KEY || "").trim();
  const backupKey = String(env.ANTHROPIC_BACKUP_API_KEY || "").trim();
  if (!engineKey && !backupKey) {
    return anthropicError(503, "api_error", "UPSTREAM_ENGINE_KEY belum dikonfigurasi di Worker.");
  }

  const normalizedMaxTokens = typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens)
    ? Math.min(Math.max(1, Math.round(body.max_tokens)), 64000)
    : 4096;
  const primaryCapRaw = Number(env.UPSTREAM_MAX_TOKENS_CAP || 8192);
  const primaryCap = Number.isFinite(primaryCapRaw) && primaryCapRaw >= 1024
    ? Math.min(Math.round(primaryCapRaw), 64000)
    : 8192;
  const primaryInitialMaxTokens = Math.min(normalizedMaxTokens, primaryCap);
  const upstreamModel = resolveUpstreamModelAlias(requestedModel, env);
  const candidates = getClaudeFallbackModels(upstreamModel);
  const anthropicVersion = request.headers.get("anthropic-version") || "2023-06-01";
  const anthropicBeta = request.headers.get("anthropic-beta");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${engineKey}`,
    "x-api-key": engineKey,
    "anthropic-version": anthropicVersion,
    "x-juragan-client-key": auth.keyHash,
  };
  if (anthropicBeta) headers["anthropic-beta"] = anthropicBeta;

  let upstreamRes = null;
  let usedModel = upstreamModel;
  let usedRoute = "primary";
  let usedAdaptiveCap = null;
  let lastStatus = 502;
  let lastType = "api_error";
  let lastMsg = "";

  if (engineKey) {
    for (let idx = 0; idx < candidates.length; idx++) {
      const candidate = candidates[idx];
      try {
        const res = await fetch(`${engineUrl}/messages${url.search || ""}`, {
          method: "POST",
          headers,
          body: JSON.stringify(buildAdjustedAnthropicBody(body, candidate, primaryInitialMaxTokens)),
        });
        if (res.ok) {
          upstreamRes = res;
          usedModel = candidate;
          if (primaryInitialMaxTokens < normalizedMaxTokens) {
            usedAdaptiveCap = primaryInitialMaxTokens;
          }
          break;
        }
        lastStatus = res.status;
        const errJson = await res.json().catch(() => ({}));
        let lastRawMsg = String(errJson?.error?.message || errJson?.message || "");
        const isQuota = /代理预付|预授权额度|insufficient_user_quota/i.test(lastRawMsg);
        lastMsg = sanitizeUpstreamMessage(lastRawMsg);
        lastType = errJson?.error?.type || errJson?.type || "api_error";

        if (res.status === 403 && isQuota) {
          const adaptiveCaps = [8192, 4096, 2048].filter((cap) => cap < primaryInitialMaxTokens);
          for (const cap of adaptiveCaps) {
            await sleep(350);
            const retryRes = await fetch(`${engineUrl}/messages${url.search || ""}`, {
              method: "POST",
              headers,
              body: JSON.stringify(buildAdjustedAnthropicBody(body, candidate, cap)),
            });
            if (retryRes.ok) {
              upstreamRes = retryRes;
              usedModel = candidate;
              usedAdaptiveCap = cap;
              break;
            }
            lastStatus = retryRes.status;
            const retryErr = await retryRes.json().catch(() => ({}));
            lastRawMsg = String(retryErr?.error?.message || retryErr?.message || "");
            lastMsg = sanitizeUpstreamMessage(lastRawMsg);
            lastType = retryErr?.error?.type || retryErr?.type || "api_error";
            if (!(retryRes.status === 403 && /代理预付|预授权额度|insufficient_user_quota/i.test(lastRawMsg))) {
              break;
            }
          }
          if (upstreamRes) break;
        }

        const isModelUnavailable = lastStatus === 400 && /not available|unsupported|unknown model|no available channel/i.test(lastRawMsg);
        const retryable = [503, 502, 504, 529, 500, 429, 404].includes(lastStatus) || isModelUnavailable || (lastStatus === 403 && !isQuota);
        if (!retryable) break;
        if (idx < candidates.length - 1) await sleep(300);
      } catch {
        lastStatus = 504;
        lastType = "overloaded_error";
        lastMsg = "Koneksi upstream melambat/timeout.";
        if (idx < candidates.length - 1) await sleep(300);
      }
    }
  }

  if (!upstreamRes && backupKey && (!engineKey || [503, 502, 504, 529, 500, 429, 404, 403, 401].includes(lastStatus))) {
    let backupBase = String(env.ANTHROPIC_BACKUP_BASE_URL || "https://api.anthropic.com/v1").trim().replace(/\/+$/, "");
    if (!/\/v1$/i.test(backupBase)) backupBase = `${backupBase}/v1`;
    const backupModel = String(env.ANTHROPIC_BACKUP_MODEL || "").trim() || requestedModel;
    const backupHeaders = { "Content-Type": "application/json", "x-api-key": backupKey, "anthropic-version": anthropicVersion };
    if (anthropicBeta) backupHeaders["anthropic-beta"] = anthropicBeta;
    try {
      const res = await fetch(`${backupBase}/messages${url.search || ""}`, {
        method: "POST",
        headers: backupHeaders,
        body: JSON.stringify({ ...body, model: backupModel, max_tokens: normalizedMaxTokens }),
      });
      if (res.ok) {
        upstreamRes = res;
        usedModel = backupModel;
        usedRoute = "anthropic-backup";
      } else {
        lastStatus = res.status;
        const errJson = await res.json().catch(() => ({}));
        lastMsg = sanitizeUpstreamMessage(String(errJson?.error?.message || errJson?.message || ""));
      }
    } catch {
      lastStatus = 504;
    }
  }

  if (!upstreamRes) {
    const norm = normalizeUpstreamErrorStatus(lastStatus);
    return anthropicError(norm.status, norm.status === 503 ? norm.anthropicType : lastType, lastMsg || `Engine upstream status ${lastStatus}.`);
  }

  if (body.stream && upstreamRes.body) {
    const readable = createLowCpuMeteredStream(upstreamRes.body, ctx, async (sample, totalBytes) => {
      const inTok = extractLastRegexInt(sample, /"input_tokens"\s*:\s*(\d+)/g);
      const ccTok = extractLastRegexInt(sample, /"cache_creation_input_tokens"\s*:\s*(\d+)/g);
      const crTok = extractLastRegexInt(sample, /"cache_read_input_tokens"\s*:\s*(\d+)/g);
      const outTok = extractLastRegexInt(sample, /"output_tokens"\s*:\s*(\d+)/g) || Math.max(10, Math.ceil(totalBytes / 16));
      const billedIn = calculateAnthropicBilledInput(inTok, ccTok, crTok, estIn);
      const costIdr = calculateUsageCost(requestedModel, billedIn, outTok, fx.rate, markup, pricingMap);
      await deductAndLogUsage(env, {
        keyHash: auth.keyHash,
        keyLast4: auth.keyRecord.last4,
        initialBalance: auth.keyRecord.balanceIdr,
        model: requestedModel,
        provider: "anthropic",
        promptTokens: billedIn,
        completionTokens: outTok,
        costIdr,
      });
    }, true);

    return new Response(readable, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "x-juragan-gateway": "cloudflare-workers",
        "x-juragan-model": requestedModel,
        "x-juragan-upstream-model": usedModel,
        "x-juragan-upstream-route": usedRoute,
        "x-juragan-usd-rate": String(fx.rate),
        ...(usedAdaptiveCap ? { "x-juragan-adaptive-max-tokens": String(usedAdaptiveCap) } : {}),
      },
    });
  }

  const data = await upstreamRes.json();
  const u = data?.usage || {};
  const billedIn = calculateAnthropicBilledInput(u.input_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens, estIn);
  const outTok = u.output_tokens || Math.max(10, Math.ceil(JSON.stringify(data?.content || "").length / 4));
  const costIdr = calculateUsageCost(requestedModel, billedIn, outTok, fx.rate, markup, pricingMap);
  ctx.waitUntil(deductAndLogUsage(env, {
    keyHash: auth.keyHash,
    keyLast4: auth.keyRecord.last4,
    initialBalance: auth.keyRecord.balanceIdr,
    model: requestedModel,
    provider: "anthropic",
    promptTokens: billedIn,
    completionTokens: outTok,
    costIdr,
  }));

  return jsonResponse(data, 200, {
    "x-juragan-gateway": "cloudflare-workers",
    "x-juragan-model": requestedModel,
    "x-juragan-upstream-model": usedModel,
    "x-juragan-upstream-route": usedRoute,
    "x-juragan-usd-rate": String(fx.rate),
    "x-juragan-cost-idr": String(costIdr),
    ...(usedAdaptiveCap ? { "x-juragan-adaptive-max-tokens": String(usedAdaptiveCap) } : {}),
  });
}

async function handleCountTokens(request, env, url) {
  const auth = await authenticateGatewayKey(
    request.headers.get("x-api-key") || request.headers.get("authorization"),
    request.headers.get("cf-connecting-ip"),
    env
  );
  if (!auth.ok) {
    const t = auth.status === 402 ? "insufficient_quota" : auth.status === 403 ? "permission_error" : auth.status >= 500 ? "api_error" : "authentication_error";
    return anthropicError(auth.status, t, auth.error);
  }

  let rawText = "";
  let body;
  try {
    rawText = await request.text();
    body = JSON.parse(rawText);
  } catch {
    return anthropicError(400, "invalid_request_error", "Format JSON tidak valid.");
  }

  const requestedModel = typeof body?.model === "string" && body.model.trim() ? body.model.trim() : "claude-sonnet-5-5";
  const localEst = Math.max(10, Math.ceil(rawText.length / 4));
  if (Date.now() < countTokensUnsupportedUntil) {
    return jsonResponse({ input_tokens: localEst }, 200, { "x-juragan-token-count-source": "local-estimate-cached" });
  }
  const engineUrl = String(env.UPSTREAM_ENGINE_URL || "https://api.tokotokenai.com/v1").trim().replace(/\/+$/, "");
  const engineKey = String(env.UPSTREAM_ENGINE_KEY || "").trim();

  if (engineKey) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 5000);
    try {
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${engineKey}`,
        "x-api-key": engineKey,
        "anthropic-version": request.headers.get("anthropic-version") || "2023-06-01",
      };
      const beta = request.headers.get("anthropic-beta");
      if (beta) headers["anthropic-beta"] = beta;
      const res = await fetch(`${engineUrl}/messages/count_tokens${url.search || ""}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...body, model: resolveUpstreamModelAlias(requestedModel, env) }),
        signal: ac.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const j = await res.json();
        return jsonResponse(j, 200, { "x-juragan-token-count-source": "upstream" });
      }
      if ([501, 404, 405].includes(res.status)) {
        countTokensUnsupportedUntil = Date.now() + 60 * 60 * 1000;
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return jsonResponse({ input_tokens: localEst }, 200, { "x-juragan-token-count-source": "local-estimate" });
}

async function handleOpenAIProxy(request, env, ctx, url, mode) {
  const auth = await authenticateGatewayKey(
    request.headers.get("authorization") || request.headers.get("x-api-key"),
    request.headers.get("cf-connecting-ip"),
    env
  );
  if (!auth.ok) {
    const code = auth.status === 402 ? "insufficient_quota" : auth.status === 403 ? "ip_not_whitelisted_or_inactive" : "invalid_api_key";
    return openaiError(auth.status, auth.error, auth.status === 402 ? "insufficient_quota" : "invalid_request_error", code);
  }

  let body;
  try {
    body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return openaiError(400, "Payload JSON harus berupa objek.", "invalid_request_error", "invalid_json");
    }
  } catch {
    return openaiError(400, "Format JSON tidak valid.", "invalid_request_error", "invalid_json");
  }

  const defaultModel = mode === "responses" ? "gpt-6.2-astra" : "gemini-3.5-flash";
  const requestedModel = typeof body.model === "string" && body.model.trim() ? body.model.trim().slice(0, 100) : defaultModel;
  const [fx, pricingMap] = await Promise.all([getLiveUsdRate(), getLivePricingMap()]);
  const markup = getRetailMarkup(env);
  const estIn = estimateTokensFromBody(body);
  const minIdr = calculateUsageCost(requestedModel, estIn, 64, fx.rate, markup, pricingMap);
  if (auth.keyRecord.balanceIdr < minIdr) {
    return openaiError(402, `Saldo kredit (Rp ${auth.keyRecord.balanceIdr}) kurang dari estimasi minimum (Rp ${minIdr}).`, "insufficient_quota", "insufficient_quota");
  }

  const engineUrl = String(env.UPSTREAM_ENGINE_URL || "https://api.tokotokenai.com/v1").trim().replace(/\/+$/, "");
  const engineKey = String(env.UPSTREAM_ENGINE_KEY || "").trim();
  if (!engineKey) {
    return openaiError(503, "UPSTREAM_ENGINE_KEY belum dikonfigurasi di Worker.", "server_error", "upstream_not_configured");
  }

  const upstreamModel = mode === "responses" ? resolveResponsesUpstreamModel(requestedModel, env) : resolveUpstreamModelAlias(requestedModel, env);
  const targetPath = mode === "responses" ? "/responses" : "/chat/completions";

  let upstreamRes;
  try {
    upstreamRes = await fetch(`${engineUrl}${targetPath}${url.search || ""}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${engineKey}`,
        "x-juragan-client-key": auth.keyHash,
      },
      body: JSON.stringify({ ...body, model: upstreamModel }),
    });
  } catch {
    return openaiError(504, "Engine upstream melambat/timeout.", "server_error", "upstream_timeout");
  }

  if (!upstreamRes.ok) {
    const errJson = await upstreamRes.json().catch(() => ({}));
    const msg = sanitizeUpstreamMessage(String(errJson?.error?.message || errJson?.message || `Upstream status ${upstreamRes.status}.`));
    const norm = normalizeUpstreamErrorStatus(upstreamRes.status);
    return openaiError(norm.status, msg, norm.status === 503 ? norm.openaiType : "api_error", norm.status === 503 ? norm.openaiCode : "upstream_error");
  }

  const providerLabel = mode === "responses" ? "openai-responses" : "engine";
  if (body.stream && upstreamRes.body) {
    const readable = createLowCpuMeteredStream(upstreamRes.body, ctx, async (sample, totalBytes) => {
      const inTok = extractLastRegexInt(sample, /"(?:input_tokens|prompt_tokens)"\s*:\s*(\d+)/g) || estIn;
      const outTok = extractLastRegexInt(sample, /"(?:output_tokens|completion_tokens)"\s*:\s*(\d+)/g) || Math.max(10, Math.ceil(totalBytes / 16));
      const costIdr = calculateUsageCost(requestedModel, inTok, outTok, fx.rate, markup, pricingMap);
      await deductAndLogUsage(env, {
        keyHash: auth.keyHash,
        keyLast4: auth.keyRecord.last4,
        initialBalance: auth.keyRecord.balanceIdr,
        model: requestedModel,
        provider: providerLabel,
        promptTokens: inTok,
        completionTokens: outTok,
        costIdr,
      });
    });

    return new Response(readable, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "x-juragan-gateway": "cloudflare-workers",
        "x-juragan-model": requestedModel,
        "x-juragan-upstream-model": upstreamModel,
        "x-juragan-usd-rate": String(fx.rate),
      },
    });
  }

  const data = await upstreamRes.json();
  const u = data?.usage || {};
  const inTok = u.input_tokens ?? u.prompt_tokens ?? estIn;
  const outTok = u.output_tokens ?? u.completion_tokens ?? Math.max(10, Math.ceil(JSON.stringify(data?.output || data?.choices || "").length / 4));
  const costIdr = calculateUsageCost(requestedModel, inTok, outTok, fx.rate, markup, pricingMap);
  ctx.waitUntil(deductAndLogUsage(env, {
    keyHash: auth.keyHash,
    keyLast4: auth.keyRecord.last4,
    initialBalance: auth.keyRecord.balanceIdr,
    model: requestedModel,
    provider: providerLabel,
    promptTokens: inTok,
    completionTokens: outTok,
    costIdr,
  }));

  return jsonResponse(data, 200, {
    "x-juragan-gateway": "cloudflare-workers",
    "x-juragan-model": requestedModel,
    "x-juragan-upstream-model": upstreamModel,
    "x-juragan-usd-rate": String(fx.rate),
    "x-juragan-cost-idr": String(costIdr),
  });
}

async function handleGeminiNative(request, env, ctx, url) {
  const slug = url.pathname.replace(/^\/v1beta\/models\//, "");
  const [rawModel = "gemini-3.8-flash", rawAction = "generateContent"] = slug.split(":");
  const requestedModel = rawModel.trim();
  const action = rawAction.trim() || "generateContent";
  const isCount = action === "countTokens";

  const auth = await authenticateGatewayKey(
    request.headers.get("x-goog-api-key") || request.headers.get("authorization") || url.searchParams.get("key"),
    request.headers.get("cf-connecting-ip"),
    env
  );
  if (!auth.ok) return geminiError(auth.status, auth.status === 402 ? "RESOURCE_EXHAUSTED" : "UNAUTHENTICATED", auth.error);

  let body;
  try {
    body = await request.json();
  } catch {
    return geminiError(400, "INVALID_ARGUMENT", "Format JSON tidak valid.");
  }

  const [fx, pricingMap] = await Promise.all([getLiveUsdRate(), getLivePricingMap()]);
  const markup = getRetailMarkup(env);
  const estIn = estimateTokensFromBody(body);
  if (!isCount) {
    const minIdr = calculateUsageCost(requestedModel, estIn, 64, fx.rate, markup, pricingMap);
    if (auth.keyRecord.balanceIdr < minIdr) {
      return geminiError(402, "RESOURCE_EXHAUSTED", `Saldo kredit (Rp ${auth.keyRecord.balanceIdr}) tidak mencukupi (min Rp ${minIdr}).`);
    }
  }

  const engineOrigin = String(env.UPSTREAM_ENGINE_URL || "https://api.tokotokenai.com/v1").trim().replace(/\/+$/, "").replace(/\/(?:v1|v1beta)$/i, "");
  const engineKey = String(env.UPSTREAM_ENGINE_KEY || "").trim();
  const geminiKey = String(env.GEMINI_API_KEY || "").trim();
  if (!engineKey && !geminiKey) {
    return geminiError(503, "UNAVAILABLE", "UPSTREAM_ENGINE_KEY / GEMINI_API_KEY belum dikonfigurasi.");
  }

  const forwardParams = new URLSearchParams(url.searchParams);
  forwardParams.delete("key");
  const cleanSearch = forwardParams.toString() ? `?${forwardParams.toString()}` : "";

  const targetModel = resolveUpstreamModelAlias(requestedModel, env);
  const attempts = [];
  if (geminiKey && requestedModel.toLowerCase().includes("gemini")) {
    attempts.push({
      route: "gemini-direct",
      url: `https://generativelanguage.googleapis.com/v1beta/models/${requestedModel}:${action}${cleanSearch}`,
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      timeoutMs: 0,
    });
  }
  if (engineKey) {
    attempts.push({
      route: "primary",
      url: `${engineOrigin}/v1beta/models/${targetModel}:${action}${cleanSearch}`,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${engineKey}`, "x-goog-api-key": engineKey },
      timeoutMs: 10000,
    });
  }

  let upstreamRes = null;
  let usedRoute = "primary";
  let lastErrStatus = 502;
  let lastNetError = false;
  const serializedBody = JSON.stringify(body);

  const fetchAttempt = async (attempt) => {
    const ac = attempt.timeoutMs > 0 ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), attempt.timeoutMs) : null;
    try {
      return await fetch(attempt.url, {
        method: "POST",
        headers: attempt.headers,
        body: serializedBody,
        ...(ac ? { signal: ac.signal } : {}),
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      let res = await fetchAttempt(attempt);
      if (!res.ok && attempt.route === "gemini-direct" && (res.status === 503 || res.status === 429)) {
        await sleep(400);
        res = await fetchAttempt(attempt);
      }
      if (res.ok) {
        upstreamRes = res;
        usedRoute = attempt.route;
        lastNetError = false;
        break;
      }
      lastErrStatus = res.status;
      lastNetError = false;
      const retryable = [404, 429].includes(res.status) || res.status >= 500;
      if (!retryable) break;
    } catch {
      lastErrStatus = 504;
      lastNetError = true;
    }
  }

  if (!upstreamRes) {
    if (lastNetError) {
      return geminiError(504, "DEADLINE_EXCEEDED", "Koneksi engine Gemini melambat/timeout.");
    }
    const norm = normalizeUpstreamErrorStatus(lastErrStatus);
    return geminiError(norm.status, norm.status === 503 ? "UNAVAILABLE" : "INTERNAL", `Engine Gemini status ${lastErrStatus}.`);
  }

  if (action === "streamGenerateContent" && upstreamRes.body) {
    const readable = createLowCpuMeteredStream(upstreamRes.body, ctx, async (sample, totalBytes) => {
      const inTok = extractLastRegexInt(sample, /"promptTokenCount"\s*:\s*(\d+)/g) || estIn;
      const outTok = extractLastRegexInt(sample, /"candidatesTokenCount"\s*:\s*(\d+)/g) || Math.max(10, Math.ceil(totalBytes / 16));
      const costIdr = calculateUsageCost(requestedModel, inTok, outTok, fx.rate, markup, pricingMap);
      await deductAndLogUsage(env, {
        keyHash: auth.keyHash,
        keyLast4: auth.keyRecord.last4,
        initialBalance: auth.keyRecord.balanceIdr,
        model: requestedModel,
        provider: "gemini",
        promptTokens: inTok,
        completionTokens: outTok,
        costIdr,
      });
    });

    return new Response(readable, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": upstreamRes.headers.get("content-type") || "text/event-stream",
        "Cache-Control": "no-cache",
        "x-juragan-gateway": "cloudflare-workers",
        "x-juragan-model": requestedModel,
        "x-juragan-upstream-route": usedRoute,
      },
    });
  }

  let data;
  try {
    data = await upstreamRes.json();
  } catch {
    return geminiError(502, "INTERNAL", "Respons engine Gemini tidak valid.");
  }
  if (!isCount) {
    const inTok = data?.usageMetadata?.promptTokenCount || estIn;
    const outTok = data?.usageMetadata?.candidatesTokenCount || 32;
    const costIdr = calculateUsageCost(requestedModel, inTok, outTok, fx.rate, markup, pricingMap);
    ctx.waitUntil(deductAndLogUsage(env, {
      keyHash: auth.keyHash,
      keyLast4: auth.keyRecord.last4,
      initialBalance: auth.keyRecord.balanceIdr,
      model: requestedModel,
      provider: "gemini",
      promptTokens: inTok,
      completionTokens: outTok,
      costIdr,
    }));
  }
  return jsonResponse(data, 200, {
    "x-juragan-gateway": "cloudflare-workers",
    "x-juragan-model": requestedModel,
    "x-juragan-upstream-route": usedRoute,
  });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "GET" && (path === "/" || path === "/health")) {
      return jsonResponse({
        ok: true,
        service: "juragan-token-cf-gateway",
        streaming: "unlimited-wall-clock",
        configured: {
          supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY),
          upstream: Boolean(env.UPSTREAM_ENGINE_KEY),
          anthropicBackup: Boolean(env.ANTHROPIC_BACKUP_API_KEY),
          geminiDirect: Boolean(env.GEMINI_API_KEY),
        },
        retailMarkup: getRetailMarkup(env),
      });
    }

    if (request.method === "GET" && (path === "/v1/models" || path === "/models")) {
      const pricing = await getLivePricingMap();
      const ids = pricing.size > 0 ? Array.from(pricing.keys()) : Object.keys(STATIC_RATIOS);
      return jsonResponse({
        object: "list",
        data: ids.map((id) => ({ id, object: "model", owned_by: "juragan-token" })),
      });
    }

    if (request.method === "POST") {
      if (path === "/v1/messages/count_tokens" || path === "/messages/count_tokens") {
        return handleCountTokens(request, env, url);
      }
      if (path === "/v1/messages" || path === "/messages") {
        return handleMessages(request, env, ctx, url);
      }
      if (path === "/v1/responses" || path === "/responses") {
        return handleOpenAIProxy(request, env, ctx, url, "responses");
      }
      if (path === "/v1/chat/completions" || path === "/chat/completions") {
        return handleOpenAIProxy(request, env, ctx, url, "chat");
      }
      if (path.startsWith("/v1beta/models/")) {
        return handleGeminiNative(request, env, ctx, url);
      }
    }

    return openaiError(404, `Endpoint ${request.method} ${path} tidak ditemukan.`, "invalid_request_error", "not_found");
  },
};
