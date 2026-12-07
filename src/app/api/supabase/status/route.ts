import { NextRequest, NextResponse } from "next/server";
import { checkSupabaseHealth, syncBidirectionalStore } from "@/lib/supabase-sync";
import { getSupabaseServerEnv } from "@/lib/supabase-server";
import { getPaymentGatewayStatus } from "@/lib/payment-gateway";
import { getUpstreamEngineStatus } from "@/lib/gateway";
import { query } from "@/lib/store";
import { rateLimited, safeEqualSecret } from "@/lib/keys";

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(`status:${ip}`, 60, 60_000)) {
    return NextResponse.json({ success: false, error: "Terlalu banyak permintaan." }, { status: 429 });
  }

  const adminSecret = process.env.ADMIN_SECRET?.trim();
  const isAdminRequest = Boolean(
    adminSecret && safeEqualSecret(adminSecret, req.headers.get("x-admin-secret")?.trim())
  );

  const health = await checkSupabaseHealth();
  const paymentGateway = getPaymentGatewayStatus();
  const upstreamEngine = getUpstreamEngineStatus();
  const emailConfigured = Boolean(process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim());

  const publicPayload = {
    success: true,
    timestamp: new Date().toISOString(),
    health: {
      connected: health.connected,
      latencyMs: health.latencyMs,
      tables: health.tables,
      rpcs: health.rpcs,
      schemaComplete: health.schemaComplete,
    },
    pillars: {
      email: {
        configured: emailConfigured,
      },
      paymentGateway: {
        provider: paymentGateway.provider,
        isLiveConfigured: paymentGateway.isLiveConfigured,
        demoMode: paymentGateway.demoMode,
        productionHardened: paymentGateway.productionHardened,
      },
      upstreamEngine: {
        hasEngineMasterKey: upstreamEngine.hasEngineMasterKey,
        hasGeminiDirectKey: upstreamEngine.hasGeminiDirectKey,
        mode: upstreamEngine.mode,
      },
    },
    security: {
      productionHardened: paymentGateway.productionHardened,
    },
  };

  if (!isAdminRequest) {
    return NextResponse.json(publicPayload, { headers: { "Cache-Control": "no-store" } });
  }

  const serverEnv = getSupabaseServerEnv();
  const jwksConfigured = Boolean(serverEnv?.jwks);
  const localStats = await query((db) => ({
    ordersCount: Object.keys(db.orders || {}).length,
    keysCount: Object.keys(db.keys || {}).length,
    usageLogsCount: (db.usageLogs || []).length,
  }));

  return NextResponse.json(
    {
      ...publicPayload,
      adminDiagnostics: {
        sdk: "@supabase/server",
        isServiceRole: health.isServiceRole,
        jwksConfigured,
        localStore: localStats,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const adminSecret = process.env.ADMIN_SECRET?.trim();
  const providedSecret = req.headers.get("x-admin-secret")?.trim();
  if (!adminSecret || !safeEqualSecret(adminSecret, providedSecret)) {
    return NextResponse.json(
      { success: false, error: "Akses ditolak: Sinkronisasi paksa memerlukan header x-admin-secret." },
      { status: 403 }
    );
  }

  try {
    const syncResult = await syncBidirectionalStore();
    return NextResponse.json({
      success: true,
      message: "Sinkronisasi dua arah antara Local Store & Supabase Cloud berhasil dijalankan.",
      result: syncResult,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Gagal menjalankan sinkronisasi Supabase.",
      },
      { status: 500 }
    );
  }
}
