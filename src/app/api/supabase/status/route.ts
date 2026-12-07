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

  const health = await checkSupabaseHealth();
  const serverEnv = getSupabaseServerEnv();
  const jwksConfigured = Boolean(serverEnv?.jwks);
  const paymentGateway = getPaymentGatewayStatus();
  const upstreamEngine = getUpstreamEngineStatus();
  const emailConfigured = Boolean(process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim());

  const localStats = await query((db) => ({
    ordersCount: Object.keys(db.orders || {}).length,
    keysCount: Object.keys(db.keys || {}).length,
    usageLogsCount: (db.usageLogs || []).length,
  }));

  return NextResponse.json({
    success: true,
    timestamp: new Date().toISOString(),
    health: {
      sdk: "@supabase/server",
      connected: health.connected,
      isServiceRole: health.isServiceRole,
      jwksConfigured,
      latencyMs: health.latencyMs,
      tables: health.tables,
      rpcs: health.rpcs,
      columns: health.columns,
      schemaComplete: health.schemaComplete,
    },
    pillars: {
      supabase: {
        sdk: "@supabase/server",
        connected: health.connected,
        isServiceRole: health.isServiceRole,
        jwksConfigured,
        latencyMs: health.latencyMs,
        tables: health.tables,
        rpcs: health.rpcs,
        columns: health.columns,
        schemaComplete: health.schemaComplete,
      },
      email: {
        configured: emailConfigured,
        fromName: process.env.GMAIL_FROM_NAME || "Juragantoken — PT Rejeki Digital Cemerlang",
      },
      paymentGateway,
      upstreamEngine,
    },
    security: {
      demoConfirmEnabled: paymentGateway.demoMode,
      productionHardened: paymentGateway.productionHardened,
    },
    localStore: localStats,
    hint: !health.schemaComplete
      ? "Skema penuh atau RPC atomik Supabase belum lengkap. Jalankan supabase/setup_all.sql di SQL Editor Supabase untuk mengaktifkan tabel profiles, admin_audit_logs, kolom B2B, dan proteksi anti-race-condition."
      : "Semua tabel, kolom Enterprise B2B, dan RPC atomik Supabase aktif.",
  });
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
