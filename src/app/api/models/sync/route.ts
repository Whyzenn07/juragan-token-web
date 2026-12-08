import { NextResponse, connection } from "next/server";
import {
  modelsCatalog,
  inputIdrPer1M,
  outputIdrPer1M,
  perImageIdr,
  isPerImage,
  unitCostIdr,
  unitsForBudget,
  reachScore,
  ModelItem,
} from "@/data/catalog";
import { getLiveUsdIdrRate } from "@/lib/exchange-rate";
import { getLivePricingMap, getRetailMarkup } from "@/lib/live-pricing";

export async function GET() {
  await connection();
  const syncTimestamp = new Date().toISOString();

  // 1. Ambil kurs USD/IDR live & peta rasio harga live secara paralel (keduanya cache 15 menit)
  const [fx, pricingResult] = await Promise.all([
    getLiveUsdIdrRate(),
    getLivePricingMap(),
  ]);
  const activeUsdRate = fx.rate;
  const rateSource = fx.source;
  const retailMarkup = getRetailMarkup();
  const { map: ratioMap, source } = pricingResult;

  // 2. Sinkronkan model katalog dengan rasio live terverifikasi (dilindungi Sentinel Guard)
  const baseModels: ModelItem[] =
    ratioMap.size > 0
      ? modelsCatalog.map((m) => {
          const matched = ratioMap.get(m.id.toLowerCase());
          if (matched && !isPerImage(m)) {
            return {
              ...m,
              ratio: matched.ratio,
              completionRatio: matched.completionRatio,
            };
          }
          return { ...m };
        })
      : modelsCatalog;

  const finalModels = baseModels.map((m) => {
    const isImg = isPerImage(m);
    return {
      ...m,
      pricing: {
        inputIdr: isImg ? 0 : inputIdrPer1M(m, activeUsdRate, retailMarkup),
        outputIdr: isImg ? 0 : outputIdrPer1M(m, activeUsdRate, retailMarkup),
        perImageIdr: isImg ? perImageIdr(m, activeUsdRate, retailMarkup) : null,
        unitCostIdr: unitCostIdr(m, activeUsdRate, retailMarkup),
        ratio: m.ratio,
        completionRatio: m.completionRatio,
        unitsPer10k: unitsForBudget(m, 10_000, activeUsdRate, retailMarkup),
        reachScore: reachScore(m),
      },
    };
  });

  return NextResponse.json({
    status: "success",
    source,
    rateSource,
    lastSynced: syncTimestamp,
    usdRate: activeUsdRate,
    retailMarkup,
    gatewayOrigin: (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.URL ||
      "https://juragan-token-web.netlify.app"
    )
      .trim()
      .replace(/\/+$/, ""),
    totalModels: finalModels.length,
    models: finalModels,
  });
}
