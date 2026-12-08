import { NextRequest, NextResponse } from "next/server";
import {
  authenticateGatewayKey,
  checkGatewayRateLimit,
  estimateAnthropicRequestTokens,
  getAnthropicBackupConfig,
  getUpstreamEngineStatus,
  resolveUpstreamModelAlias,
} from "@/lib/gateway";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

function anthropicError(status: number, type: string, message: string) {
  return NextResponse.json(
    {
      type: "error",
      error: {
        type,
        message,
      },
    },
    { status, headers: CORS_HEADERS }
  );
}

/**
 * Endpoint Anthropic Token Counting (`POST /api/v1/messages/count_tokens`)
 * untuk menghitung perkiraan token konteks sebelum mengirim prompt di Claude Code CLI.
 * Gratis (tidak memotong saldo IDR).
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("x-api-key") || req.headers.get("authorization");
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const auth = await authenticateGatewayKey(authHeader, clientIp);
  if (!auth.ok || !auth.keyRecord || !auth.keyHash) {
    const status = auth.status || 401;
    const errType =
      status === 402
        ? "insufficient_quota"
        : status === 403
        ? "permission_error"
        : "authentication_error";
    return anthropicError(status, errType, auth.error || "API Key tidak valid.");
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return anthropicError(400, "invalid_request_error", "Payload JSON harus berupa objek.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return anthropicError(400, "invalid_request_error", "Format JSON tidak valid dalam body request.");
  }

  if (!Array.isArray(body.messages)) {
    return anthropicError(
      400,
      "invalid_request_error",
      "Parameter 'messages' wajib berupa array."
    );
  }

  const requestedModel =
    typeof body.model === "string" && body.model.trim()
      ? body.model.trim().slice(0, 100)
      : "claude-sonnet-5-5";

  const rateCheck = checkGatewayRateLimit(auth.keyHash, requestedModel);
  if (rateCheck.limited) {
    return anthropicError(
      429,
      "rate_limit_error",
      `Batas laju permintaan (Rate Limit ${rateCheck.rpmLimit} req/menit) terlampaui untuk kunci API ini.`
    );
  }

  const localTokens = estimateAnthropicRequestTokens(body);
  const anthropicVersion = req.headers.get("anthropic-version") || "2023-06-01";
  const anthropicBeta = req.headers.get("anthropic-beta")?.trim();
  const search = req.nextUrl.search || "";

  const engineStatus = getUpstreamEngineStatus();
  const engineKey =
    process.env.UPSTREAM_ENGINE_KEY?.trim() ||
    process.env.TOKOTOKENAI_API_KEY?.trim() ||
    "";

  if (engineKey) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 6_000);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${engineKey}`,
        "x-api-key": engineKey,
        "anthropic-version": anthropicVersion,
      };
      if (anthropicBeta) headers["anthropic-beta"] = anthropicBeta;

      const res = await fetch(`${engineStatus.engineUrl}/messages/count_tokens${search}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...body,
          model: resolveUpstreamModelAlias(requestedModel),
        }),
        signal: ac.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const upstreamJson = await res.json().catch(() => null);
        if (upstreamJson && typeof upstreamJson === "object") {
          return NextResponse.json(upstreamJson, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "x-juragan-token-count-source": "upstream",
            },
          });
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  const backup = getAnthropicBackupConfig();
  if (backup) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 6_000);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "x-api-key": backup.apiKey,
        "anthropic-version": anthropicVersion,
      };
      if (anthropicBeta) headers["anthropic-beta"] = anthropicBeta;

      const res = await fetch(`${backup.baseUrl}/messages/count_tokens${search}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...body,
          model: backup.overrideModel || requestedModel,
        }),
        signal: ac.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const backupJson = await res.json().catch(() => null);
        if (backupJson && typeof backupJson === "object") {
          return NextResponse.json(backupJson, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "x-juragan-token-count-source": "anthropic-backup",
            },
          });
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return NextResponse.json(
    { input_tokens: localTokens },
    {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "x-juragan-token-count-source": "local-estimate",
      },
    }
  );
}
