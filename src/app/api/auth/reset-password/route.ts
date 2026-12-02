import { NextRequest, NextResponse } from "next/server";
import {
  applyPasswordReset,
  findAuthUserByIdForPasswordReset,
  verifyPasswordResetTokenFormat,
} from "@/lib/auth";
import { rateLimited } from "@/lib/keys";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(`auth-reset:${ip}`, 10, 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak percobaan reset kata sandi. Coba lagi sebentar." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    token?: string;
    newPassword?: string;
  };

  const token = (body.token ?? "").trim();
  const newPassword = body.newPassword ?? "";

  if (!token) {
    return NextResponse.json(
      { success: false, error: "Token reset kata sandi tidak ditemukan." },
      { status: 400 }
    );
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return NextResponse.json(
      { success: false, error: "Kata sandi baru minimal 8 dan maksimal 128 karakter." },
      { status: 400 }
    );
  }

  const verified = verifyPasswordResetTokenFormat(token);
  if (!verified) {
    return NextResponse.json(
      {
        success: false,
        error: "Tautan reset kata sandi tidak valid atau telah kedaluwarsa. Ajukan ulang permintaan reset.",
      },
      { status: 400 }
    );
  }

  const account = await findAuthUserByIdForPasswordReset(verified.sub);
  if (
    !account ||
    account.email !== verified.email ||
    account.versionHash !== verified.ver
  ) {
    return NextResponse.json(
      {
        success: false,
        error: "Tautan reset kata sandi sudah pernah digunakan atau tidak lagi berlaku.",
      },
      { status: 400 }
    );
  }

  const result = await applyPasswordReset(account, newPassword);
  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    message: "Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru Anda.",
  });
}
