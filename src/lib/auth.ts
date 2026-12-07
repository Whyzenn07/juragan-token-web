import { createHash, createHmac, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { mutate, query, type AdminAuditLog, type LocalUserAccount, type UserProfile, type UserRole } from "./store";
import { verifySupabaseUserToken } from "./supabase-server";
import { getSupabaseConfig } from "./supabase-sync";

export const SESSION_COOKIE = "jt_session";
export const REFRESH_COOKIE = "jt_refresh";
export const OAUTH_VERIFIER_COOKIE = "jt_oauth_verifier";
export const OAUTH_NEXT_COOKIE = "jt_oauth_next";
export const OAUTH_STATE_COOKIE = "jt_oauth_state";
export const OAUTH_NONCE_COOKIE = "jt_oauth_nonce";

export function getDirectGoogleOAuthConfig() {
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  return {
    clientId,
    clientSecret,
    isCodeFlowConfigured: Boolean(clientId && clientSecret),
    isIdTokenFlowConfigured: Boolean(clientId),
    isConfigured: Boolean(clientId),
  };
}

const IS_PROD = process.env.NODE_ENV === "production";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 hari

export type AuthSession = {
  user: UserProfile;
  mode: "supabase" | "local-dev";
};

export type AuthGuardResult =
  | { ok: true; session: AuthSession }
  | { ok: false; status: 401 | 403; error: string };

export function getSupabaseAuthConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || "").trim();
  return {
    url,
    publishableKey,
    secretKey,
    isAuthConfigured: Boolean(url && publishableKey),
    isAdminConfigured: Boolean(url && secretKey),
  };
}

export function isLocalDevAuthEnabled(): boolean {
  return !IS_PROD && !getSupabaseAuthConfig().isAuthConfigured;
}

// Cache sederhana untuk hasil pengecekan Google OAuth Supabase (TTL 60 detik)
let _googleOAuthCache: { enabled: boolean; checkedAt: number } | null = null;

/**
 * Cek apakah provider Google OAuth sudah diaktifkan di Supabase.
 * Hasil di-cache 60 detik agar tidak flood request ke Supabase.
 */
export async function isSupabaseGoogleOAuthEnabled(): Promise<boolean> {
  const supa = getSupabaseAuthConfig();
  if (!supa.isAuthConfigured) return false;
  if (_googleOAuthCache && Date.now() - _googleOAuthCache.checkedAt < 60_000) {
    return _googleOAuthCache.enabled;
  }
  try {
    const res = await fetch(`${supa.url}/auth/v1/settings`, {
      headers: { apikey: supa.publishableKey },
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as {
      external?: { google?: boolean };
    };
    const enabled = Boolean(data?.external?.google);
    _googleOAuthCache = { enabled, checkedAt: Date.now() };
    return enabled;
  } catch {
    return false;
  }
}

/**
 * Cocokkan kredensial login dengan akun yang di-seed (KHUSUS local/non-hardened development).
 * Dinonaktifkan permanen pada NODE_ENV="production" atau PRODUCTION_HARDENED="true".
 */
export function getSeededAccountMatch(
  email: string,
  password: string
): { email: string; fullName: string; role: UserRole } | null {
  if (IS_PROD || (process.env.PRODUCTION_HARDENED || "").trim().toLowerCase() === "true") {
    return null;
  }
  const adminEmail = getAdminEmails()[0] || "admin@juragantoken.id";
  const seeded: { email: string; password: string; fullName: string; role: UserRole }[] = [
    { email: adminEmail, password: "Admin12345!", fullName: "Admin Juragantoken", role: "admin" },
    { email: "budi.dev@gmail.com", password: "UserDemo123!", fullName: "Budi Santoso", role: "user" },
    { email: "sari.analytics@gmail.com", password: "UserDemo123!", fullName: "Sari Wijaya", role: "user" },
  ];
  return seeded.find((s) => s.email === email && s.password === password) ?? null;
}

export function getAdminEmails(): string[] {
  const raw = (process.env.ADMIN_EMAILS || "admin@juragantoken.id").trim();
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAdminEmails().includes(normalized);
}

export function isValidNextPath(next: string | null | undefined): string {
  if (!next) return "/";
  const trimmed = next.trim();
  if (/^\/(?!\/)[a-zA-Z0-9\-_/?=&%#]*$/.test(trimmed)) {
    return trimmed;
  }
  return "/";
}

function getLocalSigningSecret(): string {
  return (process.env.ADMIN_SECRET || "juragan-token-local-dev-session-secret-v3").trim();
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export function signLocalSessionToken(userId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      email: email.toLowerCase(),
      exp: Date.now() + SESSION_MAX_AGE * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = createHmac("sha256", getLocalSigningSecret()).update(payload).digest("base64url");
  return `local.${payload}.${sig}`;
}

function verifyLocalSessionToken(token: string): { sub: string; email: string } | null {
  if (!token.startsWith("local.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = createHmac("sha256", getLocalSigningSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      email?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.email || !parsed.exp || parsed.exp < Date.now()) return null;
    return { sub: parsed.sub, email: parsed.email };
  } catch {
    return null;
  }
}

export function setSessionCookies(res: NextResponse, accessToken: string, refreshToken?: string) {
  res.cookies.set(SESSION_COOKIE, accessToken, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  if (refreshToken) {
    res.cookies.set(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Inisialisasi akun admin lokal khusus mode development saat Supabase belum dihubungkan ke .env.local.
 * Tidak pernah berjalan di production.
 */
export async function ensureLocalDevSeed(): Promise<void> {
  if (!isLocalDevAuthEnabled()) return;
  const existingUsers = await query((db) => Object.keys(db.users ?? {}).length);
  if (existingUsers > 0) return;

  const now = new Date().toISOString();
  const adminEmail = getAdminEmails()[0] || "admin@juragantoken.id";

  await mutate((db) => {
    db.users = db.users ?? {};
    if (Object.keys(db.users).length > 0) return;

    const adminId = "usr-admin-local";
    const user1Id = "usr-demo-gmail-1";
    const user2Id = "usr-demo-gmail-2";

    db.users[adminId] = {
      id: adminId,
      email: adminEmail,
      fullName: "Admin Juragantoken",
      role: "admin",
      provider: "email",
      passwordHash: hashPassword("Admin12345!"),
      createdAt: now,
      updatedAt: now,
    };

    db.users[user1Id] = {
      id: user1Id,
      email: "budi.dev@gmail.com",
      fullName: "Budi Santoso",
      role: "user",
      provider: "google",
      passwordHash: hashPassword("UserDemo123!"),
      createdAt: now,
      updatedAt: now,
    };

    db.users[user2Id] = {
      id: user2Id,
      email: "sari.analytics@gmail.com",
      fullName: "Sari Wijaya",
      role: "user",
      provider: "google",
      passwordHash: hashPassword("UserDemo123!"),
      createdAt: now,
      updatedAt: now,
    };

    // Tambahkan contoh pesanan & API Key bila store masih kosong
    if (Object.keys(db.orders).length === 0) {
      db.orders["INV-JT-DEMO01"] = {
        id: "INV-JT-DEMO01",
        tokenHash: "demo-token-hash-1",
        userId: user1Id,
        customerName: "Budi Santoso",
        customerEmail: "budi.dev@gmail.com",
        customerPhone: "081234567890",
        packageId: "starter-50k",
        packageName: "Paket Developer Pro",
        estPackage: "Saldo Rp 50.000 · Multi-Model",
        baseIdr: 50000,
        feeIdr: 0,
        totalIdr: 50000,
        methodId: "qris",
        methodName: "QRIS Instan",
        status: "paid",
        createdAt: new Date(Date.now() - 86_400_000 * 2).toISOString(),
        paidAt: new Date(Date.now() - 86_400_000 * 2 + 120_000).toISOString(),
        keyHash: "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0",
        emailStatus: "sent",
        gatewayProvider: "manual",
        paymentProofUrl: "/images/sample-bukti-transfer.png",
        paymentProofName: "bukti-qris-budi.png",
        paymentProofUploadedAt: new Date(Date.now() - 86_400_000 * 2 + 60_000).toISOString(),
        paymentProofUploadedBy: "user",
        paymentReference: "RRN 261118094122 · QRIS BCA",
      };

      db.orders["INV-JT-DEMO02"] = {
        id: "INV-JT-DEMO02",
        tokenHash: "demo-token-hash-2",
        userId: user2Id,
        customerName: "Sari Wijaya",
        customerEmail: "sari.analytics@gmail.com",
        customerPhone: "081298765432",
        packageId: "business-100k",
        packageName: "Paket Tim Riset",
        estPackage: "Saldo Rp 100.000 · Multi-Model",
        baseIdr: 100000,
        feeIdr: 0,
        totalIdr: 100000,
        methodId: "va-bca",
        methodName: "BCA Virtual Account",
        status: "pending",
        createdAt: new Date(Date.now() - 3_600_000 * 3).toISOString(),
        emailStatus: "none",
        gatewayProvider: "manual",
      };
    }

    if (Object.keys(db.keys).length === 0) {
      const demoKeyHash = "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0";
      db.keys[demoKeyHash] = {
        hash: demoKeyHash,
        last4: "9X4K",
        orderId: "INV-JT-DEMO01",
        userId: user1Id,
        userEmail: "budi.dev@gmail.com",
        label: "Cursor IDE Utama",
        planName: "Paket Developer Pro",
        estPackage: "Saldo Rp 50.000 · Multi-Model",
        balanceIdr: 42500,
        createdAt: new Date(Date.now() - 86_400_000 * 2).toISOString(),
        updatedAt: now,
        status: "active",
      };
    }
  });
}

/** Sinkronkan atau baca profil user di tabel public.profiles Supabase via secret key */
export async function upsertSupabaseProfile(input: {
  id: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
}): Promise<UserProfile> {
  const { url, secretKey, isAdminConfigured } = getSupabaseAuthConfig();
  const normalizedEmail = input.email.trim().toLowerCase();
  const inferredRole: UserRole = isAdminEmail(normalizedEmail) ? "admin" : "user";
  const now = new Date().toISOString();

  const fallbackProfile: UserProfile = {
    id: input.id,
    email: normalizedEmail,
    fullName: input.fullName?.trim() || normalizedEmail.split("@")[0] || "Pengguna",
    avatarUrl: input.avatarUrl,
    role: inferredRole,
    createdAt: now,
    updatedAt: now,
  };

  if (!isAdminConfigured) return fallbackProfile;

  const headers = {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };

  try {
    // 1. Cek apakah profil sudah ada di database
    const existingRes = await fetch(
      `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(input.id)}&select=*&limit=1`,
      { headers }
    );
    if (existingRes.ok) {
      const rows = await existingRes.json();
      if (Array.isArray(rows) && rows[0]) {
        const row = rows[0];
        const finalRole: UserRole =
          row.role === "admin" || inferredRole === "admin" ? "admin" : "user";
        if (finalRole === "admin" && row.role !== "admin") {
          await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(input.id)}`, {
            method: "PATCH",
            headers,
            body: JSON.stringify({ role: "admin", updated_at: now }),
          }).catch(() => undefined);
        }
        return {
          id: row.id,
          email: row.email,
          fullName: row.full_name || fallbackProfile.fullName,
          avatarUrl: row.avatar_url || input.avatarUrl,
          role: finalRole,
          createdAt: row.created_at || now,
          updatedAt: row.updated_at || now,
        };
      }
    }

    // 2. Insert profil baru jika belum ada
    const insertRes = await fetch(`${url}/rest/v1/profiles?on_conflict=id`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        id: input.id,
        email: normalizedEmail,
        full_name: fallbackProfile.fullName,
        avatar_url: input.avatarUrl || null,
        role: inferredRole,
        updated_at: now,
      }),
    });
    if (insertRes.ok) {
      const inserted = await insertRes.json();
      if (Array.isArray(inserted) && inserted[0]) {
        const r = inserted[0];
        return {
          id: r.id,
          email: r.email,
          fullName: r.full_name || fallbackProfile.fullName,
          avatarUrl: r.avatar_url || undefined,
          role: r.role === "admin" ? "admin" : "user",
          createdAt: r.created_at || now,
          updatedAt: r.updated_at || now,
        };
      }
    }
  } catch (err) {
    console.warn("[AUTH PROFILE SYNC]", err instanceof Error ? err.message : err);
  }

  return fallbackProfile;
}

/**
 * Verifikasi sesi user aktif dari HttpOnly cookie (Server-Side Truth).
 */
export async function getServerSession(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(SESSION_COOKIE)?.value?.trim();
  if (!accessToken) return null;

  // Mode 1: Local Dev Signed Session (hanya non-production & saat Supabase belum dikonfigurasi)
  if (accessToken.startsWith("local.")) {
    if (!isLocalDevAuthEnabled()) return null;
    await ensureLocalDevSeed();
    const verified = verifyLocalSessionToken(accessToken);
    if (!verified) return null;
    const account = await query((db) => db.users?.[verified.sub] ?? null);
    if (!account) return null;
    const role: UserRole = account.role === "admin" || isAdminEmail(account.email) ? "admin" : "user";
    return {
      mode: "local-dev",
      user: {
        id: account.id,
        email: account.email,
        fullName: account.fullName,
        avatarUrl: account.avatarUrl,
        role,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      },
    };
  }

  // Mode 2: Supabase Auth JWT Verification
  const { url, publishableKey, isAuthConfigured } = getSupabaseAuthConfig();
  if (!isAuthConfigured) return null;

  try {
    // 2A. Fast-path local JWKS cryptographic verification via @supabase/server
    const verifiedClaims = await verifySupabaseUserToken(accessToken);
    if (verifiedClaims) {
      const profile = await upsertSupabaseProfile({
        id: verifiedClaims.id,
        email: verifiedClaims.email,
        fullName: verifiedClaims.fullName,
        avatarUrl: verifiedClaims.avatarUrl,
      });

      if (verifiedClaims.appRole === "admin") {
        profile.role = "admin";
      }

      return {
        mode: "supabase",
        user: profile,
      };
    }

    // 2B. Fallback ke endpoint /auth/v1/user jika JWKS belum dikonfigurasi / HS256 token
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });

    if (!res.ok) return null;
    const supaUser = (await res.json()) as {
      id?: string;
      email?: string;
      user_metadata?: { full_name?: string; name?: string; avatar_url?: string };
      app_metadata?: { role?: string };
    };
    if (!supaUser.id || !supaUser.email) return null;

    const profile = await upsertSupabaseProfile({
      id: supaUser.id,
      email: supaUser.email,
      fullName: supaUser.user_metadata?.full_name || supaUser.user_metadata?.name,
      avatarUrl: supaUser.user_metadata?.avatar_url,
    });

    if (supaUser.app_metadata?.role === "admin") {
      profile.role = "admin";
    }

    return {
      mode: "supabase",
      user: profile,
    };
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<AuthGuardResult> {
  const session = await getServerSession();
  if (!session) {
    return { ok: false, status: 401, error: "Sesi tidak ditemukan. Silakan masuk terlebih dahulu." };
  }
  return { ok: true, session };
}

export async function requireAdmin(): Promise<AuthGuardResult> {
  const session = await getServerSession();
  if (!session) {
    return { ok: false, status: 401, error: "Autentikasi diperlukan untuk mengakses panel admin." };
  }
  if (session.user.role !== "admin") {
    return { ok: false, status: 403, error: "Akses ditolak. Halaman ini khusus untuk Administrator." };
  }
  return { ok: true, session };
}

export async function recordAdminAudit(input: {
  admin: UserProfile;
  action: string;
  targetType: "order" | "key" | "user";
  targetId: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const log: AdminAuditLog = {
    id: randomUUID(),
    adminId: input.admin.id,
    adminEmail: input.admin.email,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    details: input.details ?? {},
    createdAt: new Date().toISOString(),
  };

  await mutate((db) => {
    db.auditLogs = db.auditLogs ?? [];
    db.auditLogs.unshift(log);
    if (db.auditLogs.length > 250) {
      db.auditLogs = db.auditLogs.slice(0, 250);
    }
  });

  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (!isConfigured || !isServiceRole) return;

  try {
    await fetch(`${url}/rest/v1/admin_audit_logs`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        admin_id: log.adminId,
        admin_email: log.adminEmail,
        action: log.action,
        target_type: log.targetType,
        target_id: log.targetId,
        details: log.details,
        created_at: log.createdAt,
      }),
    });
  } catch {
    // Abaikan error jaringan audit agar tidak memblokir mutasi utama
  }
}

export async function findLocalUserByEmail(email: string): Promise<LocalUserAccount | null> {
  const target = email.trim().toLowerCase();
  return query((db) => {
    const all = Object.values(db.users ?? {});
    return all.find((u) => u.email.toLowerCase() === target) ?? null;
  });
}

// ---------------------------------------------------------------------------
// Forgot & Reset Password (Stateless Single-Use HMAC-SHA256 Token)
// ---------------------------------------------------------------------------

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 menit

function getPasswordResetSecret(): string {
  const adminSec = (process.env.ADMIN_SECRET || "").trim();
  const supaSec = (process.env.SUPABASE_SECRET_KEY || "").trim();
  const combined = `${adminSec}:${supaSec}`;
  if (combined !== ":") return combined;
  return `${getLocalSigningSecret()}:pwd-reset-v1`;
}

function hashVersionStamp(rawStamp: string): string {
  return createHash("sha256").update(rawStamp).digest("base64url").slice(0, 22);
}

export type ResetUserLookup = {
  id: string;
  email: string;
  fullName: string;
  versionHash: string;
  userMetadata?: Record<string, unknown>;
};

export function signPasswordResetToken(input: {
  userId: string;
  email: string;
  versionHash: string;
  ttlMs?: number;
}): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: input.userId,
      email: input.email.trim().toLowerCase(),
      ver: input.versionHash,
      exp: Date.now() + (input.ttlMs ?? RESET_TOKEN_TTL_MS),
    }),
    "utf8"
  ).toString("base64url");

  const sig = createHmac("sha256", getPasswordResetSecret())
    .update(payload)
    .digest("base64url");

  return `prst1.${payload}.${sig}`;
}

export function verifyPasswordResetTokenFormat(token: string): {
  sub: string;
  email: string;
  ver: string;
  exp: number;
} | null {
  const clean = (token || "").trim();
  if (!clean.startsWith("prst1.")) return null;
  const parts = clean.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = createHmac("sha256", getPasswordResetSecret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      email?: string;
      ver?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.email || !parsed.ver || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return {
      sub: parsed.sub,
      email: parsed.email.toLowerCase(),
      ver: parsed.ver,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

type SupaAdminUserPayload = {
  id?: string;
  email?: string;
  updated_at?: string;
  created_at?: string;
  user_metadata?: Record<string, unknown>;
};

function mapSupaAdminUserToResetLookup(u: SupaAdminUserPayload): ResetUserLookup | null {
  if (!u.id || !u.email) return null;
  const meta = u.user_metadata ?? {};
  const nonce = typeof meta.pwd_reset_nonce === "string" ? meta.pwd_reset_nonce : "";
  const rawStamp = `${u.updated_at || u.created_at || ""}:${nonce}`;
  return {
    id: u.id,
    email: u.email.toLowerCase(),
    fullName:
      (typeof meta.full_name === "string" && meta.full_name) ||
      (typeof meta.name === "string" && meta.name) ||
      u.email.split("@")[0] ||
      "Pengguna",
    versionHash: hashVersionStamp(rawStamp),
    userMetadata: meta,
  };
}

export async function findAuthUserForPasswordReset(email: string): Promise<ResetUserLookup | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;

  const supa = getSupabaseAuthConfig();
  if (supa.isAdminConfigured) {
    try {
      let page = 1;
      while (page <= 10) {
        const res = await fetch(`${supa.url}/auth/v1/admin/users?page=${page}&per_page=200`, {
          headers: {
            apikey: supa.secretKey,
            Authorization: `Bearer ${supa.secretKey}`,
          },
          cache: "no-store",
        });
        if (!res.ok) break;
        const data = (await res.json().catch(() => ({}))) as {
          users?: SupaAdminUserPayload[];
        };
        const users = Array.isArray(data?.users) ? data.users : [];
        const match = users.find((u) => (u.email || "").toLowerCase() === target);
        if (match) {
          return mapSupaAdminUserToResetLookup(match);
        }
        if (users.length < 200) break;
        page += 1;
      }
      return null;
    } catch {
      return null;
    }
  }

  if (!isLocalDevAuthEnabled()) return null;
  await ensureLocalDevSeed();
  const localUser = await findLocalUserByEmail(target);
  if (!localUser) return null;
  return {
    id: localUser.id,
    email: localUser.email.toLowerCase(),
    fullName: localUser.fullName,
    versionHash: hashVersionStamp(`${localUser.updatedAt}:${localUser.passwordHash.slice(0, 24)}`),
  };
}

export async function findAuthUserByIdForPasswordReset(
  userId: string
): Promise<ResetUserLookup | null> {
  const cleanId = (userId || "").trim();
  if (!cleanId) return null;

  const supa = getSupabaseAuthConfig();
  if (supa.isAdminConfigured) {
    try {
      const res = await fetch(`${supa.url}/auth/v1/admin/users/${encodeURIComponent(cleanId)}`, {
        headers: {
          apikey: supa.secretKey,
          Authorization: `Bearer ${supa.secretKey}`,
        },
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => ({}))) as
        | SupaAdminUserPayload
        | { user?: SupaAdminUserPayload };
      const u = "user" in data && data.user ? data.user : (data as SupaAdminUserPayload);
      return mapSupaAdminUserToResetLookup(u);
    } catch {
      return null;
    }
  }

  if (!isLocalDevAuthEnabled()) return null;
  await ensureLocalDevSeed();
  const localUser = await query((db) => db.users?.[cleanId] ?? null);
  if (!localUser) return null;
  return {
    id: localUser.id,
    email: localUser.email.toLowerCase(),
    fullName: localUser.fullName,
    versionHash: hashVersionStamp(`${localUser.updatedAt}:${localUser.passwordHash.slice(0, 24)}`),
  };
}

export async function applyPasswordReset(
  lookup: ResetUserLookup,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supa = getSupabaseAuthConfig();
  if (supa.isAdminConfigured) {
    try {
      const res = await fetch(
        `${supa.url}/auth/v1/admin/users/${encodeURIComponent(lookup.id)}`,
        {
          method: "PUT",
          headers: {
            apikey: supa.secretKey,
            Authorization: `Bearer ${supa.secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            password: newPassword,
            email_confirm: true,
            user_metadata: {
              ...(lookup.userMetadata ?? {}),
              pwd_reset_nonce: randomBytes(8).toString("hex"),
            },
          }),
        }
      );
      if (!res.ok) {
        return { ok: false, error: "Gagal memperbarui kata sandi pada akun Anda." };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Gagal terhubung ke layanan autentikasi." };
    }
  }

  if (!isLocalDevAuthEnabled()) {
    return { ok: false, error: "Layanan reset kata sandi belum dikonfigurasi." };
  }

  const now = new Date().toISOString();
  let updated = false;
  await mutate((db) => {
    if (db.users?.[lookup.id]) {
      db.users[lookup.id].passwordHash = hashPassword(newPassword);
      db.users[lookup.id].updatedAt = now;
      updated = true;
    }
  });

  return updated
    ? { ok: true }
    : { ok: false, error: "Akun tidak ditemukan untuk diperbarui." };
}

export const SIGNUP_OTP_TTL_MS = 10 * 60_000;

export function isSignupOtpRequired(): boolean {
  const override = (process.env.REQUIRE_SIGNUP_OTP || "").trim().toLowerCase();
  if (override === "false") return false;
  if (override === "true") return true;

  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || "").trim();
  const hasSmtp = Boolean(
    gmailUser && gmailPass && !gmailPass.includes("xxxx") && gmailUser.includes("@")
  );
  const hardened = (process.env.PRODUCTION_HARDENED || "").trim().toLowerCase() === "true";

  return hasSmtp || hardened;
}

export function createSignupOtpChallenge(
  email: string,
  ttlMs: number = SIGNUP_OTP_TTL_MS
): { code: string; otpToken: string; expiresAt: number } {
  const normalizedEmail = email.trim().toLowerCase();
  const code = String(randomInt(100_000, 1_000_000));
  const salt = randomBytes(12).toString("base64url");
  const expiresAt = Date.now() + ttlMs;
  const secret = getPasswordResetSecret();

  const codeHash = createHmac("sha256", secret)
    .update(`sotp:${normalizedEmail}:${salt}:${code}`)
    .digest("base64url");

  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      email: normalizedEmail,
      salt,
      codeHash,
      exp: expiresAt,
    }),
    "utf8"
  ).toString("base64url");

  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return {
    code,
    otpToken: `sotp1.${payload}.${sig}`,
    expiresAt,
  };
}

export function verifySignupOtpChallenge(input: {
  email: string;
  code: string;
  otpToken: string;
}): { ok: true } | { ok: false; error: string } {
  const cleanToken = (input.otpToken || "").trim();
  const cleanCode = (input.code || "").trim();
  const normalizedEmail = (input.email || "").trim().toLowerCase();

  if (!cleanToken.startsWith("sotp1.")) {
    return {
      ok: false,
      error: "Sesi OTP tidak valid. Silakan kirim ulang kode OTP ke email Anda.",
    };
  }
  const parts = cleanToken.split(".");
  if (parts.length !== 3) {
    return {
      ok: false,
      error: "Sesi OTP tidak valid. Silakan kirim ulang kode OTP ke email Anda.",
    };
  }
  const [, payload, sig] = parts;
  if (!payload || !sig) {
    return {
      ok: false,
      error: "Sesi OTP tidak valid. Silakan kirim ulang kode OTP ke email Anda.",
    };
  }

  const secret = getPasswordResetSecret();
  const expectedSig = createHmac("sha256", secret).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return {
      ok: false,
      error: "Token verifikasi OTP tidak sah. Silakan kirim ulang kode OTP baru.",
    };
  }

  let parsed: {
    v?: number;
    email?: string;
    salt?: string;
    codeHash?: string;
    exp?: number;
  };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return {
      ok: false,
      error: "Token verifikasi OTP rusak. Silakan kirim ulang kode OTP baru.",
    };
  }

  if (!parsed.exp || parsed.exp < Date.now()) {
    return {
      ok: false,
      error: "Kode OTP telah kedaluwarsa. Silakan kirim ulang kode OTP baru.",
    };
  }
  if (!parsed.email || parsed.email !== normalizedEmail) {
    return {
      ok: false,
      error: "Kode OTP tidak cocok dengan alamat email ini.",
    };
  }
  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      error: "Kode OTP 6 digit tidak valid. Periksa kembali kotak masuk email Anda.",
    };
  }

  const computedHash = createHmac("sha256", secret)
    .update(`sotp:${normalizedEmail}:${parsed.salt || ""}:${cleanCode}`)
    .digest("base64url");
  const actualBuf = Buffer.from(computedHash);
  const expectedHashBuf = Buffer.from(parsed.codeHash || "");
  if (actualBuf.length !== expectedHashBuf.length || !timingSafeEqual(actualBuf, expectedHashBuf)) {
    return {
      ok: false,
      error: "Kode OTP 6 digit tidak valid. Periksa kembali kotak masuk email Anda.",
    };
  }

  return { ok: true };
}

/**
 * Buat token state HMAC-SHA256 bertanda tangan untuk Direct Google OAuth (`response_type=id_token`).
 * Menghindari kebocoran nonce atau redirect path di parameter URL tanpa bergantung pada client_secret.
 */
export function createDirectOAuthStateToken(rawNonce: string, nextPath: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      nonce: rawNonce,
      next: isValidNextPath(nextPath),
      exp: Date.now() + 10 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");

  const sig = createHmac("sha256", getPasswordResetSecret()).update(payload).digest("base64url");
  return `gstate1.${payload}.${sig}`;
}

/**
 * Verifikasi integritas dan masa berlaku token state Direct Google OAuth (`gstate1.<payload>.<sig>`).
 */
export function verifyDirectOAuthStateToken(
  token: string
): { ok: true; nonce: string; next: string } | { ok: false } {
  const clean = (token || "").trim();
  if (!clean.startsWith("gstate1.")) return { ok: false };
  const parts = clean.split(".");
  if (parts.length !== 3) return { ok: false };
  const [, payload, sig] = parts;
  if (!payload || !sig) return { ok: false };

  const expectedSig = createHmac("sha256", getPasswordResetSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      v?: number;
      nonce?: unknown;
      next?: unknown;
      exp?: unknown;
    };
    if (
      parsed.v !== 1 ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now() ||
      typeof parsed.nonce !== "string" ||
      parsed.nonce.length < 16
    ) {
      return { ok: false };
    }
    return {
      ok: true,
      nonce: parsed.nonce,
      next: isValidNextPath(typeof parsed.next === "string" ? parsed.next : "/"),
    };
  } catch {
    return { ok: false };
  }
}
