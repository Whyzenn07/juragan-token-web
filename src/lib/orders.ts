import { paymentMethods, retailPackages } from "@/data/catalog";
import { generateApiKey, generateInvoiceId, generateOrderToken, safeEqualHash, sha256 } from "./keys";
import { mutate, query, type Order } from "./store";
import { sendReceiptEmail } from "./receipt-email";
import {
  confirmOrderAtomicInSupabase,
  consumeOrderRevealAtomicInSupabase,
  fetchKeyFromSupabase,
  fetchOrderFromSupabase,
  getSupabaseConfig,
  syncKeyToSupabase,
  syncOrderToSupabase,
} from "./supabase-sync";
import { createGatewayTransaction, type GatewayTransactionOutput } from "./payment-gateway";

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
);

/**
 * Di serverless (Vercel / Netlify) tiap request bisa mendarat di instance berbeda, jadi Supabase dijadikan
 * sumber kebenaran: order/kunci dimuat ulang dari cloud ke store lokal sebelum dipakai.
 */
async function hydrateOrder(id: string): Promise<void> {
  if (!getSupabaseConfig().isConfigured) return;
  const local = await query((db) => db.orders[id]);
  if (local && !IS_SERVERLESS) return;
  const remote = await fetchOrderFromSupabase(id);
  if (!remote) return;
  await mutate((db) => {
    db.orders[id] = remote;
  });
}

async function hydrateKey(hash: string): Promise<void> {
  if (!getSupabaseConfig().isConfigured) return;
  const local = await query((db) => db.keys[hash]);
  if (local && !IS_SERVERLESS) return;
  const remote = await fetchKeyFromSupabase(hash);
  if (!remote) return;
  await mutate((db) => {
    db.keys[hash] = remote;
  });
}

export const ORDER_TTL_MS = 15 * 60 * 1000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CreateOrderInput = {
  packageId?: string;
  methodId?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  existingApiKey?: string;
  modelName?: string;
  estToken?: string;
};

export type OrderResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

/** Harga selalu dihitung ulang di server dari katalog; angka dari klien tidak dipercaya. */
export async function createOrder(
  input: CreateOrderInput
): Promise<OrderResult<{ invoiceId: string; orderToken: string; totalIdr: number; gateway: GatewayTransactionOutput }>> {
  const customerName = (input.customerName ?? "").trim().slice(0, 80);
  const customerEmail = (input.customerEmail ?? "").trim().slice(0, 120);
  const customerPhone = (input.customerPhone ?? "").trim().slice(0, 20);

  if (!customerName) return { ok: false, status: 400, error: "Nama lengkap wajib diisi." };
  if (!EMAIL_RE.test(customerEmail)) return { ok: false, status: 400, error: "Format email tidak valid. Harap gunakan alamat email aktif yang tepat." };

  const emailDomain = customerEmail.split("@")[1]?.toLowerCase() || "";
  const invalidDomainTypos = ["gmai.com", "gamil.com", "gmial.com", "gmaill.com", "gmal.com", "gemail.com", "yaho.com", "yahooo.com", "yahu.com", "hotmial.com", "hotmaill.com", "outlok.com"];
  if (invalidDomainTypos.includes(emailDomain)) {
    return { ok: false, status: 400, error: `Domain email @${emailDomain} tidak valid. Harap gunakan alamat email aktif yang tepat (misal: @gmail.com) agar kredensial API dapat terkirim.` };
  }

  const pkg = retailPackages.find((p) => p.id === input.packageId);
  if (!pkg) return { ok: false, status: 400, error: "Paket tidak ditemukan." };
  const method = paymentMethods.find((m) => m.id === input.methodId);
  if (!method) return { ok: false, status: 400, error: "Metode pembayaran tidak valid." };

  let targetKeyHash: string | undefined;
  let isTopUp = false;

  if (input.existingApiKey?.trim()) {
    const rawKey = input.existingApiKey.trim();
    if (!rawKey.startsWith("jt-live-") || rawKey.length < 20 || rawKey.length > 80) {
      return { ok: false, status: 400, error: "Format API Key untuk top-up tidak valid (harus diawali 'jt-live-')." };
    }
    targetKeyHash = sha256(rawKey);
    isTopUp = true;

    // Verifikasi keberadaan key di local store atau Supabase
    let keyRecord = await query((db) => db.keys[targetKeyHash!]);
    if (!keyRecord || IS_SERVERLESS) {
      const remote = await fetchKeyFromSupabase(targetKeyHash!);
      if (remote) {
        keyRecord = remote;
        await mutate((db) => {
          db.keys[targetKeyHash!] = remote;
        });
      }
    }
    if (!keyRecord) {
      return { ok: false, status: 404, error: "API Key untuk top-up tidak ditemukan di server Juragan Token." };
    }
  }

  const invoiceId = generateInvoiceId();
  const orderToken = generateOrderToken();
  const estPackage = (input.estToken ?? "").trim() || pkg.estToken;
  const packageName = input.modelName?.trim()
    ? `${pkg.name} (${input.modelName.trim()})`
    : pkg.name;

  const totalIdr = pkg.priceIdr + (method.feeAmount ?? 0);

  // Outbound Plug-and-Play Payment Gateway Adapter (Otomatis aktif jika kredensial diisi di .env)
  const gatewayTx = await createGatewayTransaction({
    invoiceId,
    amountIdr: totalIdr,
    methodId: method.id,
    packageName,
    customerName,
    customerEmail,
    customerPhone,
  });

  const order: Order = {
    id: invoiceId,
    tokenHash: sha256(orderToken),
    customerName,
    customerEmail,
    customerPhone,
    packageId: pkg.id,
    packageName,
    estPackage,
    baseIdr: pkg.priceIdr,
    feeIdr: method.feeAmount ?? 0,
    totalIdr,
    methodId: method.id,
    methodName: method.name,
    status: "pending",
    createdAt: new Date().toISOString(),
    emailStatus: "none",
    targetKeyHash,
    isTopUp,
    gatewayProvider: gatewayTx.provider,
    gatewayReference: gatewayTx.reference,
    paymentUrl: gatewayTx.paymentUrl,
    qrUrl: gatewayTx.qrUrl,
    qrString: gatewayTx.qrString,
    payCode: gatewayTx.payCode,
  };
  await mutate((db) => {
    db.orders[invoiceId] = order;
  });
  // Harus selesai sebelum respons dikirim: di serverless proses dihentikan setelah respons.
  await syncOrderToSupabase(order);
  return { ok: true, value: { invoiceId, orderToken, totalIdr: order.totalIdr, gateway: gatewayTx } };
}

export function tokenMatches(order: Order, token: string | null): boolean {
  if (!token) return false;
  return safeEqualHash(order.tokenHash, sha256(token));
}

export type PublicOrder = {
  invoiceId: string;
  status: Order["status"];
  packageName: string;
  methodName: string;
  totalIdr: number;
  createdAt: string;
  paidAt?: string;
  emailStatus: Order["emailStatus"];
  emailMessage?: string;
  apiKey?: string;
  isTopUp?: boolean;
  keyHash?: string;
  gatewayProvider?: Order["gatewayProvider"];
  paymentUrl?: string;
  qrUrl?: string;
  payCode?: string;
};

function toPublic(order: Order, apiKey?: string): PublicOrder {
  return {
    invoiceId: order.id,
    status: order.status,
    packageName: order.packageName,
    methodName: order.methodName,
    totalIdr: order.totalIdr,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    emailStatus: order.emailStatus,
    emailMessage: order.emailMessage,
    apiKey,
    isTopUp: order.isTopUp,
    keyHash: order.keyHash,
    gatewayProvider: order.gatewayProvider,
    paymentUrl: order.paymentUrl,
    qrUrl: order.qrUrl,
    payCode: order.payCode,
  };
}

export async function readOrder(id: string, token: string | null): Promise<OrderResult<PublicOrder>> {
  await hydrateOrder(id);
  const probe = await query((db) => db.orders[id]);
  if (!probe || !tokenMatches(probe, token)) return { ok: false, status: 404, error: "Order tidak ditemukan." };

  // Jika sudah paid & service_role aktif, coba konsumsi one-time reveal secara atomik di PostgreSQL
  if (probe.status === "paid" && getSupabaseConfig().isServiceRole) {
    const atomicReveal = await consumeOrderRevealAtomicInSupabase(id);
    if (atomicReveal) {
      let latestSnapshot = probe;
      if (atomicReveal.revealed) {
        latestSnapshot = await mutate((db) => {
          const order = db.orders[id];
          if (order) {
            delete order.pendingReveal;
            return { ...order };
          }
          return { ...probe, pendingReveal: undefined };
        });
      }
      return {
        ok: true,
        value: toPublic(latestSnapshot, atomicReveal.revealed ? (atomicReveal.apiKey ?? undefined) : undefined),
      };
    }
  }

  const result = await mutate((db) => {
    const order = db.orders[id];
    let newlyExpired = false;
    if (order.status === "pending" && Date.now() - Date.parse(order.createdAt) > ORDER_TTL_MS) {
      order.status = "expired";
      newlyExpired = true;
    }
    let apiKey: string | undefined;
    let revealed = false;
    if (order.status === "paid" && order.pendingReveal) {
      apiKey = order.pendingReveal;
      delete order.pendingReveal;
      revealed = true;
    }
    return { ok: true as const, value: toPublic(order, apiKey), revealed, newlyExpired, snapshot: { ...order } };
  });
  // Kunci hanya boleh diambil sekali atau jika baru saja expired: sinkronkan juga ke cloud.
  if (result.revealed || result.newlyExpired) await syncOrderToSupabase(result.snapshot);
  return { ok: true, value: result.value };
}

export async function expireOrder(id: string): Promise<boolean> {
  await hydrateOrder(id);
  const updated = await mutate((db) => {
    const o = db.orders[id];
    if (o && o.status === "pending") {
      o.status = "expired";
      return { ...o };
    }
    return null;
  });
  if (updated) {
    await syncOrderToSupabase(updated);
    return true;
  }
  return false;
}

/** Idempoten: memanggil dua kali tidak menerbitkan kunci kedua. */
export async function confirmOrder(id: string): Promise<OrderResult<PublicOrder>> {
  await hydrateOrder(id);
  const pre = await query((db) => db.orders[id]);
  if (pre?.isTopUp && pre.targetKeyHash) await hydrateKey(pre.targetKeyHash);

  // Jalur 1: Eksekusi atomik di PostgreSQL (anti-race-condition lintas instance serverless)
  if (pre && getSupabaseConfig().isConfigured && getSupabaseConfig().isServiceRole) {
    const candidateApiKey = pre.isTopUp ? undefined : generateApiKey();
    const candidateHash = candidateApiKey ? sha256(candidateApiKey) : undefined;
    const atomic = await confirmOrderAtomicInSupabase({
      orderId: id,
      newKeyHash: candidateHash,
      newKeyLast4: candidateApiKey?.slice(-4),
      newKeyPlaintext: candidateApiKey,
      ownerUserId: pre.userId,
      checkExpiry: true,
      ttlSeconds: Math.floor(ORDER_TTL_MS / 1000),
    });

    if (atomic) {
      if (atomic.resultCode === "not_found") {
        return { ok: false, status: 404, error: "Order tidak ditemukan." };
      }
      if (atomic.resultCode === "expired") {
        await mutate((db) => {
          if (db.orders[id]) db.orders[id].status = "expired";
        });
        return { ok: false, status: 410, error: "Order sudah kedaluwarsa." };
      }
      if (atomic.resultCode === "target_key_not_found") {
        return { ok: false, status: 404, error: "API Key untuk top-up tidak ditemukan di server Juragan Token." };
      }
      if (atomic.resultCode === "target_key_inactive") {
        return { ok: false, status: 400, error: "API Key target tidak aktif untuk top-up." };
      }
      if (atomic.resultCode === "already_paid") {
        const latestRemote = await fetchOrderFromSupabase(id);
        if (latestRemote) {
          await mutate((db) => {
            db.orders[id] = latestRemote;
          });
          return { ok: true, value: toPublic(latestRemote) };
        }
        return { ok: true, value: toPublic(pre) };
      }
      if (atomic.resultCode === "claimed") {
        const [latestOrder, latestKey] = await Promise.all([
          fetchOrderFromSupabase(id),
          atomic.keyHash ? fetchKeyFromSupabase(atomic.keyHash) : Promise.resolve(null),
        ]);
        const claimedOrder: Order = latestOrder ?? {
          ...pre,
          status: "paid",
          paidAt: atomic.paidAt || new Date().toISOString(),
          keyHash: atomic.keyHash || pre.keyHash,
          pendingReveal: candidateApiKey ?? pre.pendingReveal,
        };
        await mutate((db) => {
          db.orders[id] = claimedOrder;
          if (latestKey) {
            db.keys[latestKey.hash] = latestKey;
          } else if (claimedOrder.keyHash && !claimedOrder.isTopUp && candidateApiKey) {
            db.keys[claimedOrder.keyHash] = {
              hash: claimedOrder.keyHash,
              last4: candidateApiKey.slice(-4),
              orderId: claimedOrder.id,
              planName: claimedOrder.packageName,
              estPackage: claimedOrder.estPackage,
              balanceIdr: claimedOrder.baseIdr,
              createdAt: claimedOrder.paidAt || new Date().toISOString(),
              status: "active",
            };
          }
        });

        if (candidateApiKey || claimedOrder.isTopUp) {
          let emailStatus: Order["emailStatus"] = "error";
          let emailMessage: string | undefined;
          try {
            const result = await sendReceiptEmail({
              customerName: claimedOrder.customerName,
              customerEmail: claimedOrder.customerEmail,
              packageName: claimedOrder.packageName,
              priceIdr: claimedOrder.totalIdr,
              paymentMethod: claimedOrder.methodName,
              apiKey: candidateApiKey || (claimedOrder.targetKeyHash ? "jt-live-•••••••• (Kunci Tetap)" : ""),
              invoiceId: claimedOrder.id,
              isTopUp: claimedOrder.isTopUp,
            });
            emailStatus = result.status;
            emailMessage = result.message;
          } catch (err) {
            emailMessage = err instanceof Error ? err.message : "Gagal mengirim email.";
            console.error("[EMAIL ERROR]", emailMessage);
          }
          const updatedEmailOrder = await mutate((db) => {
            const o = db.orders[id];
            if (o) {
              o.emailStatus = emailStatus;
              o.emailMessage = emailMessage;
              return { ...o };
            }
            return { ...claimedOrder, emailStatus, emailMessage };
          });
          await syncOrderToSupabase(updatedEmailOrder);
          return { ok: true, value: toPublic(updatedEmailOrder) };
        }

        return { ok: true, value: toPublic(claimedOrder) };
      }
    }
  }

  // Jalur 2: Fallback Local Store / saat RPC belum dideploy di Supabase
  const issued = await mutate((db): OrderResult<{ order: Order; apiKey?: string }> => {
    const order = db.orders[id];
    if (!order) return { ok: false, status: 404, error: "Order tidak ditemukan." };
    if (order.status === "paid") return { ok: true, value: { order } };
    if (order.status === "expired" || Date.now() - Date.parse(order.createdAt) > ORDER_TTL_MS) {
      order.status = "expired";
      return { ok: false, status: 410, error: "Order sudah kedaluwarsa." };
    }

    if (order.isTopUp && order.targetKeyHash) {
      const hash = order.targetKeyHash;
      let existingKey = db.keys[hash];
      if (existingKey) {
        existingKey.balanceIdr += order.baseIdr;
        existingKey.planName = order.packageName;
        existingKey.estPackage = order.estPackage;
      } else {
        existingKey = {
          hash,
          last4: "xxxx",
          orderId: order.id,
          planName: order.packageName,
          estPackage: order.estPackage,
          balanceIdr: order.baseIdr,
          createdAt: new Date().toISOString(),
          status: "active",
        };
        db.keys[hash] = existingKey;
      }
      order.status = "paid";
      order.paidAt = new Date().toISOString();
      order.keyHash = hash;
      return { ok: true, value: { order } };
    }

    const apiKey = generateApiKey();
    const hash = sha256(apiKey);
    db.keys[hash] = {
      hash,
      last4: apiKey.slice(-4),
      orderId: order.id,
      planName: order.packageName,
      estPackage: order.estPackage,
      balanceIdr: order.baseIdr,
      createdAt: new Date().toISOString(),
      status: "active",
    };
    order.status = "paid";
    order.paidAt = new Date().toISOString();
    order.keyHash = hash;
    order.pendingReveal = apiKey;
    return { ok: true, value: { order, apiKey } };
  });

  if (!issued.ok) {
    if (issued.status === 410) {
      const expiredSnap = await query((db) => db.orders[id]);
      if (expiredSnap) await syncOrderToSupabase(expiredSnap);
    }
    return issued;
  }
  const { order, apiKey } = issued.value;

  // Email dikirim saat konfirmasi sukses (baik kunci baru maupun top-up)
  if (apiKey || order.isTopUp) {
    let emailStatus: Order["emailStatus"] = "error";
    let emailMessage: string | undefined;
    try {
      const result = await sendReceiptEmail({
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        packageName: order.packageName,
        priceIdr: order.totalIdr,
        paymentMethod: order.methodName,
        apiKey: apiKey || (order.targetKeyHash ? "jt-live-•••••••• (Kunci Tetap)" : ""),
        invoiceId: order.id,
        isTopUp: order.isTopUp,
      });
      emailStatus = result.status;
      emailMessage = result.message;
    } catch (err) {
      emailMessage = err instanceof Error ? err.message : "Gagal mengirim email.";
      console.error("[EMAIL ERROR]", emailMessage);
    }
    await mutate((db) => {
      const o = db.orders[id];
      if (o) {
        o.emailStatus = emailStatus;
        o.emailMessage = emailMessage;
      }
    });
  }

  const fresh = await query((db) => db.orders[id]);
  const freshKey = order.keyHash ? await query((db) => db.keys[order.keyHash!]) : undefined;
  // Order lebih dulu agar foreign key keys.order_id terpenuhi; wajib await agar tidak terputus di serverless.
  if (fresh) await syncOrderToSupabase(fresh);
  if (freshKey) await syncKeyToSupabase(freshKey);

  return { ok: true, value: toPublic(fresh ?? order) };
}
