import { NextRequest, NextResponse } from "next/server";
import {
  findAuthUserForPasswordReset,
  isLocalDevAuthEnabled,
  signPasswordResetToken,
} from "@/lib/auth";
import { rateLimited } from "@/lib/keys";
import { sendPasswordResetEmail } from "@/lib/receipt-email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveRequestOrigin(req: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (configured && configured.startsWith("http") && !configured.includes("localhost")) {
    return configured;
  }
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "http";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  if (host) {
    return `${proto}://${host}`;
  }
  return req.nextUrl.origin;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(`auth-forgot:${ip}`, 5, 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan reset kata sandi. Coba lagi dalam 1 menit." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { email?: string };
  const email = (body.email ?? "").trim().toLowerCase();

  if (!EMAIL_RE.test(email)) {
    return NextResponse.json(
      { success: false, error: "Masukkan format alamat Gmail / email yang valid." },
      { status: 400 }
    );
  }

  const genericMessage =
    "Jika alamat email terdaftar di sistem kami, tautan reset kata sandi telah dikirim. Silakan periksa kotak masuk atau folder Spam Anda.";

  const account = await findAuthUserForPasswordReset(email);
  if (!account) {
    return NextResponse.json({ success: true, message: genericMessage });
  }

  const token = signPasswordResetToken({
    userId: account.id,
    email: account.email,
    versionHash: account.versionHash,
    ttlMs: 30 * 60 * 1000,
  });

  const origin = resolveRequestOrigin(req);
  const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;

  const emailResult = await sendPasswordResetEmail({
    customerName: account.fullName,
    customerEmail: account.email,
    resetUrl,
    expiresMinutes: 30,
  }).catch(() => ({ status: "simulated" as const, message: "Email delivery deferred" }));

  const devResetUrl =
    isLocalDevAuthEnabled() && emailResult.status === "simulated" ? resetUrl : undefined;

  return NextResponse.json({
    success: true,
    message: genericMessage,
    ...(devResetUrl ? { devResetUrl } : {}),
  });
}
