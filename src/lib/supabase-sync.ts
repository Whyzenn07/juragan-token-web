import type { Order, KeyRecord, UsageLog } from "./store";
import { query, mutate } from "./store";

export function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  const isServiceRole = Boolean(process.env.SUPABASE_SECRET_KEY?.trim());
  return { url, key, isConfigured: Boolean(url && key), isServiceRole };
}

function getHeaders(key: string, prefer?: string) {
  const h: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (prefer) h["Prefer"] = prefer;
  return h;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function asValidUuid(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

export type SupabaseHealth = {
  connected: boolean;
  url: string;
  isServiceRole: boolean;
  latencyMs: number;
  tables: {
    orders: boolean;
    keys: boolean;
    usageLogs: boolean;
    profiles: boolean;
    adminAuditLogs: boolean;
  };
  rpcs: {
    deductTokenBalance: boolean;
    confirmOrderAtomic: boolean;
    adjustKeyBalanceAtomic: boolean;
    consumeOrderRevealAtomic: boolean;
  };
  columns: {
    ordersEnterprise: boolean;
    ordersPaymentProof: boolean;
    keysEnterprise: boolean;
  };
  schemaComplete: boolean;
  error?: string;
};

/**
 * Periksa status kesehatan koneksi, kelengkapan tabel, kolom B2B, dan RPC atomik di Supabase
 */
export async function checkSupabaseHealth(): Promise<SupabaseHealth> {
  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  const emptyTables = {
    orders: false,
    keys: false,
    usageLogs: false,
    profiles: false,
    adminAuditLogs: false,
  };
  const emptyRpcs = {
    deductTokenBalance: false,
    confirmOrderAtomic: false,
    adjustKeyBalanceAtomic: false,
    consumeOrderRevealAtomic: false,
  };
  const emptyCols = {
    ordersEnterprise: false,
    ordersPaymentProof: false,
    keysEnterprise: false,
  };

  if (!isConfigured) {
    return {
      connected: false,
      url: url || "(belum diisi)",
      isServiceRole: false,
      latencyMs: 0,
      tables: emptyTables,
      rpcs: emptyRpcs,
      columns: emptyCols,
      schemaComplete: false,
      error: "Supabase URL atau API Key belum dikonfigurasi di .env.local",
    };
  }

  const start = Date.now();
  const tables = { ...emptyTables };
  const rpcs = { ...emptyRpcs };
  const columns = { ...emptyCols };

  try {
    const [ordersRes, keysRes, logsRes, profilesRes, auditRes, specRes] = await Promise.all([
      fetch(`${url}/rest/v1/orders?select=id&limit=1`, { headers: getHeaders(key), cache: "no-store" }).catch(() => null),
      fetch(`${url}/rest/v1/keys?select=hash&limit=1`, { headers: getHeaders(key), cache: "no-store" }).catch(() => null),
      fetch(`${url}/rest/v1/usage_logs?select=id&limit=1`, { headers: getHeaders(key), cache: "no-store" }).catch(() => null),
      fetch(`${url}/rest/v1/profiles?select=id&limit=1`, { headers: getHeaders(key), cache: "no-store" }).catch(() => null),
      fetch(`${url}/rest/v1/admin_audit_logs?select=id&limit=1`, { headers: getHeaders(key), cache: "no-store" }).catch(() => null),
      fetch(`${url}/rest/v1/`, { headers: getHeaders(key), cache: "no-store" }).catch(() => null),
    ]);

    tables.orders = Boolean(ordersRes && ordersRes.ok);
    tables.keys = Boolean(keysRes && keysRes.ok);
    tables.usageLogs = Boolean(logsRes && logsRes.ok);
    tables.profiles = Boolean(profilesRes && profilesRes.ok);
    tables.adminAuditLogs = Boolean(auditRes && auditRes.ok);

    if (specRes && specRes.ok) {
      const spec = (await specRes.json().catch(() => ({}))) as {
        definitions?: {
          orders?: { properties?: Record<string, unknown> };
          keys?: { properties?: Record<string, unknown> };
        };
        paths?: Record<string, unknown>;
      };
      const orderProps = spec.definitions?.orders?.properties ?? {};
      const keyProps = spec.definitions?.keys?.properties ?? {};
      const paths = spec.paths ?? {};

      columns.ordersEnterprise = Boolean(orderProps["account_tier"] && orderProps["requires_tax_invoice"]);
      columns.ordersPaymentProof = Boolean(orderProps["payment_proof_url"] && orderProps["payment_reference"]);
      columns.keysEnterprise = Boolean(keyProps["allowed_ips"] && keyProps["account_tier"]);

      rpcs.deductTokenBalance = Boolean(paths["/rpc/deduct_token_balance"]);
      rpcs.confirmOrderAtomic = Boolean(paths["/rpc/confirm_order_atomic"]);
      rpcs.adjustKeyBalanceAtomic = Boolean(paths["/rpc/adjust_key_balance_atomic"]);
      rpcs.consumeOrderRevealAtomic = Boolean(paths["/rpc/consume_order_reveal_atomic"]);
    }

    const connected = tables.orders || tables.keys;
    const schemaComplete =
      Object.values(tables).every(Boolean) &&
      Object.values(rpcs).every(Boolean) &&
      Object.values(columns).every(Boolean);

    return {
      connected,
      url,
      isServiceRole,
      latencyMs: Date.now() - start,
      tables,
      rpcs,
      columns,
      schemaComplete,
    };
  } catch (err: any) {
    return {
      connected: false,
      url,
      isServiceRole,
      latencyMs: Date.now() - start,
      tables,
      rpcs,
      columns,
      schemaComplete: false,
      error: err?.message || "Gagal menghubungi Supabase REST API",
    };
  }
}

/**
 * Sinkronisasi data pesanan secara real-time ke Supabase PostgreSQL
 */
export async function syncOrderToSupabase(order: Order): Promise<boolean> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return false;

  const base = {
    id: order.id,
    token_hash: order.tokenHash,
    customer_name: order.customerName,
    customer_email: order.customerEmail,
    customer_phone: order.customerPhone || null,
    package_id: order.packageId,
    package_name: order.packageName,
    est_package: order.estPackage || null,
    base_idr: order.baseIdr,
    fee_idr: order.feeIdr,
    total_idr: order.totalIdr,
    method_id: order.methodId,
    method_name: order.methodName,
    status: order.status,
    created_at: order.createdAt,
    paid_at: order.paidAt || null,
    key_hash: order.keyHash || null,
    pending_reveal: order.pendingReveal || null,
    email_status: order.emailStatus,
    email_message: order.emailMessage || null,
  };
  const withTopUp = { ...base, is_top_up: Boolean(order.isTopUp), target_key_hash: order.targetKeyHash || null };
  const withGateway = {
    ...withTopUp,
    gateway_provider: order.gatewayProvider || null,
    gateway_reference: order.gatewayReference || null,
    payment_url: order.paymentUrl || null,
    qr_url: order.qrUrl || null,
    pay_code: order.payCode || null,
  };
  const safeUserId = asValidUuid(order.userId);
  const safeReviewedBy = asValidUuid(order.reviewedBy);
  const withAdminMeta = {
    ...withGateway,
    user_id: safeUserId,
    admin_notes: order.adminNotes || null,
    reviewed_by: safeReviewedBy,
    reviewed_at: order.reviewedAt || null,
    account_tier: order.accountTier || "standard",
    company_name: order.companyName || null,
    department: order.department || null,
    requires_tax_invoice: Boolean(order.requiresTaxInvoice),
    npwp: order.npwp || null,
  };
  const withProof = {
    ...withAdminMeta,
    payment_proof_url: order.paymentProofUrl || null,
    payment_proof_name: order.paymentProofName || null,
    payment_proof_uploaded_at: order.paymentProofUploadedAt || null,
    payment_proof_uploaded_by: order.paymentProofUploadedBy || null,
    payment_reference: order.paymentReference || null,
  };

  const post = (body: unknown) =>
    fetch(`${url}/rest/v1/orders?on_conflict=id`, {
      method: "POST",
      headers: getHeaders(key, "resolution=merge-duplicates"),
      body: JSON.stringify(body),
    });

  try {
    let res = await post(withProof);
    // Jika 409 (FK violation karena row profiles belum ada), ulangi tanpa user_id & reviewed_by
    if (!res.ok && res.status === 409) {
      res = await post({ ...withProof, user_id: null, reviewed_by: null });
    }
    if (!res.ok && res.status === 400) {
      res = await post(withAdminMeta);
      if (!res.ok && res.status === 409) {
        res = await post({ ...withAdminMeta, user_id: null, reviewed_by: null });
      }
    }
    if (!res.ok && res.status === 400) res = await post(withGateway);
    if (!res.ok && res.status === 400) res = await post(withTopUp);
    // Kolom top-up belum dimigrasi di database: ulangi tanpa kolom tersebut.
    if (!res.ok && res.status === 400) res = await post(base);

    if (res.ok) {
      console.log(`[SUPABASE SYNC OK] Order ${order.id} berhasil disinkronkan ke cloud.`);
      return true;
    } else {
      const err = await res.json().catch(() => ({}));
      console.warn(`[SUPABASE SYNC WARNING] Gagal sinkronisasi order ${order.id}:`, err);
      return false;
    }
  } catch (err) {
    console.warn(`[SUPABASE SYNC NETWORK] Terkendala koneksi ke Supabase:`, err);
    return false;
  }
}

export function rowToOrder(co: any): Order {
  return {
    id: co.id,
    tokenHash: co.token_hash,
    userId: co.user_id || undefined,
    customerName: co.customer_name,
    customerEmail: co.customer_email,
    customerPhone: co.customer_phone || "",
    packageId: co.package_id,
    packageName: co.package_name,
    estPackage: co.est_package || "",
    baseIdr: co.base_idr,
    feeIdr: co.fee_idr || 0,
    totalIdr: co.total_idr,
    methodId: co.method_id,
    methodName: co.method_name,
    status: co.status,
    createdAt: co.created_at,
    paidAt: co.paid_at || undefined,
    keyHash: co.key_hash || undefined,
    pendingReveal: co.pending_reveal || undefined,
    emailStatus: co.email_status || "none",
    emailMessage: co.email_message || undefined,
    targetKeyHash: co.target_key_hash || undefined,
    isTopUp: Boolean(co.is_top_up),
    gatewayProvider: co.gateway_provider || undefined,
    gatewayReference: co.gateway_reference || undefined,
    paymentUrl: co.payment_url || undefined,
    qrUrl: co.qr_url || undefined,
    payCode: co.pay_code || undefined,
    adminNotes: co.admin_notes || undefined,
    reviewedBy: co.reviewed_by || undefined,
    reviewedAt: co.reviewed_at || undefined,
    accountTier: co.account_tier === "enterprise" ? "enterprise" : "standard",
    companyName: co.company_name || undefined,
    department: co.department || undefined,
    requiresTaxInvoice: Boolean(co.requires_tax_invoice),
    npwp: co.npwp || undefined,
    paymentProofUrl: co.payment_proof_url || undefined,
    paymentProofName: co.payment_proof_name || undefined,
    paymentProofUploadedAt: co.payment_proof_uploaded_at || undefined,
    paymentProofUploadedBy:
      co.payment_proof_uploaded_by === "admin" || co.payment_proof_uploaded_by === "user"
        ? co.payment_proof_uploaded_by
        : undefined,
    paymentReference: co.payment_reference || undefined,
  };
}

export function rowToKey(ck: any): KeyRecord {
  return {
    hash: ck.hash,
    last4: ck.last4,
    orderId: ck.order_id,
    userId: ck.user_id || undefined,
    userEmail: ck.user_email || undefined,
    label: ck.label || undefined,
    planName: ck.plan_name,
    estPackage: ck.est_package,
    balanceIdr: ck.balance_idr,
    status: ck.status,
    createdAt: ck.created_at,
    updatedAt: ck.updated_at || undefined,
    accountTier: ck.account_tier === "enterprise" ? "enterprise" : "standard",
    companyName: ck.company_name || undefined,
    department: ck.department || undefined,
    allowedIps: Array.isArray(ck.allowed_ips) ? ck.allowed_ips.map(String) : [],
  };
}

export async function fetchOrderFromSupabase(id: string): Promise<Order | null> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return null;
  try {
    const res = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(id)}&select=*&limit=1`, { headers: getHeaders(key) });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? rowToOrder(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function fetchKeyFromSupabase(hash: string): Promise<KeyRecord | null> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return null;
  try {
    const res = await fetch(`${url}/rest/v1/keys?hash=eq.${encodeURIComponent(hash)}&select=*&limit=1`, { headers: getHeaders(key) });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? rowToKey(rows[0]) : null;
  } catch {
    return null;
  }
}

function mapUsageLogRow(r: Record<string, unknown>, fallbackKeyHash = ""): UsageLog {
  return {
    id: String(r.id ?? ""),
    keyHash: String(r.key_hash ?? fallbackKeyHash),
    keyLast4: String(r.key_last4 ?? ""),
    model: String(r.model ?? "gemini-3.5-flash"),
    provider: String(r.provider ?? "gemini"),
    promptTokens: Number(r.prompt_tokens ?? 0),
    completionTokens: Number(r.completion_tokens ?? 0),
    totalTokens: Number(r.total_tokens ?? 0),
    costIdr: Number(r.cost_idr ?? 0),
    remainingBalanceIdr: Number(r.remaining_balance_idr ?? 0),
    createdAt: String(r.created_at ?? new Date().toISOString()),
  };
}

export async function fetchUsageLogsFromSupabase(keyHash: string, limit = 10): Promise<UsageLog[]> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return [];
  try {
    const res = await fetch(
      `${url}/rest/v1/usage_logs?key_hash=eq.${encodeURIComponent(keyHash)}&select=*&order=created_at.desc&limit=${limit}`,
      { headers: getHeaders(key), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map((r: Record<string, unknown>) => mapUsageLogRow(r, keyHash));
  } catch {
    return [];
  }
}

export async function fetchUsageLogsForKeysFromSupabase(keyHashes: string[], limit = 100): Promise<UsageLog[]> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured || keyHashes.length === 0) return [];
  const safeHashes = Array.from(
    new Set(keyHashes.map((h) => h.trim()).filter((h) => /^[a-f0-9]{16,128}$/i.test(h)))
  );
  if (safeHashes.length === 0) return [];
  try {
    const res = await fetch(
      `${url}/rest/v1/usage_logs?key_hash=in.(${safeHashes.join(",")})&select=*&order=created_at.desc&limit=${limit}`,
      { headers: getHeaders(key), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map((r: Record<string, unknown>) => mapUsageLogRow(r));
  } catch {
    return [];
  }
}

/**
 * Sinkronisasi data kunci API & saldo secara real-time ke Supabase PostgreSQL
 */
export async function syncKeyToSupabase(keyRecord: KeyRecord): Promise<boolean> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return false;

  const safeOrderId =
    keyRecord.orderId && !keyRecord.orderId.startsWith("ADMIN-")
      ? keyRecord.orderId
      : null;

  const base = {
    hash: keyRecord.hash,
    last4: keyRecord.last4,
    order_id: safeOrderId,
    plan_name: keyRecord.planName,
    est_package: keyRecord.estPackage || null,
    balance_idr: keyRecord.balanceIdr,
    status: keyRecord.status,
    created_at: keyRecord.createdAt,
  };
  const safeKeyUserId = asValidUuid(keyRecord.userId);
  const withOwner = {
    ...base,
    user_id: safeKeyUserId,
    user_email: keyRecord.userEmail || null,
    label: keyRecord.label || null,
    updated_at: keyRecord.updatedAt || new Date().toISOString(),
    account_tier: keyRecord.accountTier || "standard",
    company_name: keyRecord.companyName || null,
    department: keyRecord.department || null,
    allowed_ips: keyRecord.allowedIps ?? [],
  };

  const post = (body: unknown) =>
    fetch(`${url}/rest/v1/keys?on_conflict=hash`, {
      method: "POST",
      headers: getHeaders(key, "resolution=merge-duplicates"),
      body: JSON.stringify(body),
    });

  try {
    let res = await post(withOwner);
    // Jika 409 (FK violation pada order_id atau user_id), lepaskan referensi secara bertahap
    if (!res.ok && res.status === 409) {
      res = await post({ ...withOwner, order_id: null });
    }
    if (!res.ok && res.status === 409) {
      res = await post({ ...withOwner, order_id: null, user_id: null });
    }
    if (!res.ok && res.status === 400) res = await post(base);

    if (res.ok) {
      console.log(`[SUPABASE SYNC OK] Key ${keyRecord.last4} berhasil disinkronkan ke cloud.`);
      return true;
    } else {
      const err = await res.json().catch(() => ({}));
      console.warn(`[SUPABASE SYNC WARNING] Gagal sinkronisasi key ${keyRecord.last4}:`, err);
      return false;
    }
  } catch (err) {
    console.warn(`[SUPABASE SYNC NETWORK] Terkendala koneksi ke Supabase:`, err);
    return false;
  }
}

/**
 * Catat pemakaian inferensi AI ke tabel public.usage_logs
 */
export async function syncUsageLogToSupabase(log: {
  keyHash: string;
  keyLast4: string;
  model: string;
  provider: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costIdr: number;
  remainingBalanceIdr: number;
  createdAt: string;
}): Promise<boolean> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return false;

  try {
    const res = await fetch(`${url}/rest/v1/usage_logs`, {
      method: "POST",
      headers: getHeaders(key),
      body: JSON.stringify({
        key_hash: log.keyHash,
        key_last4: log.keyLast4,
        model: log.model,
        provider: log.provider,
        prompt_tokens: log.promptTokens,
        completion_tokens: log.completionTokens,
        total_tokens: log.totalTokens,
        cost_idr: log.costIdr,
        remaining_balance_idr: log.remainingBalanceIdr,
        created_at: log.createdAt,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Sinkronisasi dua arah (Bidirectional Sync) antara Supabase Cloud & Local JSON Store
 */
export async function syncBidirectionalStore(): Promise<{
  syncedKeys: number;
  syncedOrders: number;
  cloudKeysTotal: number;
  cloudOrdersTotal: number;
  localKeysTotal: number;
  localOrdersTotal: number;
}> {
  const { url, key, isConfigured } = getSupabaseConfig();
  if (!isConfigured) {
    throw new Error("Supabase belum terkonfigurasi di environment variable.");
  }

  // 1. Ambil data lokal
  const localDb = await query((db) => ({
    keys: { ...db.keys },
    orders: { ...db.orders },
  }));

  // 2. Ambil data dari Supabase Cloud
  const [keysRes, ordersRes] = await Promise.all([
    fetch(`${url}/rest/v1/keys?select=*`, { headers: getHeaders(key) }),
    fetch(`${url}/rest/v1/orders?select=*`, { headers: getHeaders(key) }),
  ]);

  const cloudKeys: any[] = keysRes.ok ? await keysRes.json() : [];
  const cloudOrders: any[] = ordersRes.ok ? await ordersRes.json() : [];

  let syncedKeys = 0;
  let syncedOrders = 0;

  // 3. Push data lokal yang belum ada di Cloud ke Supabase
  // Order harus dikirim lebih dulu agar foreign key keys.order_id terpenuhi
  for (const localOrder of Object.values(localDb.orders)) {
    const exists = cloudOrders.some((co) => co.id === localOrder.id);
    if (!exists) {
      const ok = await syncOrderToSupabase(localOrder);
      if (ok) syncedOrders++;
    }
  }

  for (const localKey of Object.values(localDb.keys)) {
    const exists = cloudKeys.some((ck) => ck.hash === localKey.hash);
    if (!exists) {
      const ok = await syncKeyToSupabase(localKey);
      if (ok) syncedKeys++;
    }
  }

  // 4. Pull data cloud ke Local Store untuk memperkaya cache
  await mutate((db) => {
    for (const ck of cloudKeys) {
      if (!db.keys[ck.hash]) {
        db.keys[ck.hash] = {
          hash: ck.hash,
          last4: ck.last4,
          orderId: ck.order_id,
          planName: ck.plan_name,
          estPackage: ck.est_package,
          balanceIdr: ck.balance_idr,
          status: ck.status,
          createdAt: ck.created_at,
        };
      }
    }
    for (const co of cloudOrders) {
      if (!db.orders[co.id]) {
        db.orders[co.id] = rowToOrder(co);
      }
    }
  });

  return {
    syncedKeys,
    syncedOrders,
    cloudKeysTotal: cloudKeys.length,
    cloudOrdersTotal: cloudOrders.length,
    localKeysTotal: Object.keys(localDb.keys).length,
    localOrdersTotal: Object.keys(localDb.orders).length,
  };
}

export type AtomicConfirmOrderCode =
  | "claimed"
  | "already_paid"
  | "not_found"
  | "expired"
  | "target_key_not_found"
  | "target_key_inactive"
  | "missing_key_material";

export type AtomicConfirmOrderResult = {
  resultCode: AtomicConfirmOrderCode;
  keyHash: string | null;
  newBalance: number;
  paidAt: string | null;
  isTopUp: boolean;
};

/**
 * Eksekusi konfirmasi & approval order secara atomik di PostgreSQL via RPC `confirm_order_atomic`.
 * Mengembalikan `null` jika Supabase service_role belum aktif atau RPC belum dideploy di database.
 */
export async function confirmOrderAtomicInSupabase(params: {
  orderId: string;
  newKeyHash?: string;
  newKeyLast4?: string;
  newKeyPlaintext?: string;
  ownerUserId?: string;
  reviewedBy?: string;
  adminNotes?: string;
  checkExpiry?: boolean;
  ttlSeconds?: number;
}): Promise<AtomicConfirmOrderResult | null> {
  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (!isConfigured || !isServiceRole) return null;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/confirm_order_atomic`, {
      method: "POST",
      headers: getHeaders(key),
      body: JSON.stringify({
        p_order_id: params.orderId,
        p_new_key_hash: params.newKeyHash ?? null,
        p_new_key_last4: params.newKeyLast4 ?? null,
        p_new_key_plaintext: params.newKeyPlaintext ?? null,
        p_owner_user_id: asValidUuid(params.ownerUserId) ?? null,
        p_reviewed_by: asValidUuid(params.reviewedBy) ?? null,
        p_admin_notes: params.adminNotes ?? null,
        p_check_expiry: params.checkExpiry ?? true,
        p_ttl_seconds: params.ttlSeconds ?? 900,
      }),
    });
    if (!res.ok) return null;
    const raw = await res.json().catch(() => null);
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!row || !row.result_code) return null;
    return {
      resultCode: row.result_code as AtomicConfirmOrderCode,
      keyHash: row.key_hash ?? null,
      newBalance: Number(row.new_balance ?? 0),
      paidAt: row.paid_at ?? null,
      isTopUp: Boolean(row.is_top_up),
    };
  } catch {
    return null;
  }
}

/**
 * Penyesuaian saldo atomik di PostgreSQL via RPC `adjust_key_balance_atomic`.
 * Mengembalikan `null` jika RPC belum tersedia.
 */
export async function adjustKeyBalanceAtomicInSupabase(
  keyHash: string,
  deltaAmount: number
): Promise<{ success: boolean; newBalance: number } | null> {
  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (!isConfigured || !isServiceRole) return null;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/adjust_key_balance_atomic`, {
      method: "POST",
      headers: getHeaders(key),
      body: JSON.stringify({
        target_key_hash: keyHash,
        delta_amount: Math.round(deltaAmount),
      }),
    });
    if (!res.ok) return null;
    const raw = await res.json().catch(() => null);
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!row || typeof row.success === "undefined") return null;
    return {
      success: Boolean(row.success),
      newBalance: Math.max(0, Number(row.new_balance ?? 0)),
    };
  } catch {
    return null;
  }
}

/**
 * Ambil One-Time API Key reveal secara atomik di PostgreSQL via RPC `consume_order_reveal_atomic`.
 * Mengembalikan `null` jika RPC belum tersedia.
 */
export async function consumeOrderRevealAtomicInSupabase(
  orderId: string
): Promise<{ revealed: boolean; apiKey: string | null } | null> {
  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (!isConfigured || !isServiceRole) return null;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/consume_order_reveal_atomic`, {
      method: "POST",
      headers: getHeaders(key),
      body: JSON.stringify({ p_order_id: orderId }),
    });
    if (!res.ok) return null;
    const raw = await res.json().catch(() => null);
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!row || typeof row.revealed === "undefined") return null;
    return {
      revealed: Boolean(row.revealed),
      apiKey: row.api_key ?? null,
    };
  } catch {
    return null;
  }
}
