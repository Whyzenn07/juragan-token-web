import { randomInt } from "crypto";
import {
  generateApiKey,
  generateInvoiceId,
  generateOrderToken,
  maskKey,
  sha256,
} from "./keys";
import { retailPackages } from "@/data/catalog";
import {
  ensureLocalDevSeed,
  getSupabaseAuthConfig,
  hashPassword,
  isAdminEmail,
  recordAdminAudit,
  verifyPassword,
} from "./auth";
import { sendReceiptEmail } from "./receipt-email";
import {
  mutate,
  query,
  type AccountTier,
  type AdminAuditLog,
  type KeyRecord,
  type KeyStatus,
  type Order,
  type OrderStatus,
  type UsageLog,
  type UserProfile,
  type UserRole,
} from "./store";
import {
  adjustKeyBalanceAtomicInSupabase,
  confirmOrderAtomicInSupabase,
  fetchKeyFromSupabase,
  fetchOrderFromSupabase,
  fetchUsageLogsForKeysFromSupabase,
  getSupabaseConfig,
  rowToKey,
  rowToOrder,
  syncKeyToSupabase,
  syncOrderToSupabase,
} from "./supabase-sync";

function getSupaHeaders(key: string) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

async function fetchAllFromSupabase<T>(table: string, queryStr: string, mapper: (row: Record<string, unknown>) => T): Promise<T[] | null> {
  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (!isConfigured || !isServiceRole) return null;
  try {
    const res = await fetch(`${url}/rest/v1/${table}?${queryStr}`, {
      headers: getSupaHeaders(key),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Record<string, unknown>[];
    if (!Array.isArray(rows)) return null;
    return rows.map(mapper);
  } catch {
    return null;
  }
}

export async function listAllOrders(): Promise<Order[]> {
  await ensureLocalDevSeed();
  const remote = await fetchAllFromSupabase<Order>(
    "orders",
    "select=*&order=created_at.desc&limit=200",
    (r) => rowToOrder(r)
  );
  if (remote) return remote;
  const local = await query((db) => Object.values(db.orders));
  return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listAllKeys(): Promise<KeyRecord[]> {
  await ensureLocalDevSeed();
  const remote = await fetchAllFromSupabase<KeyRecord>(
    "keys",
    "select=*&order=created_at.desc&limit=300",
    (r) => rowToKey(r)
  );
  if (remote) return remote;
  const local = await query((db) => Object.values(db.keys));
  return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listAllProfiles(): Promise<UserProfile[]> {
  await ensureLocalDevSeed();
  const remote = await fetchAllFromSupabase<UserProfile>(
    "profiles",
    "select=*&order=created_at.desc&limit=300",
    (r) => ({
      id: String(r.id ?? ""),
      email: String(r.email ?? "").toLowerCase(),
      fullName: String(r.full_name ?? ""),
      avatarUrl: r.avatar_url ? String(r.avatar_url) : undefined,
      role: r.role === "admin" ? "admin" : "user",
      createdAt: String(r.created_at ?? new Date().toISOString()),
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
    })
  );
  if (remote) return remote;

  // Fallback: Supabase Auth Admin Users API (jika tabel public.profiles belum ada/404)
  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (isConfigured && isServiceRole) {
    try {
      const r = await fetch(`${url}/auth/v1/admin/users?per_page=300`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: "no-store",
      });
      if (r.ok) {
        const data = (await r.json()) as { users?: Record<string, unknown>[] };
        if (Array.isArray(data.users) && data.users.length > 0) {
          return data.users.map((u) => {
            const email = String(u["email"] ?? "").toLowerCase();
            const userMeta = (u["user_metadata"] as Record<string, unknown>) ?? {};
            const appMeta = (u["app_metadata"] as Record<string, unknown>) ?? {};
            const fullName = String(userMeta["full_name"] || email.split("@")[0] || "Pengguna");
            const role: UserRole =
              appMeta["role"] === "admin" || isAdminEmail(email) ? "admin" : "user";
            return {
              id: String(u["id"] ?? ""),
              email,
              fullName,
              role,
              createdAt: String(u["created_at"] ?? new Date().toISOString()),
              updatedAt: String(u["updated_at"] ?? new Date().toISOString()),
            };
          });
        }
      }
    } catch {
      // lanjut ke fallback local
    }
  }

  const local = await query((db) =>
    Object.values(db.users ?? {}).map<UserProfile>((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      avatarUrl: u.avatarUrl,
      role: u.role,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }))
  );
  return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listAuditLogs(limit = 50): Promise<AdminAuditLog[]> {
  await ensureLocalDevSeed();
  const remote = await fetchAllFromSupabase<AdminAuditLog>(
    "admin_audit_logs",
    `select=*&order=created_at.desc&limit=${limit}`,
    (r) => ({
      id: String(r.id ?? ""),
      adminId: String(r.admin_id ?? ""),
      adminEmail: String(r.admin_email ?? ""),
      action: String(r.action ?? ""),
      targetType: (r.target_type === "key" || r.target_type === "user" ? r.target_type : "order") as "order" | "key" | "user",
      targetId: String(r.target_id ?? ""),
      details: (typeof r.details === "object" && r.details !== null ? r.details : {}) as Record<string, unknown>,
      createdAt: String(r.created_at ?? new Date().toISOString()),
    })
  );
  if (remote) return remote;
  const local = await query((db) => (db.auditLogs ?? []).slice(0, limit));
  return local;
}

export type EnrichedKey = KeyRecord & {
  maskedKey: string;
  ownerEmail: string;
  ownerName: string;
};

export type EnrichedUser = UserProfile & {
  keysCount: number;
  activeKeysCount: number;
  totalBalanceIdr: number;
  ordersCount: number;
  paidOrdersCount: number;
  keys: EnrichedKey[];
};

export async function getEnrichedKeys(filters?: { status?: string; search?: string }): Promise<EnrichedKey[]> {
  const [keys, orders, profiles] = await Promise.all([
    listAllKeys(),
    listAllOrders(),
    listAllProfiles(),
  ]);

  const orderById = new Map(orders.map((o) => [o.id, o]));
  const profileByEmail = new Map(profiles.map((p) => [p.email.toLowerCase(), p]));
  const profileById = new Map(profiles.map((p) => [p.id, p]));

  let enriched: EnrichedKey[] = keys.map((k) => {
    const linkedOrder = k.orderId ? orderById.get(k.orderId) : undefined;
    const ownerProfile =
      (k.userId ? profileById.get(k.userId) : undefined) ||
      (k.userEmail ? profileByEmail.get(k.userEmail.toLowerCase()) : undefined) ||
      (linkedOrder?.customerEmail ? profileByEmail.get(linkedOrder.customerEmail.toLowerCase()) : undefined);

    const ownerEmail =
      k.userEmail || ownerProfile?.email || linkedOrder?.customerEmail || "belum-ditautkan";
    const ownerName =
      ownerProfile?.fullName || linkedOrder?.customerName || ownerEmail.split("@")[0] || "Pengguna";

    return {
      ...k,
      maskedKey: `jt-live-••••••••${k.last4}`,
      ownerEmail,
      ownerName,
    };
  });

  if (filters?.status && filters.status !== "all") {
    enriched = enriched.filter((k) => k.status === filters.status);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    enriched = enriched.filter(
      (k) =>
        k.ownerEmail.toLowerCase().includes(q) ||
        k.ownerName.toLowerCase().includes(q) ||
        k.last4.toLowerCase().includes(q) ||
        (k.label ?? "").toLowerCase().includes(q) ||
        k.planName.toLowerCase().includes(q) ||
        (k.orderId ?? "").toLowerCase().includes(q)
    );
  }

  return enriched;
}

export async function getEnrichedUsers(search?: string): Promise<EnrichedUser[]> {
  const [profiles, enrichedKeys, orders] = await Promise.all([
    listAllProfiles(),
    getEnrichedKeys(),
    listAllOrders(),
  ]);

  let result: EnrichedUser[] = profiles.map((p) => {
    const emailLower = p.email.toLowerCase();
    const userKeys = enrichedKeys.filter(
      (k) => k.userId === p.id || k.ownerEmail.toLowerCase() === emailLower
    );
    const userOrders = orders.filter(
      (o) => o.userId === p.id || o.customerEmail.toLowerCase() === emailLower
    );

    return {
      ...p,
      keysCount: userKeys.length,
      activeKeysCount: userKeys.filter((k) => k.status === "active").length,
      totalBalanceIdr: userKeys
        .filter((k) => k.status === "active")
        .reduce((acc, k) => acc + k.balanceIdr, 0),
      ordersCount: userOrders.length,
      paidOrdersCount: userOrders.filter((o) => o.status === "paid").length,
      keys: userKeys,
    };
  });

  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    result = result.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.role.includes(q)
    );
  }

  return result;
}

export async function getAdminOverview() {
  const [orders, keys, users, auditLogs, localUsageLogs, remoteUsageRows] = await Promise.all([
    listAllOrders(),
    getEnrichedKeys(),
    getEnrichedUsers(),
    listAuditLogs(25),
    query((db) => db.usageLogs ?? []),
    fetchAllFromSupabase<{ costIdr: number }>(
      "usage_logs",
      "select=cost_idr&order=created_at.desc&limit=1000",
      (r) => ({ costIdr: Number(r.cost_idr ?? 0) || 0 })
    ),
  ]);

  const pendingOrders = orders.filter((o) => o.status === "pending");
  const paidOrders = orders.filter((o) => o.status === "paid");
  const totalRevenueIdr = paidOrders.reduce((sum, o) => sum + o.totalIdr, 0);
  const activeKeys = keys.filter((k) => k.status === "active");
  const totalBalanceIdr = activeKeys.reduce((sum, k) => sum + k.balanceIdr, 0);
  const usageSource = remoteUsageRows ?? localUsageLogs.map((l) => ({ costIdr: Number(l.costIdr) || 0 }));
  const totalUsageChargesIdr = usageSource.reduce((sum, l) => sum + l.costIdr, 0);
  const totalApiRequests = usageSource.length;

  return {
    stats: {
      totalOrders: orders.length,
      pendingOrders: pendingOrders.length,
      paidOrders: paidOrders.length,
      totalRevenueIdr,
      totalUsageChargesIdr,
      totalApiRequests,
      totalKeys: keys.length,
      activeKeys: activeKeys.length,
      totalBalanceIdr,
      totalUsers: users.length,
    },
    recentPendingOrders: pendingOrders.slice(0, 8),
    recentAuditLogs: auditLogs,
  };
}

export function parseIpWhitelistInput(raw?: string[] | string): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(/[\n,;]+/)
    : [];
  const cleaned = list
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && /^[0-9a-fA-F:.*\/]+$/.test(s))
    .slice(0, 32);
  return Array.from(new Set(cleaned));
}

function parseStrictIdrAmount(
  raw: unknown,
  fallback: number,
  min: number,
  max: number
): { ok: true; value: number } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: fallback };
  }
  if (typeof raw === "boolean" || (typeof raw === "string" && !raw.trim())) {
    return { ok: false, error: "Nominal kredit (IDR) harus berupa angka yang valid." };
  }
  const num = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num)) {
    return { ok: false, error: "Nominal kredit (IDR) harus berupa angka yang valid." };
  }
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) {
    const fmt = new Intl.NumberFormat("id-ID");
    return {
      ok: false,
      error: `Nominal pesanan harus berada di antara Rp ${fmt.format(min)} hingga Rp ${fmt.format(max)}.`,
    };
  }
  return { ok: true, value: rounded };
}

const orderApprovalLocks = new Map<string, Promise<unknown>>();

async function withOrderApprovalLock<T>(orderId: string, task: () => Promise<T>): Promise<T> {
  const prev = orderApprovalLocks.get(orderId) ?? Promise.resolve();
  const current = prev.catch(() => undefined).then(task);
  orderApprovalLocks.set(orderId, current);
  try {
    return await current;
  } finally {
    if (orderApprovalLocks.get(orderId) === current) {
      orderApprovalLocks.delete(orderId);
    }
  }
}

export function validatePaymentProofUrl(
  raw?: string | null
): { ok: true; value?: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  const trimmed = String(raw).trim();
  if (!trimmed) return { ok: true, value: undefined };

  // Explicitly allow ONLY safe raster image data URLs (PNG/JPEG/WebP), blocking SVG/XSS
  if (trimmed.startsWith("data:")) {
    if (trimmed.length > 1_200_000) {
      return {
        ok: false,
        error: "Ukuran gambar bukti transaksi terlalu besar (maksimal ~900 KB setelah kompresi).",
      };
    }
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      return {
        ok: false,
        error: "Format bukti transaksi harus berupa gambar PNG, JPG/JPEG, atau WebP yang valid.",
      };
    }
    return { ok: true, value: trimmed };
  }

  // Safe local asset path under /images/
  if (trimmed.startsWith("/")) {
    if (!/^\/images\/[a-zA-Z0-9._-]+$/.test(trimmed) || trimmed.includes("..")) {
      return { ok: false, error: "Path lokal gambar bukti transaksi tidak valid." };
    }
    return { ok: true, value: trimmed };
  }

  // Strictly HTTPS external URL without whitespace or HTML delimiters
  if (trimmed.length > 1000 || /[\s<>'"]/.test(trimmed)) {
    return { ok: false, error: "URL bukti transaksi tidak valid." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "URL eksternal bukti transaksi harus menggunakan protokol HTTPS." };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: "Format bukti transaksi tidak dikenali." };
  }
}

export async function adminCreateOrder(input: {
  customerEmail: string;
  customerName: string;
  customerPhone?: string;
  packageId?: string;
  packageName?: string;
  baseIdr?: number;
  methodName?: string;
  adminNotes?: string;
  accountTier?: AccountTier;
  companyName?: string;
  department?: string;
  requiresTaxInvoice?: boolean;
  npwp?: string;
  paymentProofUrl?: string;
  paymentProofName?: string;
  paymentReference?: string;
  autoApprove?: boolean;
  admin: UserProfile;
}): Promise<{ ok: true; order: Order; issuedKey?: string } | { ok: false; status: number; error: string }> {
  const email = input.customerEmail.trim().toLowerCase();
  const name = input.customerName.trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: "Format email Gmail tujuan tidak valid." };
  }
  if (name.length < 2) {
    return { ok: false, status: 400, error: "Nama pelanggan minimal 2 karakter." };
  }

  const proofCheck = validatePaymentProofUrl(input.paymentProofUrl);
  if (!proofCheck.ok) {
    return { ok: false, status: 400, error: proofCheck.error };
  }

  const pkg = retailPackages.find((p) => p.id === input.packageId);
  const amountCheck = parseStrictIdrAmount(input.baseIdr, pkg?.priceIdr ?? 50_000, 5_000, 100_000_000);
  if (!amountCheck.ok) {
    return { ok: false, status: 400, error: amountCheck.error };
  }
  const baseIdr = amountCheck.value;
  const packageName = (input.packageName?.trim() || pkg?.name || "Paket Token Custom").slice(0, 80);
  const estPackage = pkg?.estToken || `Saldo Rp ${new Intl.NumberFormat("id-ID").format(baseIdr)} · Multi-Model`;

  const profiles = await listAllProfiles();
  const matchedProfile = profiles.find((p) => p.email.toLowerCase() === email);

  const invoiceId = generateInvoiceId();
  const orderToken = generateOrderToken();
  const now = new Date().toISOString();

  const order: Order = {
    id: invoiceId,
    tokenHash: sha256(orderToken),
    userId: matchedProfile?.id,
    customerName: name,
    customerEmail: email,
    customerPhone: (input.customerPhone || "").trim().slice(0, 20),
    packageId: pkg?.id || "custom-admin",
    packageName,
    estPackage,
    baseIdr,
    feeIdr: 0,
    totalIdr: baseIdr,
    methodId: "manual-admin",
    methodName: (input.methodName || "Transfer / Aktivasi Admin").trim().slice(0, 50),
    status: "pending",
    createdAt: now,
    emailStatus: "none",
    gatewayProvider: "manual",
    adminNotes: input.adminNotes?.trim().slice(0, 300) || undefined,
    accountTier: input.accountTier === "enterprise" ? "enterprise" : "standard",
    companyName: input.companyName?.trim().slice(0, 100) || undefined,
    department: input.department?.trim().slice(0, 60) || undefined,
    requiresTaxInvoice: Boolean(input.requiresTaxInvoice),
    npwp: input.npwp?.trim().slice(0, 32) || undefined,
    paymentProofUrl: proofCheck.value,
    paymentProofName: proofCheck.value
      ? (input.paymentProofName || "bukti-transfer.png").trim().slice(0, 120)
      : undefined,
    paymentProofUploadedAt: proofCheck.value ? now : undefined,
    paymentProofUploadedBy: proofCheck.value ? "admin" : undefined,
    paymentReference: input.paymentReference?.trim().slice(0, 120) || undefined,
  };

  await mutate((db) => {
    db.orders[order.id] = order;
  });
  await syncOrderToSupabase(order);

  await recordAdminAudit({
    admin: input.admin,
    action: "order.create_manual",
    targetType: "order",
    targetId: order.id,
    details: { customerEmail: email, totalIdr: baseIdr, autoApprove: Boolean(input.autoApprove) },
  });

  if (input.autoApprove) {
    const approved = await adminApproveOrder(order.id, input.admin, input.adminNotes);
    if (approved.ok) {
      return { ok: true, order: approved.order, issuedKey: approved.issuedKey };
    }
  }

  return { ok: true, order };
}

export async function adminApproveOrder(
  orderId: string,
  admin: UserProfile,
  adminNotes?: string
): Promise<{ ok: true; order: Order; issuedKey?: string; keyRecord?: KeyRecord } | { ok: false; status: number; error: string }> {
  return withOrderApprovalLock(orderId, async () => {
    const allOrders = await listAllOrders();
    const existing = allOrders.find((o) => o.id === orderId);
    if (!existing) {
      return { ok: false, status: 404, error: "Pesanan tidak ditemukan." };
    }
    if (existing.status === "paid") {
      return { ok: true, order: existing };
    }
    if (existing.status === "expired") {
      return { ok: false, status: 409, error: "Pesanan berstatus expired dan tidak dapat disetujui." };
    }

    const profiles = await listAllProfiles();
    const owner = profiles.find(
      (p) => p.id === existing.userId || p.email.toLowerCase() === existing.customerEmail.toLowerCase()
    );

    const now = new Date().toISOString();
    const cleanedNotes = adminNotes?.trim() ? adminNotes.trim().slice(0, 300) : undefined;

    // Jalur 1: Eksekusi atomik di PostgreSQL via confirm_order_atomic (anti-race-condition lintas instance)
    if (getSupabaseConfig().isConfigured && getSupabaseConfig().isServiceRole) {
      const candidateKey = existing.isTopUp ? undefined : generateApiKey();
      const candidateHash = candidateKey ? sha256(candidateKey) : undefined;
      const atomic = await confirmOrderAtomicInSupabase({
        orderId,
        newKeyHash: candidateHash,
        newKeyLast4: candidateKey?.slice(-4),
        newKeyPlaintext: candidateKey,
        ownerUserId: owner?.id || existing.userId,
        reviewedBy: admin.id,
        adminNotes: cleanedNotes,
        checkExpiry: false,
      });

      if (atomic) {
        if (atomic.resultCode === "not_found") {
          return { ok: false, status: 404, error: "Pesanan tidak ditemukan." };
        }
        if (atomic.resultCode === "expired") {
          return { ok: false, status: 409, error: "Pesanan berstatus expired dan tidak dapat disetujui." };
        }
        if (atomic.resultCode === "target_key_not_found") {
          return { ok: false, status: 404, error: "API Key target top-up tidak ditemukan." };
        }
        if (atomic.resultCode === "target_key_inactive") {
          return { ok: false, status: 400, error: "API Key target tidak aktif dan tidak dapat menerima top-up." };
        }
        if (atomic.resultCode === "already_paid") {
          const latestOrder = (await fetchOrderFromSupabase(orderId)) ?? existing;
          await mutate((db) => {
            db.orders[orderId] = latestOrder;
          });
          return { ok: true, order: latestOrder };
        }
        if (atomic.resultCode === "claimed") {
          const [remoteOrder, remoteKey] = await Promise.all([
            fetchOrderFromSupabase(orderId),
            atomic.keyHash ? fetchKeyFromSupabase(atomic.keyHash) : Promise.resolve(null),
          ]);

          const fallbackKey: KeyRecord | undefined = atomic.keyHash
            ? {
                hash: atomic.keyHash,
                last4: candidateKey ? candidateKey.slice(-4) : "xxxx",
                orderId: existing.id,
                userId: owner?.id || existing.userId,
                userEmail: existing.customerEmail.toLowerCase(),
                label: existing.packageName,
                planName: existing.packageName,
                estPackage: existing.estPackage,
                balanceIdr: atomic.newBalance || existing.baseIdr,
                createdAt: atomic.paidAt || now,
                updatedAt: now,
                status: "active",
                accountTier: existing.accountTier || "standard",
                companyName: existing.companyName,
                department: existing.department,
                allowedIps: [],
              }
            : undefined;
          const syncedKey = remoteKey ?? fallbackKey;
          const paidOrder: Order = remoteOrder ?? {
            ...existing,
            userId: owner?.id || existing.userId,
            status: "paid",
            paidAt: atomic.paidAt || now,
            keyHash: atomic.keyHash || existing.keyHash,
            pendingReveal: candidateKey || existing.pendingReveal,
            adminNotes: cleanedNotes ?? existing.adminNotes,
            reviewedBy: admin.id,
            reviewedAt: now,
          };

          await mutate((db) => {
            db.orders[paidOrder.id] = paidOrder;
            if (syncedKey) db.keys[syncedKey.hash] = syncedKey;
          });

          if (candidateKey) {
            try {
              const mail = await sendReceiptEmail({
                customerEmail: paidOrder.customerEmail,
                customerName: paidOrder.customerName,
                invoiceId: paidOrder.id,
                packageName: paidOrder.packageName,
                priceIdr: paidOrder.totalIdr,
                paymentMethod: paidOrder.methodName,
                apiKey: candidateKey,
              });
              paidOrder.emailStatus = mail.status;
              paidOrder.emailMessage = mail.message;
              await mutate((db) => {
                if (db.orders[paidOrder.id]) {
                  db.orders[paidOrder.id].emailStatus = mail.status;
                  db.orders[paidOrder.id].emailMessage = mail.message;
                }
              });
              await syncOrderToSupabase(paidOrder);
            } catch {
              paidOrder.emailStatus = "error";
            }
          }

          await recordAdminAudit({
            admin,
            action: "order.approve",
            targetType: "order",
            targetId: paidOrder.id,
            details: {
              customerEmail: paidOrder.customerEmail,
              totalIdr: paidOrder.totalIdr,
              keyLast4: syncedKey?.last4 ?? candidateKey?.slice(-4) ?? "xxxx",
              isTopUp: Boolean(paidOrder.isTopUp),
            },
          });

          return { ok: true, order: paidOrder, issuedKey: candidateKey, keyRecord: syncedKey };
        }
      }
    }

    // Jalur 2: Fallback Local Store / saat RPC belum dideploy
    let issuedKey: string | undefined;
    let updatedKeyRecord: KeyRecord | undefined;

    if (existing.isTopUp && existing.targetKeyHash) {
      const keys = await listAllKeys();
      const target = keys.find((k) => k.hash === existing.targetKeyHash);
      if (!target) {
        return { ok: false, status: 404, error: "API Key target top-up tidak ditemukan." };
      }
      if (target.status !== "active") {
        return {
          ok: false,
          status: 400,
          error: `API Key target berstatus ${target.status} dan tidak dapat menerima top-up.`,
        };
      }
      updatedKeyRecord = {
        ...target,
        balanceIdr: target.balanceIdr + existing.baseIdr,
        userId: target.userId || owner?.id,
        userEmail: target.userEmail || existing.customerEmail.toLowerCase(),
        updatedAt: now,
      };
    } else {
      issuedKey = generateApiKey();
      const keyHash = sha256(issuedKey);
      updatedKeyRecord = {
        hash: keyHash,
        last4: issuedKey.slice(-4),
        orderId: existing.id,
        userId: owner?.id || existing.userId,
        userEmail: existing.customerEmail.toLowerCase(),
        label: existing.packageName,
        planName: existing.packageName,
        estPackage: existing.estPackage,
        balanceIdr: existing.baseIdr,
        createdAt: now,
        updatedAt: now,
        status: "active",
        accountTier: existing.accountTier || "standard",
        companyName: existing.companyName,
        department: existing.department,
        allowedIps: [],
      };
    }

    const paidOrder: Order = {
      ...existing,
      userId: owner?.id || existing.userId,
      status: "paid",
      paidAt: now,
      keyHash: updatedKeyRecord.hash,
      pendingReveal: issuedKey || existing.pendingReveal,
      adminNotes: adminNotes?.trim() ? adminNotes.trim().slice(0, 300) : existing.adminNotes,
      reviewedBy: admin.id,
      reviewedAt: now,
    };

    const txResult = await mutate<
      | { alreadyPaid: true; order: Order }
      | { alreadyPaid: false; order: Order; keyRecord: KeyRecord }
    >((db) => {
      const current = db.orders[existing.id];
      if (current?.status === "paid") {
        return { alreadyPaid: true, order: current };
      }
      if (updatedKeyRecord!.hash && existing.isTopUp && db.keys[updatedKeyRecord!.hash]) {
        const liveKey = db.keys[updatedKeyRecord!.hash];
        updatedKeyRecord = {
          ...liveKey,
          balanceIdr: liveKey.balanceIdr + existing.baseIdr,
          userId: liveKey.userId || owner?.id,
          userEmail: liveKey.userEmail || existing.customerEmail.toLowerCase(),
          updatedAt: now,
        };
      }
      db.keys[updatedKeyRecord!.hash] = updatedKeyRecord!;
      db.orders[paidOrder.id] = paidOrder;
      return { alreadyPaid: false, order: paidOrder, keyRecord: updatedKeyRecord! };
    });

    if (txResult.alreadyPaid) {
      return { ok: true, order: txResult.order };
    }

    await syncKeyToSupabase(txResult.keyRecord);

    if (issuedKey) {
      try {
        const mail = await sendReceiptEmail({
          customerEmail: paidOrder.customerEmail,
          customerName: paidOrder.customerName,
          invoiceId: paidOrder.id,
          packageName: paidOrder.packageName,
          priceIdr: paidOrder.totalIdr,
          paymentMethod: paidOrder.methodName,
          apiKey: issuedKey,
        });
        paidOrder.emailStatus = mail.status;
        paidOrder.emailMessage = mail.message;
        await mutate((db) => {
          if (db.orders[paidOrder.id]) {
            db.orders[paidOrder.id].emailStatus = mail.status;
            db.orders[paidOrder.id].emailMessage = mail.message;
          }
        });
      } catch {
        paidOrder.emailStatus = "error";
      }
    }

    await syncOrderToSupabase(paidOrder);

    await recordAdminAudit({
      admin,
      action: "order.approve",
      targetType: "order",
      targetId: paidOrder.id,
      details: {
        customerEmail: paidOrder.customerEmail,
        totalIdr: paidOrder.totalIdr,
        keyLast4: txResult.keyRecord.last4,
        isTopUp: Boolean(paidOrder.isTopUp),
      },
    });

    return { ok: true, order: paidOrder, issuedKey, keyRecord: txResult.keyRecord };
  });
}

export async function adminUpdateOrderStatus(input: {
  orderId: string;
  status?: OrderStatus;
  adminNotes?: string;
  admin: UserProfile;
}): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> {
  const allOrders = await listAllOrders();
  const existing = allOrders.find((o) => o.id === input.orderId);
  if (!existing) return { ok: false, status: 404, error: "Pesanan tidak ditemukan." };

  const now = new Date().toISOString();
  const nextStatus: OrderStatus =
    input.status && ["pending", "paid", "expired"].includes(input.status)
      ? input.status
      : existing.status;

  const updated: Order = {
    ...existing,
    status: nextStatus,
    adminNotes: input.adminNotes !== undefined ? input.adminNotes.trim().slice(0, 300) : existing.adminNotes,
    reviewedBy: input.admin.id,
    reviewedAt: now,
  };

  await mutate((db) => {
    db.orders[updated.id] = updated;
  });
  await syncOrderToSupabase(updated);

  await recordAdminAudit({
    admin: input.admin,
    action: `order.update_${nextStatus}`,
    targetType: "order",
    targetId: updated.id,
    details: { previousStatus: existing.status, nextStatus, adminNotes: updated.adminNotes },
  });

  return { ok: true, order: updated };
}

export async function adminUpdateOrderPaymentProof(input: {
  orderId: string;
  paymentProofUrl?: string | null;
  paymentProofName?: string;
  paymentReference?: string;
  adminNotes?: string;
  admin: UserProfile;
}): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> {
  const allOrders = await listAllOrders();
  const existing = allOrders.find((o) => o.id === input.orderId);
  if (!existing) {
    return { ok: false, status: 404, error: "Pesanan tidak ditemukan." };
  }

  const now = new Date().toISOString();
  const isRemoving = input.paymentProofUrl === null;

  let nextProofUrl = existing.paymentProofUrl;
  let nextProofName = existing.paymentProofName;
  let nextUploadedAt = existing.paymentProofUploadedAt;
  let nextUploadedBy = existing.paymentProofUploadedBy;
  let actionName = "order.update_proof_meta";

  if (isRemoving) {
    nextProofUrl = undefined;
    nextProofName = undefined;
    nextUploadedAt = undefined;
    nextUploadedBy = undefined;
    actionName = "order.remove_proof";
  } else if (input.paymentProofUrl !== undefined) {
    const check = validatePaymentProofUrl(input.paymentProofUrl);
    if (!check.ok) {
      return { ok: false, status: 400, error: check.error };
    }
    if (check.value) {
      nextProofUrl = check.value;
      nextProofName = (input.paymentProofName || "bukti-transaksi.png").trim().slice(0, 120);
      nextUploadedAt = now;
      nextUploadedBy = "admin";
      actionName = "order.upload_proof";
    }
  }

  const updated: Order = {
    ...existing,
    paymentProofUrl: nextProofUrl,
    paymentProofName: nextProofName,
    paymentProofUploadedAt: nextUploadedAt,
    paymentProofUploadedBy: nextUploadedBy,
    paymentReference:
      input.paymentReference !== undefined
        ? input.paymentReference.trim().slice(0, 120) || undefined
        : existing.paymentReference,
    adminNotes:
      input.adminNotes !== undefined
        ? input.adminNotes.trim().slice(0, 300) || undefined
        : existing.adminNotes,
    reviewedBy: input.admin.id,
    reviewedAt: now,
  };

  await mutate((db) => {
    db.orders[updated.id] = updated;
  });
  await syncOrderToSupabase(updated);

  await recordAdminAudit({
    admin: input.admin,
    action: actionName,
    targetType: "order",
    targetId: updated.id,
    details: {
      customerEmail: updated.customerEmail,
      paymentProofName: updated.paymentProofName ?? null,
      paymentReference: updated.paymentReference ?? null,
    },
  });

  return { ok: true, order: updated };
}

export async function adminProvisionKeyForGmail(input: {
  userEmail: string;
  label?: string;
  planName?: string;
  balanceIdr: number;
  accountTier?: AccountTier;
  companyName?: string;
  department?: string;
  allowedIps?: string[] | string;
  sendEmail?: boolean;
  issueReason?: string;
  requireRegisteredUser?: boolean;
  admin: UserProfile;
}): Promise<
  | {
      ok: true;
      key: KeyRecord;
      plaintextKey: string;
      maskedKey: string;
      ownerName: string;
      emailSent: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const email = input.userEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: "Format akun email Gmail tidak valid." };
  }
  const balanceIdr = Math.round(Number(input.balanceIdr));
  if (!Number.isFinite(balanceIdr) || balanceIdr < 0 || balanceIdr > 100_000_000) {
    return { ok: false, status: 400, error: "Nominal saldo harus antara Rp 0 hingga Rp 100.000.000." };
  }

  const issueReason = (input.issueReason ?? "").trim();
  if (input.requireRegisteredUser && issueReason.length < 4) {
    return {
      ok: false,
      status: 400,
      error: "Alasan / referensi penerbitan wajib diisi (minimal 4 karakter).",
    };
  }
  if (input.requireRegisteredUser && balanceIdr < 1000) {
    return {
      ok: false,
      status: 400,
      error: "Saldo awal minimal Rp 1.000 untuk menerbitkan API Key aktif.",
    };
  }

  const profiles = await listAllProfiles();
  const owner = profiles.find((p) => p.email.toLowerCase() === email);
  if (input.requireRegisteredUser && !owner) {
    return {
      ok: false,
      status: 400,
      error: `Akun ${email} belum terdaftar di portal. Minta pengguna mendaftar terlebih dahulu di /signup.`,
    };
  }

  const plaintextKey = generateApiKey();
  const hash = sha256(plaintextKey);
  const now = new Date().toISOString();

  const planName = (input.planName?.trim() || "API Key Terintegrasi Admin").slice(0, 80);
  const label = (input.label?.trim() || "Virtual Key Utama").slice(0, 60);
  const ownerName = owner?.fullName || email.split("@")[0] || "Pengguna";

  const record: KeyRecord = {
    hash,
    last4: plaintextKey.slice(-4),
    orderId: `ADMIN-${Date.now().toString(36).toUpperCase()}`,
    userId: owner?.id,
    userEmail: email,
    label,
    planName,
    estPackage: `Saldo Rp ${new Intl.NumberFormat("id-ID").format(balanceIdr)} · Multi-Model`,
    balanceIdr,
    createdAt: now,
    updatedAt: now,
    status: "active",
    accountTier: input.accountTier === "enterprise" ? "enterprise" : "standard",
    companyName: input.companyName?.trim().slice(0, 100) || undefined,
    department: input.department?.trim().slice(0, 60) || undefined,
    allowedIps: parseIpWhitelistInput(input.allowedIps),
  };

  await mutate((db) => {
    db.keys[hash] = record;
  });
  await syncKeyToSupabase(record);

  let emailSent = false;
  if (input.sendEmail) {
    const emailRes = await sendReceiptEmail({
      customerEmail: email,
      customerName: ownerName,
      invoiceId: record.orderId,
      packageName: `${planName} (${label})`,
      priceIdr: balanceIdr,
      paymentMethod: "Integrasi Langsung Admin",
      apiKey: plaintextKey,
    }).catch(() => null);
    emailSent = Boolean(emailRes && emailRes.status === "sent");
  }

  await recordAdminAudit({
    admin: input.admin,
    action: "key.provision_gmail",
    targetType: "key",
    targetId: record.last4,
    details: {
      userEmail: email,
      label,
      balanceIdr,
      sendEmail: Boolean(input.sendEmail),
      emailSent,
      issueReason: issueReason || undefined,
    },
  });

  return { ok: true, key: record, plaintextKey, maskedKey: maskKey(plaintextKey), ownerName, emailSent };
}

export async function adminControlKey(input: {
  hash: string;
  action: "suspend" | "activate" | "revoke" | "adjust_balance" | "rotate" | "assign_email" | "update_ip_whitelist";
  deltaIdr?: number;
  userEmail?: string;
  label?: string;
  allowedIps?: string[] | string;
  accountTier?: AccountTier;
  companyName?: string;
  department?: string;
  admin: UserProfile;
}): Promise<
  | { ok: true; key: KeyRecord; rotatedPlaintextKey?: string; newKey?: KeyRecord }
  | { ok: false; status: number; error: string }
> {
  const keys = await listAllKeys();
  const existing = keys.find((k) => k.hash === input.hash);
  if (!existing) {
    return { ok: false, status: 404, error: "API Key tidak ditemukan." };
  }

  const now = new Date().toISOString();

  if (input.action === "suspend" || input.action === "activate" || input.action === "revoke") {
    const nextStatus: KeyStatus =
      input.action === "activate" ? "active" : input.action === "suspend" ? "suspended" : "revoked";
    const updated: KeyRecord = { ...existing, status: nextStatus, updatedAt: now };
    await mutate((db) => {
      db.keys[updated.hash] = updated;
    });
    await syncKeyToSupabase(updated);

    await recordAdminAudit({
      admin: input.admin,
      action: `key.${input.action}`,
      targetType: "key",
      targetId: existing.last4,
      details: { userEmail: existing.userEmail, nextStatus },
    });
    return { ok: true, key: updated };
  }

  if (input.action === "adjust_balance") {
    const delta = Math.round(Number(input.deltaIdr ?? 0));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 100_000_000) {
      return { ok: false, status: 400, error: "Nominal penyesuaian saldo tidak valid." };
    }

    let nextBalance = Math.max(0, Math.min(100_000_000, existing.balanceIdr + delta));
    const atomicAdjust = await adjustKeyBalanceAtomicInSupabase(existing.hash, delta);
    if (atomicAdjust?.success) {
      nextBalance = atomicAdjust.newBalance;
    }

    const updated: KeyRecord = { ...existing, balanceIdr: nextBalance, updatedAt: now };
    await mutate((db) => {
      db.keys[updated.hash] = updated;
    });
    if (!atomicAdjust) {
      await syncKeyToSupabase(updated);
    }

    await recordAdminAudit({
      admin: input.admin,
      action: "key.adjust_balance",
      targetType: "key",
      targetId: existing.last4,
      details: { userEmail: existing.userEmail, deltaIdr: delta, nextBalance },
    });
    return { ok: true, key: updated };
  }

  if (input.action === "assign_email") {
    const email = (input.userEmail ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, status: 400, error: "Format email Gmail tidak valid." };
    }
    const profiles = await listAllProfiles();
    const owner = profiles.find((p) => p.email.toLowerCase() === email);
    const updated: KeyRecord = {
      ...existing,
      userEmail: email,
      userId: owner?.id,
      label: input.label !== undefined ? input.label.trim().slice(0, 60) : existing.label,
      updatedAt: now,
    };
    await mutate((db) => {
      db.keys[updated.hash] = updated;
    });
    await syncKeyToSupabase(updated);

    await recordAdminAudit({
      admin: input.admin,
      action: "key.assign_email",
      targetType: "key",
      targetId: existing.last4,
      details: { userEmail: email, label: updated.label },
    });
    return { ok: true, key: updated };
  }

  if (input.action === "rotate") {
    const revokedOld: KeyRecord = { ...existing, status: "revoked", balanceIdr: 0, updatedAt: now };
    const newPlaintext = generateApiKey();
    const newHash = sha256(newPlaintext);
    const replacement: KeyRecord = {
      ...existing,
      hash: newHash,
      last4: newPlaintext.slice(-4),
      status: "active",
      balanceIdr: existing.balanceIdr,
      createdAt: now,
      updatedAt: now,
    };

    await mutate((db) => {
      db.keys[revokedOld.hash] = revokedOld;
      db.keys[replacement.hash] = replacement;
    });
    await Promise.all([syncKeyToSupabase(revokedOld), syncKeyToSupabase(replacement)]);

    await recordAdminAudit({
      admin: input.admin,
      action: "key.rotate",
      targetType: "key",
      targetId: `${existing.last4}->${replacement.last4}`,
      details: { userEmail: existing.userEmail, carriedBalanceIdr: replacement.balanceIdr },
    });

    return { ok: true, key: revokedOld, newKey: replacement, rotatedPlaintextKey: newPlaintext };
  }

  if (input.action === "update_ip_whitelist") {
    const allowedIps = parseIpWhitelistInput(input.allowedIps);
    const updated: KeyRecord = {
      ...existing,
      allowedIps,
      accountTier: input.accountTier ?? existing.accountTier ?? (allowedIps.length > 0 ? "enterprise" : "standard"),
      companyName: input.companyName !== undefined ? input.companyName.trim().slice(0, 100) || undefined : existing.companyName,
      department: input.department !== undefined ? input.department.trim().slice(0, 60) || undefined : existing.department,
      updatedAt: now,
    };
    await mutate((db) => {
      db.keys[updated.hash] = updated;
    });
    await syncKeyToSupabase(updated);

    await recordAdminAudit({
      admin: input.admin,
      action: "key.update_ip_whitelist",
      targetType: "key",
      targetId: existing.last4,
      details: {
        userEmail: existing.userEmail,
        accountTier: updated.accountTier,
        allowedIpsCount: allowedIps.length,
        allowedIps,
      },
    });
    return { ok: true, key: updated };
  }

  return { ok: false, status: 400, error: "Aksi API Key tidak dikenali." };
}

export async function adminUpdateUserRole(input: {
  userId: string;
  role: UserRole;
  admin: UserProfile;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (input.userId === input.admin.id && input.role !== "admin") {
    return { ok: false, status: 400, error: "Admin tidak dapat menurunkan perannya sendiri." };
  }
  const now = new Date().toISOString();

  await mutate((db) => {
    if (db.users?.[input.userId]) {
      db.users[input.userId].role = input.role;
      db.users[input.userId].updatedAt = now;
    }
  });

  const { url, key, isConfigured, isServiceRole } = getSupabaseConfig();
  if (isConfigured && isServiceRole) {
    await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(input.userId)}`, {
      method: "PATCH",
      headers: getSupaHeaders(key),
      body: JSON.stringify({ role: input.role, updated_at: now }),
    }).catch(() => undefined);

    await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(input.userId)}`, {
      method: "PUT",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ app_metadata: { role: input.role } }),
    }).catch(() => undefined);
  }

  await recordAdminAudit({
    admin: input.admin,
    action: "user.update_role",
    targetType: "user",
    targetId: input.userId,
    details: { role: input.role },
  });

  return { ok: true };
}

/**
 * Data dashboard milik user Gmail yang sedang login (terisolasi ketat per user.id / user.email).
 */
export async function getUserDashboardData(user: UserProfile) {
  const emailLower = user.email.toLowerCase();
  const [orders, enrichedKeys] = await Promise.all([listAllOrders(), getEnrichedKeys()]);

  const myOrders = orders.filter(
    (o) => o.userId === user.id || o.customerEmail.toLowerCase() === emailLower
  );
  const myKeys = enrichedKeys.filter(
    (k) => k.userId === user.id || k.ownerEmail.toLowerCase() === emailLower
  );

  const myKeyHashes = myKeys.map((k) => k.hash);
  const hashSet = new Set(myKeyHashes);
  const [remoteLogs, localLogs] = await Promise.all([
    fetchUsageLogsForKeysFromSupabase(myKeyHashes, 100),
    query((db) => (db.usageLogs || []).filter((l) => hashSet.has(l.keyHash))),
  ]);

  const logMap = new Map<string, UsageLog>();
  for (const l of localLogs) {
    logMap.set(l.id, l);
  }
  for (const l of remoteLogs) {
    logMap.set(l.id, l);
  }
  const usageLogs = Array.from(logMap.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 100);

  const activeKeys = myKeys.filter((k) => k.status === "active");
  const totalBalanceIdr = activeKeys.reduce((acc, k) => acc + k.balanceIdr, 0);
  const totalTokensUsed = usageLogs.reduce((acc, l) => acc + (l.totalTokens || 0), 0);
  const totalUsageCostIdr = usageLogs.reduce((acc, l) => acc + (l.costIdr || 0), 0);

  return {
    user,
    stats: {
      activeKeysCount: activeKeys.length,
      totalKeysCount: myKeys.length,
      totalBalanceIdr,
      totalOrdersCount: myOrders.length,
      pendingOrdersCount: myOrders.filter((o) => o.status === "pending").length,
      totalApiRequests: usageLogs.length,
      totalTokensUsed,
      totalUsageCostIdr,
    },
    keys: myKeys,
    orders: myOrders,
    usageLogs,
  };
}

const _keyOperationLocks = new Map<string, Promise<unknown>>();

async function withKeyOperationLock<T>(hash: string, fn: () => Promise<T>): Promise<T> {
  const prev = _keyOperationLocks.get(hash) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  const sentinel = next.catch(() => undefined);
  _keyOperationLocks.set(hash, sentinel);
  try {
    return await next;
  } finally {
    if (_keyOperationLocks.get(hash) === sentinel) {
      _keyOperationLocks.delete(hash);
    }
  }
}

/**
 * Kontrol mandiri API Key oleh pemilik yang sedang login (Rotate / Revoke) dengan proteksi IDOR & concurrency lock.
 */
export async function userControlOwnKey(
  user: UserProfile,
  input: { hash: string; action: "rotate" | "revoke" }
): Promise<
  | { ok: true; key: KeyRecord; rotatedPlaintextKey?: string; newKey?: KeyRecord }
  | { ok: false; status: number; error: string }
> {
  const hash = input.hash.trim();
  if (!hash) {
    return { ok: false, status: 400, error: "Hash API Key tidak valid." };
  }

  return withKeyOperationLock(hash, async () => {
    let existing = await fetchKeyFromSupabase(hash);
    if (!existing) {
      existing = await query((db) => db.keys[hash] ?? null);
    }
    if (!existing) {
      const all = await listAllKeys();
      existing = all.find((k) => k.hash === hash) ?? null;
    }
    if (!existing) {
      return { ok: false, status: 404, error: "API Key tidak ditemukan." };
    }

    const emailLower = user.email.toLowerCase();
    const isOwner =
      (existing.userId && existing.userId === user.id) ||
      (existing.userEmail && existing.userEmail.toLowerCase() === emailLower);
    if (!isOwner) {
      return { ok: false, status: 403, error: "Anda tidak memiliki izin mengelola API Key ini." };
    }

    const now = new Date().toISOString();

    if (input.action === "revoke") {
      if (existing.status === "revoked") {
        return { ok: false, status: 409, error: "API Key ini sudah dalam status revoked." };
      }
      const updated: KeyRecord = {
        ...existing,
        status: "revoked",
        updatedAt: now,
      };
      await mutate((db) => {
        db.keys[updated.hash] = updated;
      });
      await syncKeyToSupabase(updated);

      await recordAdminAudit({
        admin: user,
        action: "user.key.revoke",
        targetType: "key",
        targetId: existing.last4,
        details: { userEmail: user.email, selfService: true },
      });

      return { ok: true, key: updated };
    }

    if (input.action === "rotate") {
      if (existing.status !== "active") {
        return {
          ok: false,
          status: 409,
          error: "Hanya API Key berstatus aktif yang dapat dirotasi.",
        };
      }

      const revokedOld: KeyRecord = {
        ...existing,
        status: "revoked",
        balanceIdr: 0,
        updatedAt: now,
      };
      const newPlaintext = generateApiKey();
      const newHash = sha256(newPlaintext);
      const replacement: KeyRecord = {
        ...existing,
        hash: newHash,
        last4: newPlaintext.slice(-4),
        userId: existing.userId || user.id,
        userEmail: existing.userEmail || emailLower,
        status: "active",
        balanceIdr: existing.balanceIdr,
        createdAt: now,
        updatedAt: now,
      };

      await mutate((db) => {
        db.keys[revokedOld.hash] = revokedOld;
        db.keys[replacement.hash] = replacement;
      });
      await Promise.all([syncKeyToSupabase(revokedOld), syncKeyToSupabase(replacement)]);

      await recordAdminAudit({
        admin: user,
        action: "user.key.rotate",
        targetType: "key",
        targetId: `${existing.last4}->${replacement.last4}`,
        details: {
          userEmail: user.email,
          carriedBalanceIdr: replacement.balanceIdr,
          selfService: true,
        },
      });

      return {
        ok: true,
        key: revokedOld,
        newKey: replacement,
        rotatedPlaintextKey: newPlaintext,
      };
    }

    return { ok: false, status: 400, error: "Aksi API Key tidak dikenali." };
  });
}

/**
 * Pembaruan profil mandiri (Nama Lengkap) di lokal & Supabase Auth + public.profiles.
 */
export async function userUpdateProfile(
  user: UserProfile,
  input: { fullName: string }
): Promise<{ ok: true; user: UserProfile } | { ok: false; status: number; error: string }> {
  const cleanName = (input.fullName || "").trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    return {
      ok: false,
      status: 400,
      error: "Nama lengkap wajib diisi (minimal 2 dan maksimal 80 karakter).",
    };
  }

  const now = new Date().toISOString();

  await mutate((db) => {
    if (db.users?.[user.id]) {
      db.users[user.id].fullName = cleanName;
      db.users[user.id].updatedAt = now;
    }
  });

  const supaAuth = getSupabaseAuthConfig();
  if (supaAuth.isAdminConfigured) {
    const adminHeaders = {
      apikey: supaAuth.secretKey,
      Authorization: `Bearer ${supaAuth.secretKey}`,
      "Content-Type": "application/json",
    };

    const [profileRes, authRes] = await Promise.all([
      fetch(`${supaAuth.url}/rest/v1/profiles?on_conflict=id`, {
        method: "POST",
        headers: {
          ...adminHeaders,
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify({
          id: user.id,
          email: user.email.toLowerCase(),
          full_name: cleanName,
          role: user.role,
          updated_at: now,
        }),
      }),
      fetch(`${supaAuth.url}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({
          user_metadata: {
            full_name: cleanName,
            name: cleanName,
            ...(user.avatarUrl ? { avatar_url: user.avatarUrl } : {}),
          },
        }),
      }),
    ]);

    if (!profileRes.ok && !authRes.ok) {
      return {
        ok: false,
        status: 502,
        error: "Gagal menyimpan pembaruan profil ke database cloud. Coba lagi sebentar.",
      };
    }
    if (!profileRes.ok) {
      return {
        ok: false,
        status: 502,
        error: "Gagal menyimpan pembaruan profil ke database cloud. Coba lagi sebentar.",
      };
    }
  }

  return {
    ok: true,
    user: {
      ...user,
      fullName: cleanName,
      updatedAt: now,
    },
  };
}

/**
 * Ganti kata sandi mandiri setelah memverifikasi kata sandi saat ini.
 */
export async function userChangePassword(
  user: UserProfile,
  input: { currentPassword: string; newPassword: string }
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const currentPassword = input.currentPassword || "";
  const newPassword = input.newPassword || "";

  if (!currentPassword) {
    return { ok: false, status: 400, error: "Kata sandi saat ini wajib diisi." };
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return {
      ok: false,
      status: 400,
      error: "Kata sandi baru harus terdiri dari 8 hingga 128 karakter.",
    };
  }
  if (newPassword === currentPassword) {
    return {
      ok: false,
      status: 400,
      error: "Kata sandi baru tidak boleh sama dengan kata sandi saat ini.",
    };
  }

  const supaAuth = getSupabaseAuthConfig();

  if (supaAuth.isAuthConfigured) {
    try {
      const verifyRes = await fetch(`${supaAuth.url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          apikey: supaAuth.publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: user.email, password: currentPassword }),
      });

      if (!verifyRes.ok) {
        return {
          ok: false,
          status: 401,
          error:
            "Kata sandi saat ini tidak sesuai. Jika Anda login menggunakan Google dan belum pernah membuat kata sandi, gunakan menu 'Atur / Lupa kata sandi'.",
        };
      }

      if (!supaAuth.isAdminConfigured) {
        return {
          ok: false,
          status: 503,
          error: "Konfigurasi admin auth belum lengkap untuk memperbarui kata sandi.",
        };
      }

      const updateRes = await fetch(
        `${supaAuth.url}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
        {
          method: "PUT",
          headers: {
            apikey: supaAuth.secretKey,
            Authorization: `Bearer ${supaAuth.secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ password: newPassword }),
        }
      );

      if (!updateRes.ok) {
        return {
          ok: false,
          status: 502,
          error: "Gagal memperbarui kata sandi pada penyedia autentikasi.",
        };
      }

      return { ok: true };
    } catch {
      return {
        ok: false,
        status: 502,
        error: "Terjadi gangguan koneksi ke layanan autentikasi.",
      };
    }
  }

  await ensureLocalDevSeed();
  const account = await query((db) => db.users?.[user.id] ?? null);
  if (!account) {
    return { ok: false, status: 404, error: "Akun tidak ditemukan." };
  }
  if (!verifyPassword(currentPassword, account.passwordHash)) {
    return { ok: false, status: 401, error: "Kata sandi saat ini tidak sesuai." };
  }

  const now = new Date().toISOString();
  await mutate((db) => {
    if (db.users?.[user.id]) {
      db.users[user.id].passwordHash = hashPassword(newPassword);
      db.users[user.id].updatedAt = now;
    }
  });

  return { ok: true };
}

export async function createUserOrderRequest(
  user: UserProfile,
  input: {
    packageId?: string;
    baseIdr?: number;
    methodName?: string;
    customerPhone?: string;
    note?: string;
    accountTier?: AccountTier;
    companyName?: string;
    department?: string;
    requiresTaxInvoice?: boolean;
    npwp?: string;
    targetKeyHash?: string;
    paymentProofUrl?: string;
    paymentProofName?: string;
    paymentReference?: string;
  }
): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> {
  const proofCheck = validatePaymentProofUrl(input.paymentProofUrl);
  if (!proofCheck.ok) {
    return { ok: false, status: 400, error: proofCheck.error };
  }

  const pkg = retailPackages.find((p) => p.id === input.packageId);
  const amountCheck = parseStrictIdrAmount(input.baseIdr, pkg?.priceIdr ?? 50_000, 15_000, 50_000_000);
  if (!amountCheck.ok) {
    return { ok: false, status: 400, error: amountCheck.error };
  }
  const baseIdr = amountCheck.value;
  const tier: AccountTier = input.accountTier === "enterprise" ? "enterprise" : "standard";
  const rawTargetKeyHash = input.targetKeyHash?.trim() || "";
  const isTopUp = Boolean(rawTargetKeyHash);

  if (isTopUp) {
    const keys = await listAllKeys();
    const targetKey = keys.find((k) => k.hash === rawTargetKeyHash);
    if (!targetKey) {
      return { ok: false, status: 404, error: "API Key tujuan top-up tidak ditemukan." };
    }
    const emailLower = user.email.toLowerCase();
    const isKeyOwner =
      (targetKey.userId && targetKey.userId === user.id) ||
      (targetKey.userEmail && targetKey.userEmail.toLowerCase() === emailLower);
    if (!isKeyOwner) {
      return { ok: false, status: 403, error: "Anda tidak memiliki akses untuk melakukan top-up ke API Key ini." };
    }
    if (targetKey.status !== "active") {
      return { ok: false, status: 400, error: `API Key berstatus ${targetKey.status} tidak dapat menerima top-up.` };
    }
  }
  const packageName =
    pkg?.name ||
    `${isTopUp ? "Top-Up" : "Deposit"} ${tier === "enterprise" ? "Enterprise B2B" : "Standard"} Rp ${new Intl.NumberFormat("id-ID").format(baseIdr)}`;
  const estPackage = pkg?.estToken || `Saldo Rp ${new Intl.NumberFormat("id-ID").format(baseIdr)} · 1 Key Semua AI`;

  const invoiceId = generateInvoiceId();
  const now = new Date().toISOString();
  // Tambahkan kode unik 3 digit hanya jika user belum melampirkan bukti transfer saat membuat pesanan
  const uniqueCode = !proofCheck.value ? randomInt(101, 1000) : 0;

  const order: Order = {
    id: invoiceId,
    tokenHash: sha256(generateOrderToken()),
    userId: user.id,
    customerName: user.fullName || user.email.split("@")[0] || "Pengguna",
    customerEmail: user.email.toLowerCase(),
    customerPhone: (input.customerPhone || "").trim().slice(0, 20),
    packageId: pkg?.id || (tier === "enterprise" ? "enterprise-b2b" : "standard-portal"),
    packageName,
    estPackage,
    baseIdr,
    feeIdr: uniqueCode,
    totalIdr: baseIdr + uniqueCode,
    methodId: tier === "enterprise" ? "invoice-b2b" : "portal-transfer",
    methodName: (input.methodName || (tier === "enterprise" ? "Invoice B2B / Transfer PT" : "QRIS / Transfer Bank")).trim().slice(0, 50),
    status: "pending",
    createdAt: now,
    emailStatus: "none",
    gatewayProvider: "manual",
    isTopUp,
    targetKeyHash: isTopUp ? input.targetKeyHash?.trim() : undefined,
    adminNotes: input.note?.trim().slice(0, 250) || undefined,
    accountTier: tier,
    companyName: input.companyName?.trim().slice(0, 100) || undefined,
    department: input.department?.trim().slice(0, 60) || undefined,
    requiresTaxInvoice: tier === "enterprise" ? Boolean(input.requiresTaxInvoice) : false,
    npwp: input.npwp?.trim().slice(0, 32) || undefined,
    paymentProofUrl: proofCheck.value,
    paymentProofName: proofCheck.value
      ? (input.paymentProofName || "bukti-transfer.png").trim().slice(0, 120)
      : undefined,
    paymentProofUploadedAt: proofCheck.value ? now : undefined,
    paymentProofUploadedBy: proofCheck.value ? "user" : undefined,
    paymentReference: input.paymentReference?.trim().slice(0, 120) || undefined,
  };

  await mutate((db) => {
    db.orders[order.id] = order;
  });
  await syncOrderToSupabase(order);

  return { ok: true, order };
}

export async function userAttachOrderProof(
  user: UserProfile,
  orderId: string,
  input: {
    paymentProofUrl: string;
    paymentProofName?: string;
    paymentReference?: string;
  }
): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> {
  const proofCheck = validatePaymentProofUrl(input.paymentProofUrl);
  if (!proofCheck.ok) {
    return { ok: false, status: 400, error: proofCheck.error };
  }
  if (!proofCheck.value) {
    return { ok: false, status: 400, error: "File gambar bukti pembayaran wajib diunggah." };
  }

  const allOrders = await listAllOrders();
  const existing = allOrders.find((o) => o.id === orderId);
  if (!existing) {
    return { ok: false, status: 404, error: "Pesanan tidak ditemukan." };
  }

  const isOwner =
    existing.userId === user.id ||
    existing.customerEmail.toLowerCase() === user.email.toLowerCase();
  if (!isOwner) {
    return { ok: false, status: 403, error: "Anda tidak memiliki akses ke pesanan ini." };
  }
  if (existing.status !== "pending") {
    return {
      ok: false,
      status: 409,
      error: `Bukti pembayaran tidak dapat diubah karena pesanan sudah berstatus ${existing.status}.`,
    };
  }

  const now = new Date().toISOString();
  const updated: Order = {
    ...existing,
    paymentProofUrl: proofCheck.value,
    paymentProofName: (input.paymentProofName || "bukti-pembayaran.png").trim().slice(0, 120),
    paymentProofUploadedAt: now,
    paymentProofUploadedBy: "user",
    paymentReference:
      input.paymentReference !== undefined
        ? input.paymentReference.trim().slice(0, 120) || existing.paymentReference
        : existing.paymentReference,
  };

  await mutate((db) => {
    db.orders[updated.id] = updated;
  });
  await syncOrderToSupabase(updated);

  return { ok: true, order: updated };
}

export async function userDismissOrderKeyReveal(
  user: UserProfile,
  orderId: string
): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> {
  const allOrders = await listAllOrders();
  const existing = allOrders.find((o) => o.id === orderId);
  if (!existing) {
    return { ok: false, status: 404, error: "Pesanan tidak ditemukan." };
  }

  const isOwner =
    existing.userId === user.id ||
    existing.customerEmail.toLowerCase() === user.email.toLowerCase();
  if (!isOwner) {
    return { ok: false, status: 403, error: "Anda tidak memiliki akses ke pesanan ini." };
  }

  const updated: Order = {
    ...existing,
    pendingReveal: undefined,
  };

  await mutate((db) => {
    db.orders[updated.id] = updated;
    delete db.orders[updated.id].pendingReveal;
  });
  await syncOrderToSupabase(updated);

  return { ok: true, order: updated };
}
