import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getDirectGoogleOAuthConfig,
  getSupabaseAuthConfig,
  isValidNextPath,
  OAUTH_NEXT_COOKIE,
  OAUTH_NONCE_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  setSessionCookies,
  upsertSupabaseProfile,
  verifyDirectOAuthStateToken,
} from "@/lib/auth";

type SupaTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  user?: {
    id?: string;
    email?: string;
    user_metadata?: { full_name?: string; name?: string; avatar_url?: string };
  };
};

function clearOAuthTempCookies(res: NextResponse) {
  res.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(OAUTH_NONCE_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(OAUTH_VERIFIER_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(OAUTH_NEXT_COOKIE, "", { path: "/", maxAge: 0 });
}

function safeStateEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

async function completeOAuthSession(
  req: NextRequest,
  data: SupaTokenResponse,
  savedNext: string | undefined,
  redirectStatus: 303 | 307
) {
  const profile = await upsertSupabaseProfile({
    id: data.user!.id!,
    email: data.user!.email!,
    fullName: data.user!.user_metadata?.full_name || data.user!.user_metadata?.name,
    avatarUrl: data.user!.user_metadata?.avatar_url,
  });

  const requestedNext = isValidNextPath(savedNext);
  const destination =
    requestedNext !== "/"
      ? requestedNext
      : profile.role === "admin"
      ? "/admin"
      : "/dashboard";

  const res = NextResponse.redirect(new URL(destination, req.url), { status: redirectStatus });
  setSessionCookies(res, data.access_token!, data.refresh_token);
  clearOAuthTempCookies(res);
  return res;
}

export async function GET(req: NextRequest) {
  const supa = getSupabaseAuthConfig();
  const directGoogle = getDirectGoogleOAuthConfig();

  const code = req.nextUrl.searchParams.get("code")?.trim();
  const stateParam = req.nextUrl.searchParams.get("state")?.trim();
  const errorParam = req.nextUrl.searchParams.get("error")?.trim();
  const errorDesc = req.nextUrl.searchParams.get("error_description");

  const savedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value?.trim();
  const savedNonce = req.cookies.get(OAUTH_NONCE_COOKIE)?.value?.trim();
  const codeVerifier = req.cookies.get(OAUTH_VERIFIER_COOKIE)?.value?.trim();
  const savedNext = req.cookies.get(OAUTH_NEXT_COOKIE)?.value;

  const fail = (message: string) => {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("error", message);
    const res = NextResponse.redirect(loginUrl);
    clearOAuthTempCookies(res);
    return res;
  };

  if (errorParam === "access_denied") {
    return fail("Login Google dibatalkan. Silakan coba kembali.");
  }
  if (errorDesc) return fail(errorDesc);
  if (errorParam) return fail(`Login Google gagal (${errorParam}). Silakan coba lagi.`);
  if (!supa.isAuthConfigured || !code) {
    return fail("Sesi OAuth Google tidak valid atau telah kedaluwarsa. Silakan coba lagi.");
  }

  try {
    let data: SupaTokenResponse = {};

    // Jalur A1: Direct Google OAuth (code -> Google id_token -> Supabase session server-to-server)
    if (stateParam && savedState) {
      if (!directGoogle.isCodeFlowConfigured || !savedNonce || !safeStateEquals(stateParam, savedState)) {
        return fail("Verifikasi keamanan OAuth Google tidak valid. Silakan ulangi login Google.");
      }

      const callbackUrl = `${req.nextUrl.origin}/api/auth/callback`;
      const googleRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: directGoogle.clientId,
          client_secret: directGoogle.clientSecret,
          redirect_uri: callbackUrl,
          grant_type: "authorization_code",
        }).toString(),
      });

      const googleData = (await googleRes.json().catch(() => ({}))) as {
        id_token?: string;
        error?: string;
      };
      if (!googleRes.ok || !googleData.id_token) {
        return fail("Gagal menukar kode otorisasi dari Google. Pastikan Redirect URI sudah sesuai.");
      }

      const supaRes = await fetch(`${supa.url}/auth/v1/token?grant_type=id_token`, {
        method: "POST",
        headers: {
          apikey: supa.publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          provider: "google",
          id_token: googleData.id_token,
          nonce: savedNonce,
        }),
      });
      data = (await supaRes.json().catch(() => ({}))) as SupaTokenResponse;
      if (!supaRes.ok || !data.access_token || !data.user?.id || !data.user?.email) {
        return fail("Gagal memverifikasi akun Google ke server autentikasi. Pastikan Client ID cocok.");
      }
    } else {
      // Jalur B: Fallback Supabase PKCE
      if (!codeVerifier) {
        return fail("Sesi OAuth Google tidak valid atau telah kedaluwarsa. Silakan coba lagi.");
      }

      const tokenRes = await fetch(`${supa.url}/auth/v1/token?grant_type=pkce`, {
        method: "POST",
        headers: {
          apikey: supa.publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          auth_code: code,
          code_verifier: codeVerifier,
        }),
      });
      data = (await tokenRes.json().catch(() => ({}))) as SupaTokenResponse;

      if (!tokenRes.ok || !data.access_token || !data.user?.id || !data.user?.email) {
        return fail("Gagal memverifikasi akun Google. Pastikan Google Provider aktif di Supabase.");
      }
    }

    return completeOAuthSession(req, data, savedNext, 307);
  } catch {
    return fail("Terjadi gangguan jaringan saat menukar token Google OAuth.");
  }
}

export async function POST(req: NextRequest) {
  const supa = getSupabaseAuthConfig();
  const directGoogle = getDirectGoogleOAuthConfig();

  const fail = (message: string) => {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("error", message);
    const res = NextResponse.redirect(loginUrl, { status: 303 });
    clearOAuthTempCookies(res);
    return res;
  };

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Permintaan callback Google OAuth tidak valid. Silakan ulangi login Google.");
  }

  const readField = (key: string): string => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };

  const idToken = readField("id_token");
  const stateParam = readField("state");
  const errorParam = readField("error");
  const errorDesc = readField("error_description");
  const savedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value?.trim();

  if (errorParam === "access_denied") {
    return fail("Login Google dibatalkan. Silakan coba kembali.");
  }
  if (errorDesc) return fail(errorDesc);
  if (errorParam) return fail(`Login Google gagal (${errorParam}). Silakan coba lagi.`);

  if (!supa.isAuthConfigured || !directGoogle.isIdTokenFlowConfigured || !idToken || !stateParam) {
    return fail("Sesi OAuth Google tidak valid atau telah kedaluwarsa. Silakan coba lagi.");
  }

  const verified = verifyDirectOAuthStateToken(stateParam);
  if (!verified.ok) {
    return fail("Verifikasi keamanan OAuth Google tidak valid atau telah kedaluwarsa. Silakan ulangi login Google.");
  }

  if (savedState && !safeStateEquals(stateParam, savedState)) {
    return fail("Verifikasi keamanan OAuth Google tidak valid. Silakan ulangi login Google.");
  }

  try {
    const supaRes = await fetch(`${supa.url}/auth/v1/token?grant_type=id_token`, {
      method: "POST",
      headers: {
        apikey: supa.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        provider: "google",
        id_token: idToken,
        nonce: verified.nonce,
      }),
    });
    const data = (await supaRes.json().catch(() => ({}))) as SupaTokenResponse;
    if (!supaRes.ok || !data.access_token || !data.user?.id || !data.user?.email) {
      return fail("Gagal memverifikasi akun Google ke server autentikasi. Pastikan Client ID cocok.");
    }

    return completeOAuthSession(req, data, verified.next, 303);
  } catch {
    return fail("Terjadi gangguan jaringan saat menukar token Google OAuth.");
  }
}
