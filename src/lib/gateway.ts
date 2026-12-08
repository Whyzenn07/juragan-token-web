import { rateLimited, sha256 } from "./keys";
import { query, mutate, type KeyRecord } from "./store";
import { syncKeyToSupabase, syncUsageLogToSupabase, getSupabaseConfig, fetchKeyFromSupabase } from "./supabase-sync";
import { modelsCatalog, inputIdrPer1M, outputIdrPer1M, isPerImage, tierOf, RETAIL_MARKUP, USD_RATE } from "@/data/catalog";
import { getCachedUsdIdrRateSync, getLiveUsdIdrRate } from "./exchange-rate";
import { getLiveModelRatioSync, getLivePricingMap, getRetailMarkup } from "./live-pricing";

export { getLiveUsdIdrRate, getLivePricingMap, getRetailMarkup };

export const MAX_CONCURRENT_STREAMS = 5;
const activeStreams = new Map<string, number>();

/**
 * Batas konkurensi: maksimal 5 stream/request simultan per API Key (PRD Bagian 8.2)
 */
export function acquireStreamSlot(keyHash: string): boolean {
  const current = activeStreams.get(keyHash) ?? 0;
  if (current >= MAX_CONCURRENT_STREAMS) {
    return false;
  }
  activeStreams.set(keyHash, current + 1);
  return true;
}

export function releaseStreamSlot(keyHash: string): void {
  const current = activeStreams.get(keyHash) ?? 0;
  if (current <= 1) {
    activeStreams.delete(keyHash);
  } else {
    activeStreams.set(keyHash, current - 1);
  }
}

/**
 * Rate-Limiting per API Key (PRD Bagian 8.2):
 * - 60 RPM untuk model umum (Gemini Flash/Pro)
 * - 20 RPM untuk model frontier reasoning (Claude, GPT-4o, DeepSeek)
 */
export function checkGatewayRateLimit(keyHash: string, model: string): { limited: boolean; rpmLimit: number } {
  const m = (model || "").toLowerCase();
  const isFrontier = !m.includes("gemini") && m !== "default" && m !== "gpt-3.5-turbo";
  const rpmLimit = isFrontier ? 20 : 60;
  const bucketKey = `gw:${isFrontier ? "frontier" : "general"}:${keyHash}`;
  return {
    limited: rateLimited(bucketKey, rpmLimit, 60_000),
    rpmLimit,
  };
}

/**
 * Estimasi jumlah token berdasarkan panjang teks (~4 karakter per token)
 */
export function estimateTokensFromText(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimatePromptTokens(messages: unknown[]): number {
  if (!Array.isArray(messages)) return 32;
  let totalChars = 0;
  for (const msg of messages) {
    if (msg && typeof msg === "object") {
      const content = (msg as Record<string, unknown>).content;
      if (typeof content === "string") {
        totalChars += content.length + 12;
      } else if (Array.isArray(content)) {
        totalChars += JSON.stringify(content).length;
      }
    }
  }
  return Math.max(10, Math.ceil(totalChars / 4));
}

export function estimateResponsesInputTokens(input: unknown, instructions?: unknown): number {
  let totalChars = 0;
  if (typeof instructions === "string") {
    totalChars += instructions.length;
  }
  if (typeof input === "string") {
    totalChars += input.length;
  } else if (input !== undefined && input !== null) {
    try {
      totalChars += JSON.stringify(input).length;
    } catch {
      totalChars += 64;
    }
  }
  return Math.max(10, Math.ceil(totalChars / 4));
}

export function estimateAnthropicRequestTokens(body: Record<string, unknown>): number {
  let totalChars = 0;
  if (typeof body.system === "string") {
    totalChars += body.system.length;
  } else if (Array.isArray(body.system)) {
    try {
      totalChars += JSON.stringify(body.system).length;
    } catch {
      totalChars += 64;
    }
  }
  if (Array.isArray(body.tools)) {
    try {
      totalChars += JSON.stringify(body.tools).length;
    } catch {
      totalChars += 128;
    }
  }
  const msgTokens = Array.isArray(body.messages) ? estimatePromptTokens(body.messages) : 10;
  return Math.max(10, msgTokens + Math.ceil(totalChars / 4));
}

export function calculateAnthropicBilledInputTokens(
  usage:
    | {
        input_tokens?: number;
        cache_creation_input_tokens?: number;
        cache_read_input_tokens?: number;
      }
    | undefined,
  fallbackInputTokens: number
): number {
  if (
    usage &&
    (typeof usage.input_tokens === "number" ||
      typeof usage.cache_creation_input_tokens === "number" ||
      typeof usage.cache_read_input_tokens === "number")
  ) {
    const base = typeof usage.input_tokens === "number" ? usage.input_tokens : 0;
    const cacheCreate =
      typeof usage.cache_creation_input_tokens === "number"
        ? Math.ceil(usage.cache_creation_input_tokens * 1.25)
        : 0;
    const cacheRead =
      typeof usage.cache_read_input_tokens === "number"
        ? Math.ceil(usage.cache_read_input_tokens * 0.1)
        : 0;
    return Math.max(1, base + cacheCreate + cacheRead);
  }
  return fallbackInputTokens;
}

export type AnthropicBackupConfig = {
  baseUrl: string;
  apiKey: string;
  overrideModel: string;
};

export function getAnthropicBackupConfig(): AnthropicBackupConfig | null {
  const apiKey = (process.env.ANTHROPIC_BACKUP_API_KEY || "").trim();
  if (!apiKey) return null;

  let baseUrl = (process.env.ANTHROPIC_BACKUP_BASE_URL || "https://api.anthropic.com/v1")
    .trim()
    .replace(/\/+$/, "");
  if (!/\/v1$/i.test(baseUrl)) {
    baseUrl = `${baseUrl}/v1`;
  }

  const overrideModel = (process.env.ANTHROPIC_BACKUP_MODEL || "").trim();
  return {
    baseUrl,
    apiKey,
    overrideModel,
  };
}

export type AuthResult = {
  ok: boolean;
  error?: string;
  status?: number;
  keyRecord?: KeyRecord;
  keyHash?: string;
};

function normalizeIp(ip: string): string {
  const cleaned = ip.trim().toLowerCase();
  if (cleaned.startsWith("::ffff:")) return cleaned.slice(7);
  return cleaned;
}

export function isIpAllowed(clientIp: string | null | undefined, allowedIps?: string[]): boolean {
  if (!allowedIps || allowedIps.length === 0) return true;
  if (!clientIp) return false;

  const ip = normalizeIp(clientIp);
  return allowedIps.some((entry) => {
    const rule = normalizeIp(entry);
    if (!rule) return false;
    if (rule === "*" || rule === ip) return true;
    // Dukungan wildcard prefix sederhana (misal 103.45.12.*)
    if (rule.endsWith(".*")) {
      const prefix = rule.slice(0, -1);
      return ip.startsWith(prefix);
    }
    // Dukungan CIDR /24 umum untuk subnet kantor Enterprise
    if (rule.endsWith("/24")) {
      const baseParts = rule.slice(0, -3).split(".");
      const ipParts = ip.split(".");
      if (baseParts.length === 4 && ipParts.length === 4) {
        return baseParts[0] === ipParts[0] && baseParts[1] === ipParts[1] && baseParts[2] === ipParts[2];
      }
    }
    return false;
  });
}

/**
 * Autentikasi API Key `jt-live-...` dari database lokal atau Supabase cloud
 * termasuk penegakan opsional Enterprise IP Whitelist (PDF Slide 5).
 */
export async function authenticateGatewayKey(
  authHeader: string | null,
  clientIp?: string | null
): Promise<AuthResult> {
  if (!authHeader) {
    return {
      ok: false,
      status: 401,
      error: "Header Authorization tidak ditemukan. Gunakan format: 'Authorization: Bearer jt-live-...'",
    };
  }

  const parts = authHeader.split(" ");
  const rawKey = parts.length === 2 && parts[0].toLowerCase() === "bearer" ? parts[1].trim() : authHeader.trim();

  if (!rawKey.startsWith("jt-live-") || rawKey.length < 20) {
    return {
      ok: false,
      status: 401,
      error: "Format API Key tidak valid. API Key resmi Juragan Token diawali dengan 'jt-live-'",
    };
  }

  const hash = sha256(rawKey);

  // 1. Cek di local store
  let record = await query((db) => db.keys[hash]);

  // 2. Di serverless (Vercel / Netlify) atau jika belum ada di lokal, hydrate dari Supabase Cloud
  const isServerless = Boolean(
    process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  if (!record || isServerless) {
    const remote = await fetchKeyFromSupabase(hash);
    if (remote) {
      record = remote;
      await mutate((db) => {
        db.keys[hash] = remote;
      });
    }
  }

  if (!record) {
    return {
      ok: false,
      status: 401,
      error: `API Key tidak terdaftar atau tidak aktif. Periksa kembali kunci Anda di ${getPublicPortalUrl()}`,
    };
  }

  if (record.status !== "active") {
    return {
      ok: false,
      status: 403,
      error: `API Key dalam status non-aktif (${record.status}). Hubungi bantuan di WhatsApp 0812-2698-3990.`,
    };
  }

  if (record.allowedIps && record.allowedIps.length > 0 && !isIpAllowed(clientIp, record.allowedIps)) {
    return {
      ok: false,
      status: 403,
      error: `Akses ditolak oleh Enterprise IP Whitelist. Alamat IP (${clientIp || "tidak dikenal"}) tidak terdaftar pada API Key ini.`,
    };
  }

  if (record.balanceIdr <= 0) {
    return {
      ok: false,
      status: 402,
      error: `Saldo kredit Juragan Token Anda telah habis (Rp 0). Silakan lakukan top-up paket di ${getPublicPortalUrl()}`,
    };
  }

  return {
    ok: true,
    keyRecord: record,
    keyHash: hash,
  };
}

export function getPublicPortalUrl(): string {
  const origin = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.URL ||
    "https://juragan-token-web.netlify.app"
  )
    .trim()
    .replace(/\/+$/, "");
  return `${origin}/dashboard`;
}

export type UpstreamEngineStatus = {
  engineUrl: string;
  hasEngineMasterKey: boolean;
  hasGeminiDirectKey: boolean;
  routeAllToCentralEngine: boolean;
  mode: "live_central_engine" | "hybrid_gemini_fallback" | "awaiting_dev_key";
};

/**
 * Status kesiapan koneksi ke Master LLM Engine (https://api.tokotokenai.com/v1).
 * Begitu tim developer mengisi UPSTREAM_ENGINE_KEY di .env / Vercel, mode langsung berubah ke "live_central_engine".
 */
export function getUpstreamEngineStatus(): UpstreamEngineStatus {
  const engineUrl = (process.env.UPSTREAM_ENGINE_URL || "https://api.tokotokenai.com/v1").trim().replace(/\/+$/, "");
  const engineKey = (
    process.env.UPSTREAM_ENGINE_KEY ||
    process.env.TOKOTOKENAI_API_KEY ||
    ""
  ).trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const routeAll = (process.env.UPSTREAM_ROUTE_ALL || "false").toLowerCase() === "true";

  let mode: UpstreamEngineStatus["mode"] = "awaiting_dev_key";
  if (engineKey) {
    mode = "live_central_engine";
  } else if (geminiKey) {
    mode = "hybrid_gemini_fallback";
  }

  return {
    engineUrl,
    hasEngineMasterKey: Boolean(engineKey),
    hasGeminiDirectKey: Boolean(geminiKey),
    routeAllToCentralEngine: routeAll || (Boolean(engineKey) && !geminiKey),
    mode,
  };
}

/**
 * Mengembalikan origin domain upstream tanpa akhiran `/v1` atau `/v1beta` ganda
 * agar pemanggilan endpoint Gemini Native (`/v1beta/models/...`) cocok dengan root domain `api.tokotokenai.com`.
 */
export function getUpstreamEngineOrigin(engineUrl?: string): string {
  const base = (engineUrl || getUpstreamEngineStatus().engineUrl)
    .trim()
    .replace(/\/+$/, "");
  return base.replace(/\/(?:v1|v1beta)$/i, "");
}

/**
 * Peta terjemahan nama model katalog ritel Juragan Token ke model ID aktif di upstream (`api.tokotokenai.com`).
 * Dapat ditimpa secara dinamis tanpa ubah kode lewat env `UPSTREAM_MODEL_ALIAS_JSON`.
 */
export const DEFAULT_UPSTREAM_MODEL_ALIASES: Readonly<Record<string, string>> = {
  "claude-fable-5-2": "claude-fable-5-1",
  "gpt-6.2-astra": "gpt-5.5",
  "gpt-6.1-sol": "gpt-6-sol",
  "gemini-4-carbon": "gemini-4-argon",
  // Model helper/internal yang otomatis dipanggil Claude Code CLI
  "claude-3-5-haiku-20241022": "claude-haiku-4-5",
  "claude-3-5-haiku-latest": "claude-haiku-4-5",
  "claude-sonnet-4-5-20250929": "claude-sonnet-5-5",
  "claude-sonnet-4-5": "claude-sonnet-5-5",
  "claude-3-7-sonnet-20250219": "claude-sonnet-5-5",
  "claude-3-5-sonnet-20241022": "claude-sonnet-5-5",
  "claude-sonnet-4-20250514": "claude-sonnet-5-5",
  "claude-opus-4-1-20250805": "claude-opus-5-5",
  "claude-opus-4-20250514": "claude-opus-5-5",
};

function parseCustomAliasOverrides(): Record<string, string> {
  const raw = (process.env.UPSTREAM_MODEL_ALIAS_JSON || "").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const cleanKey = k.trim().toLowerCase();
      if (cleanKey && typeof v === "string" && v.trim()) {
        out[cleanKey] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function resolveUpstreamModelAlias(inputModel: string): string {
  const clean = (inputModel || "").trim();
  if (!clean) return clean;
  if ((process.env.UPSTREAM_DISABLE_MODEL_ALIASES || "").trim().toLowerCase() === "true") {
    return clean;
  }
  const overrides = parseCustomAliasOverrides();
  const merged: Record<string, string> = {
    ...DEFAULT_UPSTREAM_MODEL_ALIASES,
    ...overrides,
  };
  const mapped = merged[clean.toLowerCase()];
  return mapped && mapped.trim() ? mapped.trim() : clean;
}

export function resolveResponsesUpstreamModel(inputModel: string): string {
  const clean = (inputModel || "").trim();
  if (!clean) return clean;
  const overrides = parseCustomAliasOverrides();
  const lower = clean.toLowerCase();
  if (lower === "gpt-6.1-sol" && !overrides[lower]) {
    return "gpt-6.1-sol";
  }
  return resolveUpstreamModelAlias(clean);
}

/**
 * Mengembalikan daftar kandidat model Anthropic sekeluarga yang terurut dan terdeduplikasi
 * untuk failover otomatis saat pool upstream tertentu sedang penuh/503.
 */
export function getClaudeFallbackModels(primaryModel: string): string[] {
  const primary = (primaryModel || "").trim();
  const lower = primary.toLowerCase();
  if (!lower.includes("claude")) {
    return primary ? [primary] : [];
  }

  let fallbacks: string[];
  if (lower.includes("haiku")) {
    fallbacks = ["claude-haiku-4-5", "claude-haiku-5-5", "claude-haiku-4-5-20251001"];
  } else if (lower.includes("opus")) {
    fallbacks = ["claude-opus-5-5", "claude-opus-5", "claude-opus-4-6"];
  } else if (lower.includes("fable")) {
    fallbacks = ["claude-fable-5-1", "claude-fable-5"];
  } else {
    fallbacks = ["claude-sonnet-4-6", "claude-sonnet-5-5", "claude-sonnet-5"];
  }

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const candidate of [primary, ...fallbacks]) {
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      ordered.push(candidate);
      if (ordered.length >= 3) break;
    }
  }
  return ordered;
}

/**
 * Mengembalikan kandidat model Google AI Studio langsung untuk endpoint `/v1beta/models`.
 */
export function getGeminiDirectCandidates(requestedModel: string): string[] {
  const lower = (requestedModel || "").toLowerCase();
  if (lower.includes("pro")) {
    return ["gemini-pro-latest", "gemini-flash-lite-latest", "gemini-flash-latest"];
  }
  return ["gemini-flash-lite-latest", "gemini-flash-latest"];
}

/**
 * Normalisasi nama model ke provider upstream yang sesuai.
 * - Jika UPSTREAM_ENGINE_KEY (https://api.tokotokenai.com/v1) sudah diisi dan UPSTREAM_ROUTE_ALL="true" (atau GEMINI_API_KEY kosong),
 *   semua model termasuk Gemini diarahkan langsung ke Central Engine https://api.tokotokenai.com/v1.
 * - Model Claude, GPT-4o, DeepSeek, Qwen, Grok, Kimi, MiniMax selalu diarahkan ke Pass-Through Engine (https://api.tokotokenai.com/v1).
 */
export function resolveUpstreamModel(inputModel: string): {
  provider: "gemini" | "engine";
  targetModel: string;
} {
  const m = (inputModel || "gemini-3.5-flash").toLowerCase().trim();
  const engineStatus = getUpstreamEngineStatus();

  if (engineStatus.routeAllToCentralEngine) {
    return {
      provider: "engine",
      targetModel: resolveUpstreamModelAlias(inputModel || "gemini-3.5-flash"),
    };
  }

  // Mapping Google Gemini (bisa diproses lokal mandiri via GEMINI_API_KEY)
  if (
    m.includes("gemini") ||
    m === "default" ||
    m === "gpt-3.5-turbo" // fallback umum untuk client lama
  ) {
    if (m.includes("pro")) return { provider: "gemini", targetModel: "gemini-pro-latest" };
    return { provider: "gemini", targetModel: "gemini-flash-lite-latest" };
  }

  // Model lainnya (Claude Opus/Sonnet, GPT-4o/Astra, DeepSeek) diarahkan ke Pass-Through Engine (https://api.tokotokenai.com/v1)
  return {
    provider: "engine",
    targetModel: resolveUpstreamModelAlias(inputModel),
  };
}

/**
 * Perhitungan tarif Rupiah per token berdasarkan rasio harga live upstream + margin ritel (RETAIL_MARKUP)
 * + kurs USD/IDR live (Single Source of Truth yang identik dengan UI /api/models/sync).
 */
export function calculateUsageCost(
  model: string,
  promptTokens: number,
  completionTokens: number,
  usdRate?: number
): number {
  const effectiveRate =
    typeof usdRate === "number" && usdRate > 10_000 ? usdRate : getCachedUsdIdrRateSync();
  const markup = getRetailMarkup();
  const m = (model || "").toLowerCase().trim();
  const catalogMatch = modelsCatalog.find(
    (item) => item.id.toLowerCase() === m || item.name.toLowerCase() === m
  );

  const aliasId = resolveUpstreamModelAlias(m).toLowerCase();
  const liveRatio = getLiveModelRatioSync(m) || (aliasId !== m ? getLiveModelRatioSync(aliasId) : null);

  if (catalogMatch && !isPerImage(catalogMatch)) {
    const effectiveModel = liveRatio
      ? { ...catalogMatch, ratio: liveRatio.ratio, completionRatio: liveRatio.completionRatio }
      : catalogMatch;
    const inCost = (promptTokens / 1_000_000) * inputIdrPer1M(effectiveModel, effectiveRate, markup);
    const outCost = (completionTokens / 1_000_000) * outputIdrPer1M(effectiveModel, effectiveRate, markup);
    const total = Math.ceil(inCost + outCost);
    const tier = tierOf(effectiveModel);
    const floor = tier === "Hemat" ? 5 : tier === "Seimbang" ? 15 : 25;
    return Math.max(floor, total);
  }

  if (liveRatio) {
    const inRatePer1M = liveRatio.ratio * 2 * effectiveRate * markup;
    const outRatePer1M = inRatePer1M * liveRatio.completionRatio;
    const total = Math.ceil(
      (promptTokens / 1_000_000) * inRatePer1M + (completionTokens / 1_000_000) * outRatePer1M
    );
    return Math.max(15, total);
  }

  const fxMultiplier = (effectiveRate / USD_RATE) * (markup / RETAIL_MARKUP);

  // Gemini Flash: sangat hemat (Rp 20 per 1.000 tokens pada snapshot kurs dasar)
  if (m.includes("flash")) {
    const totalTokens = promptTokens + completionTokens;
    const cost = Math.ceil((totalTokens / 1000) * 20 * fxMultiplier);
    return Math.max(5, cost);
  }

  // Gemini Pro: (Rp 60 per 1.000 tokens pada snapshot kurs dasar)
  if (m.includes("pro")) {
    const totalTokens = promptTokens + completionTokens;
    const cost = Math.ceil((totalTokens / 1000) * 60 * fxMultiplier);
    return Math.max(15, cost);
  }

  // Model frontier lainnya (Claude / GPT / DeepSeek): (Rp 200 per 1.000 tokens pada snapshot kurs dasar)
  const totalTokens = promptTokens + completionTokens;
  const cost = Math.ceil((totalTokens / 1000) * 200 * fxMultiplier);
  return Math.max(25, cost);
}

/**
 * Error Shield Upstream: memetakan status 401/403 dari server upstream menjadi 503
 * agar klien (Claude Code CLI / Codex CLI) tidak mengira kunci pelanggan `jt-live-...` gagal login.
 */
export function normalizeUpstreamErrorStatus(
  upstreamStatus: number,
  rawMessage?: string
): {
  status: number;
  anthropicType: string;
  openaiType: string;
  openaiCode: string;
  message?: string;
} {
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return {
      status: 503,
      anthropicType: "overloaded_error",
      openaiType: "server_error",
      openaiCode: "upstream_pool_limited",
      message: rawMessage,
    };
  }
  if (upstreamStatus === 429) {
    return {
      status: 429,
      anthropicType: "rate_limit_error",
      openaiType: "rate_limit_error",
      openaiCode: "upstream_rate_limited",
      message: rawMessage,
    };
  }
  if (upstreamStatus === 504) {
    return {
      status: 504,
      anthropicType: "overloaded_error",
      openaiType: "server_error",
      openaiCode: "upstream_timeout",
      message: rawMessage,
    };
  }
  if (upstreamStatus >= 500) {
    return {
      status: upstreamStatus,
      anthropicType: "overloaded_error",
      openaiType: "server_error",
      openaiCode: "upstream_unavailable",
      message: rawMessage,
    };
  }
  return {
    status: upstreamStatus,
    anthropicType: "invalid_request_error",
    openaiType: "api_error",
    openaiCode: "upstream_error",
    message: rawMessage,
  };
}

/**
 * Estimasi biaya minimum sebelum memanggil upstream untuk mencegah overdraft (saldo Rp 1 menguras Master Key).
 */
export function estimateMinimumRequestCost(
  model: string,
  promptTokens: number,
  usdRate?: number
): number {
  return calculateUsageCost(model, promptTokens, 64, usdRate);
}

/**
 * Sanitasi pesan error upstream agar tidak membocorkan API key/token ke klien.
 */
export function sanitizeUpstreamErrorMessage(message: string): string {
  if (!message) return "";
  const redacted = message
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_KEY]")
    .replace(/sk-[A-Za-z0-9\-_]{16,}/g, "[REDACTED_KEY]")
    .replace(/jt-live-[A-Za-z0-9\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/\s*\(request id:[^)]*\)/gi, "")
    .trim();

  if (/代理预付|预授权额度|insufficient_user_quota/i.test(redacted)) {
    return "Pool kuota upstream untuk model ini sedang terbatas. Silakan coba model lain atau hubungi admin Juragan Token.";
  }
  if (/supply pool unavailable/i.test(redacted)) {
    return "Pool server upstream untuk model ini sedang sibuk/tidak tersedia sementara. Silakan coba lagi sesaat lagi.";
  }
  if (/system cpu overloaded/i.test(redacted)) {
    return "Server engine upstream sedang mengalami lonjakan trafik sementara. Silakan ulangi permintaan beberapa detik lagi.";
  }
  return redacted;
}

/**
 * Potong saldo kredit key secara atomic di Supabase (via RPC atau upsert) & local store
 */
export async function deductKeyBalance(keyHash: string, costIdr: number): Promise<number> {
  let remaining = 0;
  const { url: sbUrl, key: sbKey, isConfigured: sbConfigured } = getSupabaseConfig();

  // 1. Coba eksekusi RPC atomik di Supabase jika tersedia
  let rpcHandled = false;
  if (sbConfigured) {
    try {
      const rpcRes = await fetch(`${sbUrl}/rest/v1/rpc/deduct_token_balance`, {
        method: "POST",
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          target_key_hash: keyHash,
          deduct_amount: costIdr,
        }),
      });
      if (rpcRes.ok) {
        const rpcData = await rpcRes.json();
        const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
        if (row && row.success === true && typeof row.new_balance !== "undefined") {
          remaining = Math.max(0, Number(row.new_balance));
          rpcHandled = true;
        }
      }
    } catch {
      // Fallback ke metode standar jika fungsi RPC belum dibuat di database
    }
  }

  // 2. Update di local store
  const updatedRecord = await mutate((db) => {
    const rec = db.keys[keyHash];
    if (rec) {
      rec.balanceIdr = rpcHandled ? remaining : Math.max(0, rec.balanceIdr - costIdr);
      remaining = rec.balanceIdr;
      return rec;
    }
    return null;
  });

  // 3. Jika RPC belum aktif di Supabase, sinkronkan saldo baru via REST upsert / PATCH
  if (!rpcHandled) {
    if (updatedRecord) {
      await syncKeyToSupabase(updatedRecord).catch((err) => {
        console.warn("[GATEWAY DEDUCT] Gagal sync pengurangan saldo ke Supabase:", err);
      });
    } else if (sbConfigured) {
      try {
        const remote = await fetchKeyFromSupabase(keyHash);
        if (remote) {
          remote.balanceIdr = Math.max(0, remote.balanceIdr - costIdr);
          remaining = remote.balanceIdr;
          await syncKeyToSupabase(remote);
          await mutate((db) => {
            db.keys[keyHash] = remote;
          });
        }
      } catch (err) {
        console.warn("[GATEWAY DEDUCT] Gagal patch balance di Supabase:", err);
      }
    }
  }

  return remaining;
}

export type RecordUsageParams = {
  keyHash: string;
  keyLast4: string;
  model: string;
  provider: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costIdr: number;
  remainingBalanceIdr: number;
};

/**
 * Catat riwayat inferensi chat ke memory store lokal dan Supabase public.usage_logs
 */
export async function recordUsageLog(params: RecordUsageParams): Promise<void> {
  const logId = `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  // 1. Simpan di local store
  await mutate((db) => {
    if (!db.usageLogs) db.usageLogs = [];
    db.usageLogs.unshift({
      id: logId,
      ...params,
      createdAt: now,
    });
    if (db.usageLogs.length > 200) db.usageLogs = db.usageLogs.slice(0, 200);
  }).catch(() => undefined);

  // 2. Kirim ke Supabase public.usage_logs
  await syncUsageLogToSupabase({
    ...params,
    createdAt: now,
  }).catch(() => undefined);
}
