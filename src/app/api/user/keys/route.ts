import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { userControlOwnKey } from "@/lib/admin-service";
import { rateLimited } from "@/lib/keys";

export async function PATCH(req: NextRequest) {
  const guard = await requireUser();
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status });
  }

  if (rateLimited(`user-keys:${guard.session.user.id}`, 20, 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan pengelolaan API Key. Coba lagi sebentar." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    hash?: string;
    action?: "rotate" | "revoke";
  };

  if (!body.hash?.trim() || (body.action !== "rotate" && body.action !== "revoke")) {
    return NextResponse.json(
      { success: false, error: "Permintaan tidak valid. Sertakan hash dan aksi rotate atau revoke." },
      { status: 400 }
    );
  }

  const result = await userControlOwnKey(guard.session.user, {
    hash: body.hash.trim(),
    action: body.action,
  });

  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    success: true,
    key: result.key,
    newKey: result.newKey,
    rotatedPlaintextKey: result.rotatedPlaintextKey,
  });
}
