import { NextRequest, NextResponse } from "next/server";
import {
  createSignupOtpChallenge,
  findAuthUserForPasswordReset,
  isLocalDevAuthEnabled,
  isSignupOtpRequired,
} from "@/lib/auth";
import { rateLimited } from "@/lib/keys";
import { sendSignupOtpEmail } from "@/lib/receipt-email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(`auth-signup-otp-ip:${ip}`, 8, 5 * 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan kode OTP dari IP Anda. Coba lagi 5 menit." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    fullName?: string;
    email?: string;
    password?: string;
  };
  const fullName = (body.fullName ?? "").trim().slice(0, 80);
  const email = (body.email ?? "").trim().toLowerCase().slice(0, 120);
  const password = body.password ?? "";

  if (fullName.length < 2) {
    return NextResponse.json({ success: false, error: "Nama lengkap minimal 2 karakter." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ success: false, error: "Format alamat email Gmail tidak valid." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json(
      { success: false, error: "Kata sandi minimal 8 karakter untuk keamanan akun Anda." },
      { status: 400 }
    );
  }

  if (rateLimited(`auth-signup-otp-cd:${email}`, 1, 45_000)) {
    return NextResponse.json(
      { success: false, error: "Tunggu 45 detik sebelum meminta pengiriman ulang kode OTP." },
      { status: 429 }
    );
  }

  if (rateLimited(`auth-signup-otp-email:${email}`, 4, 15 * 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan OTP untuk email ini. Coba lagi 15 menit." },
      { status: 429 }
    );
  }

  const existing = await findAuthUserForPasswordReset(email);
  if (existing) {
    return NextResponse.json(
      { success: false, error: "Alamat email ini sudah terdaftar. Silakan Sign In." },
      { status: 409 }
    );
  }

  const { code, otpToken } = createSignupOtpChallenge(email);
  const otpRequired = isSignupOtpRequired();

  let mailStatus: "sent" | "simulated" = "simulated";
  try {
    const mail = await sendSignupOtpEmail({
      customerName: fullName,
      customerEmail: email,
      otpCode: code,
      expiresMinutes: 10,
    });
    mailStatus = mail.status;
  } catch (err) {
    console.error("[SIGNUP OTP EMAIL ERROR]", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { success: false, error: "Gagal mengirim email kode OTP. Silakan coba beberapa saat lagi." },
      { status: 503 }
    );
  }

  if (otpRequired && mailStatus !== "sent") {
    return NextResponse.json(
      { success: false, error: "Gagal mengirim email kode OTP. Silakan coba beberapa saat lagi." },
      { status: 503 }
    );
  }

  const canExposeDevOtp =
    isLocalDevAuthEnabled() &&
    process.env.NODE_ENV !== "production" &&
    (process.env.PRODUCTION_HARDENED || "").trim().toLowerCase() !== "true" &&
    mailStatus === "simulated";

  return NextResponse.json(
    {
      success: true,
      otpToken,
      expiresInSeconds: 600,
      cooldownSeconds: 45,
      emailStatus: mailStatus,
      ...(canExposeDevOtp ? { devOtpCode: code } : {}),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
