export const DEFAULT_RETAIL_MARKUP = 1.25;

const CACHE_TTL_MS = 15 * 60 * 1000;
const PRICING_ENDPOINT = "https://api.tokotokenai.com/api/pricing";

export type LiveModelRatio = {
  ratio: number;
  completionRatio: number;
};

type CachedPricing = {
  map: Map<string, LiveModelRatio>;
  fetchedAt: number;
};

let pricingCache: CachedPricing | null = null;

/**
 * Mengembalikan pengali margin ritel aktif (default 1.25 = margin +25% di atas modal live upstream).
 * Dapat diatur kapan saja lewat env var RETAIL_MARKUP (rentang aman 1.0 - 3.0).
 */
export function getRetailMarkup(): number {
  const raw = (process.env.RETAIL_MARKUP || "").trim();
  if (!raw) return DEFAULT_RETAIL_MARKUP;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1.0 || parsed > 3.0) {
    return DEFAULT_RETAIL_MARKUP;
  }
  return Math.round(parsed * 1000) / 1000;
}

/**
 * Sentinel Guard: menolak rasio placeholder/disabled dari NewAPI upstream
 * (misal ratio 37.5 dengan completionRatio 1 pada model non-aktif).
 */
export function isValidUpstreamRatio(ratio: number, completionRatio: number): boolean {
  if (!Number.isFinite(ratio) || !Number.isFinite(completionRatio)) return false;
  if (ratio <= 0 || completionRatio <= 0) return false;
  if (ratio >= 25 && completionRatio <= 1) return false;
  return true;
}

type UpstreamPricingRow = {
  id?: string;
  name?: string;
  model?: string;
  model_name?: string;
  ratio?: number;
  model_ratio?: number;
  completion_ratio?: number;
  completionRatio?: number;
};

/**
 * Mengambil peta rasio harga live dari upstream (cache 15 menit) sebagai Single Source of Truth
 * antara tampilan katalog UI (/api/models/sync) dan pemotongan saldo gateway.
 */
export async function getLivePricingMap(): Promise<{
  map: Map<string, LiveModelRatio>;
  source: "gateway_live" | "gateway_cache" | "gateway_fallback";
}> {
  if (pricingCache && Date.now() - pricingCache.fetchedAt < CACHE_TTL_MS && pricingCache.map.size > 0) {
    return { map: pricingCache.map, source: "gateway_cache" };
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 4_000);
  try {
    const res = await fetch(PRICING_ENDPOINT, {
      signal: ac.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      const list: UpstreamPricingRow[] = Array.isArray(data) ? data : (data?.data || []);
      const nextMap = new Map<string, LiveModelRatio>();

      for (const item of list) {
        const modelId = (item.model_name || item.id || item.model || item.name || "")
          .toLowerCase()
          .trim();
        if (!modelId) continue;
        const ratio = Number(item.model_ratio ?? item.ratio);
        const completionRatio = Number(item.completion_ratio ?? item.completionRatio);
        if (!isValidUpstreamRatio(ratio, completionRatio)) continue;
        nextMap.set(modelId, { ratio, completionRatio });
      }

      if (nextMap.size > 0) {
        pricingCache = { map: nextMap, fetchedAt: Date.now() };
        return { map: nextMap, source: "gateway_live" };
      }
    }
  } catch {
    clearTimeout(timer);
  }

  if (pricingCache && pricingCache.map.size > 0) {
    return { map: pricingCache.map, source: "gateway_cache" };
  }
  return { map: new Map<string, LiveModelRatio>(), source: "gateway_fallback" };
}

/**
 * Mengambil rasio model live secara sinkron dari cache in-memory 15 menit (atau null bila belum di-warm).
 */
export function getLiveModelRatioSync(modelId: string): LiveModelRatio | null {
  if (!pricingCache || pricingCache.map.size === 0) return null;
  const clean = (modelId || "").toLowerCase().trim();
  if (!clean) return null;
  return pricingCache.map.get(clean) ?? null;
}
