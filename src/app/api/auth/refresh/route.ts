import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookies,
  getSupabaseAuthConfig,
  REFRESH_COOKIE,
  setSessionCookies,
} from "@/lib/auth";
import { rateLimited } from "@/lib/keys";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(`auth-refresh:${ip}`, 30, 60_000)) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan pembaruan sesi." },
      { status: 429 }
    );
  }

  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value?.trim();
  const supa = getSupabaseAuthConfig();

  if (!refreshToken || !supa.isAuthConfigured) {
    return NextResponse.json(
      { success: false, error: "Sesi tidak dapat diperbarui." },
      { status: 401 }
    );
  }

  try {
    const tokenRes = await fetch(`${supa.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: supa.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });

    const data = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
    };

    if (!tokenRes.ok || !data.access_token) {
      const failRes = NextResponse.json(
        { success: false, error: "Sesi telah berakhir. Silakan masuk kembali." },
        { status: 401 }
      );
      clearSessionCookies(failRes);
      return failRes;
    }

    const okRes = NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } }
    );
    setSessionCookies(okRes, data.access_token, data.refresh_token || refreshToken);
    return okRes;
  } catch {
    return NextResponse.json(
      { success: false, error: "Layanan autentikasi sedang sibuk." },
      { status: 502 }
    );
  }
}
