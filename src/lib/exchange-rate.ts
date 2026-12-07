import { USD_RATE } from "@/data/catalog";

export type LiveFxSource =
  | "live_forex_open_er"
  | "live_forex_frankfurter"
  | "snapshot_fallback";

export type LiveUsdIdrResult = {
  rate: number;
  rawRate: number;
  source: LiveFxSource;
  updatedAt: string;
};

const FX_CACHE_TTL_MS = 15 * 60_000;
const FX_TIMEOUT_MS = 2500;

let _fxCache: { value: LiveUsdIdrResult; expiresAt: number } | null = null;
let _inFlight: Promise<LiveUsdIdrResult> | null = null;

function parseSpreadPercent(): number {
  const raw = (process.env.FX_SPREAD_PERCENT || "").trim();
  if (!raw) return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 50) return 0;
  return num;
}

function applySpread(rawRate: number): number {
  const spread = parseSpreadPercent();
  if (spread <= 0) return Math.round(rawRate);
  return Math.ceil(rawRate * (1 + spread / 100));
}

function isValidIdrRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 10_000 && value < 100_000;
}

async function fetchJsonWithTimeout(url: string): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FX_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return json;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchLatestFxRate(): Promise<LiveUsdIdrResult> {
  const nowIso = new Date().toISOString();

  // 1. Sumber primer: ExchangeRate-API (open.er-api.com)
  const erData = await fetchJsonWithTimeout("https://open.er-api.com/v6/latest/USD");
  const erRates = erData?.rates as Record<string, unknown> | undefined;
  if (erRates && isValidIdrRate(erRates.IDR)) {
    const rawRate = Math.round(erRates.IDR);
    return {
      rate: applySpread(erRates.IDR),
      rawRate,
      source: "live_forex_open_er",
      updatedAt:
        typeof erData?.time_last_update_utc === "string" ? erData.time_last_update_utc : nowIso,
    };
  }

  // 2. Sumber cadangan: Frankfurter (European Central Bank / pasar spot harian)
  const frankData = await fetchJsonWithTimeout(
    "https://api.frankfurter.app/latest?from=USD&to=IDR"
  );
  const frankRates = frankData?.rates as Record<string, unknown> | undefined;
  if (frankRates && isValidIdrRate(frankRates.IDR)) {
    const rawRate = Math.round(frankRates.IDR);
    return {
      rate: applySpread(frankRates.IDR),
      rawRate,
      source: "live_forex_frankfurter",
      updatedAt: typeof frankData?.date === "string" ? frankData.date : nowIso,
    };
  }

  // 3. Fallback aman jika seluruh endpoint forex tidak terjangkau (pakai snapshot/stale cache)
  if (_fxCache) {
    return _fxCache.value;
  }
  return {
    rate: applySpread(USD_RATE),
    rawRate: USD_RATE,
    source: "snapshot_fallback",
    updatedAt: nowIso,
  };
}

/**
 * Ambil kurs USD/IDR real-time dengan cache memori 15 menit & in-flight deduplication
 * agar seluruh perhitungan token gateway dan katalog sinkron tanpa menambah latensi.
 */
export async function getLiveUsdIdrRate(opts?: {
  forceRefresh?: boolean;
}): Promise<LiveUsdIdrResult> {
  if (!opts?.forceRefresh && _fxCache && Date.now() < _fxCache.expiresAt) {
    return _fxCache.value;
  }

  if (_inFlight) {
    return _inFlight;
  }

  _inFlight = fetchLatestFxRate()
    .then((result) => {
      const ttl = result.source === "snapshot_fallback" ? 60_000 : FX_CACHE_TTL_MS;
      _fxCache = {
        value: result,
        expiresAt: Date.now() + ttl,
      };
      return result;
    })
    .finally(() => {
      _inFlight = null;
    });

  return _inFlight;
}

/**
 * Pembacaan sinkron kurs USD/IDR dari cache terakhir (fallback ke USD_RATE statis).
 */
export function getCachedUsdIdrRateSync(): number {
  if (_fxCache && isValidIdrRate(_fxCache.value.rate)) {
    return _fxCache.value.rate;
  }
  return applySpread(USD_RATE);
}
