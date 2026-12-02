import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { userChangePassword, userUpdateProfile } from "@/lib/admin-service";
import { rateLimited } from "@/lib/keys";

export async function PATCH(req: NextRequest) {
  const guard = await requireUser();
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status });
  }

  if (rateLimited(`user-profile:${guard.session.user.id}`, 15, 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan pembaruan akun. Coba lagi sebentar." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "update_profile" | "change_password";
    fullName?: string;
    currentPassword?: string;
    newPassword?: string;
  };

  if (body.action === "update_profile") {
    const result = await userUpdateProfile(guard.session.user, {
      fullName: body.fullName ?? "",
    });
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      success: true,
      user: result.user,
      message: "Nama lengkap profil berhasil diperbarui.",
    });
  }

  if (body.action === "change_password") {
    const result = await userChangePassword(guard.session.user, {
      currentPassword: body.currentPassword ?? "",
      newPassword: body.newPassword ?? "",
    });
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      success: true,
      message: "Kata sandi berhasil diperbarui.",
    });
  }

  return NextResponse.json(
    { success: false, error: "Aksi pengelolaan akun tidak dikenali." },
    { status: 400 }
  );
}
