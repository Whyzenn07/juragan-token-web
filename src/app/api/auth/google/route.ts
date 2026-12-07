import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  createDirectOAuthStateToken,
  getDirectGoogleOAuthConfig,
  getSupabaseAuthConfig,
  isSupabaseGoogleOAuthEnabled,
  isValidNextPath,
  OAUTH_NEXT_COOKIE,
  OAUTH_NONCE_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  const supa = getSupabaseAuthConfig();
  const nextPath = isValidNextPath(req.nextUrl.searchParams.get("next"));
  const referer = req.headers.get("referer") || "";
  const targetPage = referer.includes("/signup") ? "/signup" : "/login";
  const directGoogle = getDirectGoogleOAuthConfig();
  const googleEnabled = directGoogle.isConfigured || (await isSupabaseGoogleOAuthEnabled());

  if (!supa.isAuthConfigured || !googleEnabled) {
    const redirectUrl = new URL(targetPage, req.url);
    redirectUrl.searchParams.set(
      "error",
      "Login cepat Google OAuth belum diaktifkan di server. Silakan masuk atau daftar langsung menggunakan form Alamat Gmail & Kata Sandi di bawah."
    );
    if (nextPath && nextPath !== "/") redirectUrl.searchParams.set("next", nextPath);
    return NextResponse.redirect(redirectUrl);
  }

  const callbackUrl = `${req.nextUrl.origin}/api/auth/callback`;
  const isProd = process.env.NODE_ENV === "production";
  const isLocalhost =
    req.nextUrl.hostname === "localhost" || req.nextUrl.hostname === "127.0.0.1";

  // Jalur A1: Direct Google OAuth Authorization Code (butuh GOOGLE_OAUTH_CLIENT_ID & SECRET)
  if (directGoogle.isCodeFlowConfigured) {
    const state = randomBytes(24).toString("base64url");
    const rawNonce = randomBytes(24).toString("base64url");
    const hashedNonce = createHash("sha256").update(rawNonce).digest("hex");

    const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorizeUrl.searchParams.set("client_id", directGoogle.clientId);
    authorizeUrl.searchParams.set("redirect_uri", callbackUrl);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("scope", "openid email profile");
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("nonce", hashedNonce);
    authorizeUrl.searchParams.set("prompt", "select_account");

    const res = NextResponse.redirect(authorizeUrl);
    res.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    res.cookies.set(OAUTH_NONCE_COOKIE, rawNonce, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    res.cookies.set(OAUTH_NEXT_COOKIE, nextPath, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return res;
  }

  // Jalur A2: Direct Google OAuth OIDC id_token + form_post (cukup GOOGLE_OAUTH_CLIENT_ID)
  if (directGoogle.isIdTokenFlowConfigured) {
    const rawNonce = randomBytes(24).toString("base64url");
    const hashedNonce = createHash("sha256").update(rawNonce).digest("hex");
    const signedState = createDirectOAuthStateToken(rawNonce, nextPath);

    const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorizeUrl.searchParams.set("client_id", directGoogle.clientId);
    authorizeUrl.searchParams.set("redirect_uri", callbackUrl);
    authorizeUrl.searchParams.set("response_type", "id_token");
    authorizeUrl.searchParams.set("response_mode", "form_post");
    authorizeUrl.searchParams.set("scope", "openid email profile");
    authorizeUrl.searchParams.set("state", signedState);
    authorizeUrl.searchParams.set("nonce", hashedNonce);
    authorizeUrl.searchParams.set("prompt", "select_account");

    const res = NextResponse.redirect(authorizeUrl);
    res.cookies.set(OAUTH_STATE_COOKIE, signedState, {
      httpOnly: true,
      secure: isProd || isLocalhost,
      sameSite: isProd || isLocalhost ? "none" : "lax",
      path: "/",
      maxAge: 600,
    });
    return res;
  }

  // Jalur B: Fallback Supabase PKCE S256 (hanya bila GOOGLE_OAUTH_CLIENT_ID tidak tersedia)
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");

  const authorizeUrl = new URL(`${supa.url}/auth/v1/authorize`);
  authorizeUrl.searchParams.set("provider", "google");
  authorizeUrl.searchParams.set("redirect_to", callbackUrl);
  authorizeUrl.searchParams.set("code_challenge", codeChallenge);
  authorizeUrl.searchParams.set("code_challenge_method", "s256");

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set(OAUTH_VERIFIER_COOKIE, codeVerifier, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  res.cookies.set(OAUTH_NEXT_COOKIE, nextPath, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  return res;
}
