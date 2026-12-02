import { fromSupabaseUrl } from "@supabase/server";
import {
  createAdminClient,
  createContextClient,
  resolveEnv,
  verifyCredentials,
} from "@supabase/server/core";

export type VerifiedSupabaseUserClaims = {
  id: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
  appRole?: string;
};

/**
 * Resolves @supabase/server environment configuration (SUPABASE_URL, keys, JWKS).
 * Returns null if SUPABASE_URL is not configured (e.g. local-dev mode).
 */
export function getSupabaseServerEnv() {
  const { data, error } = resolveEnv();
  if (error || !data) return null;
  return data;
}

/**
 * Creates a Supabase Admin client (bypasses RLS) via @supabase/server/core.
 * Returns null if SUPABASE_URL or SUPABASE_SECRET_KEY is not configured.
 */
export function getSupabaseAdminClient() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

/**
 * Creates a Supabase RLS-scoped client via @supabase/server/core.
 * Returns null if SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is not configured.
 */
export function getSupabaseContextClient(token?: string) {
  try {
    return createContextClient(token ? { auth: { token } } : undefined);
  } catch {
    return null;
  }
}

/**
 * Verifies a user JWT locally against configured SUPABASE_JWKS_URL / SUPABASE_JWKS
 * and pins issuer to the current Supabase project. Returns null when JWKS is unavailable
 * or token fails verification so caller can decide fallback behavior.
 */
export async function verifySupabaseUserToken(
  accessToken: string
): Promise<VerifiedSupabaseUserClaims | null> {
  const env = getSupabaseServerEnv();
  if (!env || !env.jwks) return null;

  try {
    const { data, error } = await verifyCredentials(
      { token: accessToken, apikey: null },
      {
        auth: "user",
        issuer: fromSupabaseUrl(env.url),
      }
    );

    if (error || !data?.userClaims?.id || !data.userClaims.email) {
      return null;
    }

    const userMetadata = data.userClaims.userMetadata ?? {};
    const appMetadata = data.userClaims.appMetadata ?? {};

    return {
      id: data.userClaims.id,
      email: data.userClaims.email,
      fullName:
        typeof userMetadata.full_name === "string"
          ? userMetadata.full_name
          : typeof userMetadata.name === "string"
          ? userMetadata.name
          : undefined,
      avatarUrl:
        typeof userMetadata.avatar_url === "string" ? userMetadata.avatar_url : undefined,
      appRole: typeof appMetadata.role === "string" ? appMetadata.role : undefined,
    };
  } catch {
    return null;
  }
}
