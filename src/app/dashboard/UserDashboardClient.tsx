"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Order, UsageLog, UserProfile } from "@/lib/store";
import type { EnrichedKey } from "@/lib/admin-service";
import {
  DEFAULT_TESTING_PAYMENT_CHANNELS,
  resolveChannelForMethod,
  type PaymentChannelOption,
} from "@/lib/payment-channels";
import { GATEWAY_BASE_URL, GATEWAY_ORIGIN, modelsCatalog } from "@/data/catalog";
import { ProofUploadDropzone } from "@/components/portal/ProofUploadDropzone";
import { InvoiceDocument } from "@/components/portal/InvoiceDocument";
import { KeyQuickStartWorkbench } from "@/components/portal/KeyQuickStartWorkbench";
import { Icon } from "@/components/ui/Icon";
import { DashboardPageSkeleton, MicroSpinner } from "@/components/ui/LoadingPrimitives";
import { LogoutConfirmModal } from "@/components/ui/LogoutConfirmModal";

const POPULAR_MODEL_IDS = [
  "claude-fable-5-2",
  "claude-opus-5-5",
  "claude-sonnet-5-5",
  "gpt-6.2-astra",
  "gpt-6.1-sol",
  "gemini-4-carbon",
  "gemini-3.8-flash",
  "deepseek-v4.1-flash",
  "kimi-k3",
  "qwen3-coder-3.8-27b",
];

const POPULAR_MODELS = POPULAR_MODEL_IDS.map((id) =>
  modelsCatalog.find((m) => m.id === id)
).filter((m): m is (typeof modelsCatalog)[number] => Boolean(m));

const OTHER_MODELS = modelsCatalog.filter((m) => !POPULAR_MODEL_IDS.includes(m.id));

const formatModelNote = (modelId: string) => {
  if (!modelId) return "";
  const found = modelsCatalog.find((m) => m.id === modelId);
  return found
    ? `Aktivasi model ${found.name} (${found.id}) & Universal AI Gateway`
    : `Aktivasi model ${modelId} & Universal AI Gateway`;
};

const extractModelIdFromNote = (noteText?: string) => {
  if (!noteText) return "claude-opus-5-5";
  const match = noteText.match(/\(([a-z0-9._-]+)\)/i);
  if (match) {
    const found = modelsCatalog.find((m) => m.id === match[1]);
    if (found) return found.id;
  }
  return "claude-opus-5-5";
};

function PaymentDestinationBox({
  channels,
  methodName,
  amountIdr,
  copiedTag,
  onCopy,
  includeUniqueHint,
}: {
  channels: PaymentChannelOption[];
  methodName: string;
  amountIdr: number;
  copiedTag: string | null;
  onCopy: (tag: string, value: string) => void;
  includeUniqueHint?: boolean;
}) {
  const [selectedVaId, setSelectedVaId] = useState("");
  const [qrisZoomOpen, setQrisZoomOpen] = useState(false);

  const dest = resolveChannelForMethod(channels, methodName);
  const safeAmount = Math.max(0, Math.round(amountIdr || 0));
  const vaList = dest.vaOptions ?? [];
  const activeVa = vaList.find((v) => v.id === selectedVaId) ?? vaList[0];

  const displayedCodeLabel = activeVa ? `${activeVa.bank} · No. Tujuan` : dest.codeLabel;
  const displayedCodeValue = activeVa ? activeVa.vaNumber : dest.codeValue;
  const displayedHint = activeVa ? activeVa.note : dest.hint;

  return (
    <div className="usr-pay-dest-card" role="region" aria-label="Tujuan Pembayaran">
      <div className={`usr-pay-dest-top ${dest.isQris && dest.qrisImageUrl ? "is-qris" : ""}`}>
        {dest.isQris && dest.qrisImageUrl && (
          <div className="usr-qris-real-box">
            <button
              type="button"
              className="usr-qris-thumb-btn"
              onClick={() => setQrisZoomOpen(true)}
              aria-label="Perbesar kode QRIS"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={dest.qrisImageUrl}
                alt={`QRIS Pembayaran a.n ${dest.beneficiary}`}
                className="usr-qris-img"
              />
            </button>
            <div className="usr-qris-actions">
              <button
                type="button"
                className="usr-mini-copy-btn"
                onClick={() => setQrisZoomOpen(true)}
              >
                Perbesar
              </button>
              <a
                href={dest.qrisImageUrl}
                download="QRIS-JuraganToken.jpg"
                className="usr-mini-copy-btn"
                style={{ textDecoration: "none" }}
              >
                Unduh
              </a>
            </div>
          </div>
        )}
        <div className="usr-pay-dest-head">
          <span className="usr-pay-dest-kicker">
            {dest.accountMode === "official"
              ? "Tujuan Pembayaran Resmi"
              : "Metode Pembayaran Terverifikasi"}
          </span>
          <strong>{dest.title}</strong>
          <small>{dest.channel}</small>
        </div>
      </div>

      {vaList.length > 0 && (
        <div className="usr-va-tabs" role="tablist" aria-label="Pilih bank tujuan Virtual Account">
          {vaList.map((va) => {
            const isSelected = activeVa?.id === va.id;
            return (
              <button
                key={va.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`usr-va-tab ${isSelected ? "is-active" : ""}`}
                onClick={() => setSelectedVaId(va.id)}
              >
                {va.bank}
              </button>
            );
          })}
        </div>
      )}

      <div className="usr-pay-dest-grid">
        <div className="usr-pay-dest-item">
          <span className="usr-pay-item-label">Atas Nama</span>
          <strong className="usr-pay-item-val">{dest.beneficiary}</strong>
        </div>

        <div className="usr-pay-dest-item">
          <span className="usr-pay-item-label">{displayedCodeLabel}</span>
          <div className="usr-pay-copy-inline">
            <code className="usr-pay-code">{displayedCodeValue}</code>
            <button
              type="button"
              className={`usr-mini-copy-btn ${copiedTag === "pay-code" ? "is-copied" : ""}`}
              onClick={() => onCopy("pay-code", displayedCodeValue)}
            >
              {copiedTag === "pay-code" ? "Tersalin ✓" : "Salin"}
            </button>
          </div>
        </div>

        <div className="usr-pay-dest-item">
          <span className="usr-pay-item-label">
            {includeUniqueHint ? "Nominal Estimasi (+Kode Unik di Invoice)" : "Nominal Transfer Tepat"}
          </span>
          <div className="usr-pay-copy-inline">
            <strong className="usr-pay-amount">{formatIdr(safeAmount)}</strong>
            <button
              type="button"
              className={`usr-mini-copy-btn ${copiedTag === "pay-amount" ? "is-copied" : ""}`}
              onClick={() => onCopy("pay-amount", String(safeAmount))}
            >
              {copiedTag === "pay-amount" ? "Tersalin ✓" : "Salin"}
            </button>
          </div>
        </div>
      </div>

      <div className="usr-pay-dest-foot">
        <p className="usr-pay-dest-hint">{displayedHint}</p>
      </div>

      {qrisZoomOpen && dest.qrisImageUrl && (
        <div
          className="usr-qris-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau QRIS Pembayaran"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQrisZoomOpen(false);
          }}
        >
          <div className="usr-qris-lightbox-card">
            <div className="jt-modal-head" style={{ marginBottom: "10px" }}>
              <h3>QRIS a.n {dest.beneficiary}</h3>
              <button
                type="button"
                className="jt-modal-close"
                onClick={() => setQrisZoomOpen(false)}
                aria-label="Tutup pratinjau QRIS"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dest.qrisImageUrl}
              alt={`QRIS Pembayaran a.n ${dest.beneficiary}`}
              className="usr-qris-lightbox-img"
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", marginTop: "12px" }}>
              <strong className="usr-pay-amount">{formatIdr(safeAmount)}</strong>
              <a
                href={dest.qrisImageUrl}
                download="QRIS-JuraganToken.jpg"
                className="jt-btn-secondary-clean"
                style={{ textDecoration: "none" }}
              >
                Unduh Gambar QRIS
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function QuickStartIntegrationPanel({
  scopeId,
  apiKeyText,
  modelId,
  onModelChange,
  copiedTag,
  onCopy,
}: {
  scopeId: string;
  apiKeyText: string;
  modelId: string;
  onModelChange: (nextModelId: string) => void;
  copiedTag: string | null;
  onCopy: (tag: string, value: string) => void;
}) {
  const selected = modelsCatalog.find((m) => m.id === modelId) ?? modelsCatalog[0];
  const supportsAnthropic = selected?.endpoints.includes("anthropic");
  const cliSnippet = supportsAnthropic
    ? `ANTHROPIC_BASE_URL=${GATEWAY_ORIGIN} ANTHROPIC_API_KEY=${apiKeyText} claude --model ${modelId}`
    : `curl ${GATEWAY_BASE_URL}/chat/completions -H "Authorization: Bearer ${apiKeyText}" -d '{"model":"${modelId}","messages":[{"role":"user","content":"Halo"}]}'`;

  return (
    <div className="usr-guide-panel">
      <div className="usr-guide-model-row">
        <label htmlFor={`guide-model-${scopeId}`}>Pilih Model Target (Semua Model Aktif di 1 Key Ini):</label>
        <select
          id={`guide-model-${scopeId}`}
          className="jt-select"
          value={modelId}
          onChange={(e) => onModelChange(e.target.value)}
        >
          <optgroup label="Model Populer">
            {POPULAR_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.id})
              </option>
            ))}
          </optgroup>
          <optgroup label="Seluruh Model Katalog">
            {OTHER_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.id})
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      <div className="usr-guide-fields">
        <div className="usr-guide-field">
          <span className="usr-guide-label">1. Base URL (Cursor / Chatbox / OpenAI SDK)</span>
          <div className="usr-guide-code-row">
            <code>{GATEWAY_BASE_URL}</code>
            <button
              type="button"
              className="usr-mini-copy-btn"
              onClick={() => onCopy(`${scopeId}-url`, GATEWAY_BASE_URL)}
            >
              {copiedTag === `${scopeId}-url` ? "Tersalin" : "Salin URL"}
            </button>
          </div>
        </div>

        <div className="usr-guide-field">
          <span className="usr-guide-label">2. Model ID</span>
          <div className="usr-guide-code-row">
            <code>{modelId}</code>
            <button
              type="button"
              className="usr-mini-copy-btn"
              onClick={() => onCopy(`${scopeId}-model`, modelId)}
            >
              {copiedTag === `${scopeId}-model` ? "Tersalin" : "Salin Model"}
            </button>
          </div>
        </div>

        <div className="usr-guide-field">
          <span className="usr-guide-label">
            3. {supportsAnthropic ? "Perintah Terminal (Claude Code CLI)" : "Contoh Request API"}
          </span>
          <div className="usr-guide-code-row">
            <code className="is-wrap">{cliSnippet}</code>
            <button
              type="button"
              className="usr-mini-copy-btn"
              onClick={() => onCopy(`${scopeId}-cli`, cliSnippet)}
            >
              {copiedTag === `${scopeId}-cli` ? "Tersalin" : "Salin"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type DashboardData = {
  user: UserProfile;
  stats: {
    activeKeysCount: number;
    totalKeysCount: number;
    totalBalanceIdr: number;
    totalOrdersCount: number;
    pendingOrdersCount: number;
    totalApiRequests?: number;
    totalTokensUsed?: number;
    totalUsageCostIdr?: number;
  };
  keys: EnrichedKey[];
  orders: Order[];
  usageLogs: UsageLog[];
};

const formatIdr = (val: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(val || 0);

const formatDate = (iso?: string) => {
  if (!iso) return "-";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

const getUserInitials = (fullName?: string) => {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

export function UserDashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<"overview" | "keys" | "usage" | "orders">("overview");
  const [scrolled, setScrolled] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const [usageKeyFilter, setUsageKeyFilter] = useState<string>("all");
  const [keyActionConfirm, setKeyActionConfirm] = useState<{
    key: EnrichedKey;
    action: "rotate" | "revoke";
  } | null>(null);
  const [keyActionLoading, setKeyActionLoading] = useState(false);
  const [rotatedResult, setRotatedResult] = useState<{
    oldMasked: string;
    newMasked: string;
    plaintextKey: string;
    balanceIdr: number;
  } | null>(null);

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [avatarImgError, setAvatarImgError] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileTab, setProfileTab] = useState<"profile" | "password">("profile");
  const [profileFeedback, setProfileFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [profileFullName, setProfileFullName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [orderOpen, setOrderOpen] = useState(false);
  const [targetModelId, setTargetModelId] = useState("");
  const [accountTier, setAccountTier] = useState<"standard" | "enterprise">("standard");
  const [targetKeyHash, setTargetKeyHash] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [department, setDepartment] = useState("");
  const [requiresTaxInvoice, setRequiresTaxInvoice] = useState(false);
  const [npwp, setNpwp] = useState("");
  const [amount, setAmount] = useState("50000");
  const [paymentChannels, setPaymentChannels] = useState<PaymentChannelOption[]>(
    DEFAULT_TESTING_PAYMENT_CHANNELS
  );
  const [methodName, setMethodName] = useState("QRIS Instan");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [proofUrl, setProofUrl] = useState<string | undefined>(undefined);
  const [proofName, setProofName] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [dismissingOrderId, setDismissingOrderId] = useState<string | null>(null);
  const [guideKey, setGuideKey] = useState<EnrichedKey | null>(null);
  const [guideModelId, setGuideModelId] = useState("claude-opus-5-5");

  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);
  const [modalProofUrl, setModalProofUrl] = useState<string | undefined>(undefined);
  const [modalProofName, setModalProofName] = useState<string | undefined>(undefined);
  const [modalRef, setModalRef] = useState("");
  const [savingProof, setSavingProof] = useState(false);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  const handleCopy = useCallback(
    async (tag: string, value: string, toastMessage?: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedTag(tag);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedTag(null);
          copyTimerRef.current = null;
        }, 2000);
        if (toastMessage) {
          showToast("success", toastMessage);
        }
      } catch {
        showToast("error", "Gagal menyalin ke clipboard.");
      }
    },
    [showToast]
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const loadData = useCallback(
    async (opts?: { manual?: boolean }) => {
      if (opts?.manual) {
        setRefreshing(true);
      }
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const res = await fetch(`/api/user/dashboard?_ts=${Date.now()}`, {
            cache: "no-store",
            credentials: "same-origin",
          });
          if (res.status === 401) {
            if (attempt === 0) {
              const refreshRes = await fetch("/api/auth/refresh", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
              }).catch(() => null);
              if (refreshRes?.ok) continue;
            }
            window.location.replace("/login?next=/dashboard");
            return;
          }
          if (!res.ok) {
            throw new Error("Gagal memuat portal akun.");
          }
          const json = await res.json();
          if (json.success) {
            setData(json);
            setProfileFullName((prev) => prev || json.user?.fullName || "");
            if (opts?.manual) {
              showToast("success", "Data portal akun berhasil diperbarui.");
            }
          } else {
            showToast("error", json.error || "Gagal memuat ulang data portal akun.");
          }
          return;
        }
      } catch {
        showToast("error", "Gagal memuat ulang data portal akun.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const orderParam = params.get("order");
      const modelParam = params.get("model")?.trim() || "";
      const tierParam = params.get("tier")?.trim() || "";

      if (modelParam) {
        const matched = modelsCatalog.find((m) => m.id === modelParam);
        const resolvedId = matched ? matched.id : modelParam;
        setTargetModelId(resolvedId);
        setNote(formatModelNote(resolvedId));
        setOrderOpen(true);
      }

      if (tierParam === "enterprise") {
        setAccountTier("enterprise");
        setAmount("500000");
        setOrderOpen(true);
      } else if (tierParam === "standard") {
        setAccountTier("standard");
        setMethodName("QRIS Instan");
        setAmount("50000");
        setOrderOpen(true);
      }

      if (orderParam === "1") {
        setOrderOpen(true);
      }

      if (orderParam || modelParam || tierParam) {
        window.history.replaceState({}, "", "/dashboard");
      }

      fetch("/api/payment/channels", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((chJson) => {
          if (chJson?.success && Array.isArray(chJson.channels) && chJson.channels.length > 0) {
            const loadedChannels = chJson.channels as PaymentChannelOption[];
            setPaymentChannels(loadedChannels);
            setMethodName((prev) => {
              if (
                tierParam === "enterprise" &&
                loadedChannels.some((c) => c.methodName === "Invoice B2B & Transfer PT (IDR)")
              ) {
                return "Invoice B2B & Transfer PT (IDR)";
              }
              return loadedChannels.some((c) => c.methodName === prev)
                ? prev
                : loadedChannels[0].methodName;
            });
          }
        })
        .catch(() => undefined);

      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (profileMenuOpen) setProfileMenuOpen(false);
        else if (profileModalOpen) setProfileModalOpen(false);
        else if (keyActionConfirm && !keyActionLoading) setKeyActionConfirm(null);
        else if (guideKey) setGuideKey(null);
        else if (inspectOrderId) setInspectOrderId(null);
        else if (orderOpen) setOrderOpen(false);
        else if (mobileNavOpen) setMobileNavOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        profileMenuOpen &&
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, [
    profileMenuOpen,
    profileModalOpen,
    keyActionConfirm,
    keyActionLoading,
    guideKey,
    inspectOrderId,
    orderOpen,
    mobileNavOpen,
  ]);

  const scrollToSection = (section: "overview" | "keys" | "usage" | "orders") => {
    setActiveNav(section);
    setMobileNavOpen(false);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (section === "overview") {
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      return;
    }
    const idMap = {
      keys: "portal-keys",
      usage: "portal-usage",
      orders: "portal-orders",
    };
    const el = document.getElementById(idMap[section]);
    if (!el) return;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  const openProfileModal = (tab: "profile" | "password") => {
    setProfileTab(tab);
    setProfileFullName(data?.user.fullName || "");
    setProfileFeedback(null);
    setProfileMenuOpen(false);
    setMobileNavOpen(false);
    setProfileModalOpen(true);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      }).catch(() => undefined);
    } finally {
      window.location.replace("/");
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const effectiveNote = note.trim() || (targetModelId ? formatModelNote(targetModelId) : "");
      const res = await fetch("/api/user/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseIdr: Number(amount),
          methodName,
          customerPhone: phone,
          note: effectiveNote,
          accountTier,
          companyName: accountTier === "enterprise" ? companyName : undefined,
          department: accountTier === "enterprise" ? department : undefined,
          requiresTaxInvoice: accountTier === "enterprise" ? requiresTaxInvoice : false,
          npwp: accountTier === "enterprise" && requiresTaxInvoice ? npwp : undefined,
          targetKeyHash: targetKeyHash || undefined,
          paymentProofUrl: proofUrl,
          paymentProofName: proofName,
          paymentReference: paymentRef,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast("error", json.error || "Gagal membuat permintaan pesanan.");
        return;
      }
      const createdWithoutProof = !proofUrl;
      setOrderOpen(false);
      setNote("");
      setPaymentRef("");
      setProofUrl(undefined);
      setProofName(undefined);
      await loadData();
      if (createdWithoutProof && json.order?.id) {
        showToast(
          "success",
          `Pesanan ${json.order.id} dibuat! Transfer sesuai nominal tepat (termasuk kode unik) lalu unggah bukti SS.`
        );
        setInspectOrderId(json.order.id);
      } else {
        showToast(
          "success",
          `Pesanan ${json.order.id} berhasil diajukan dan masuk ke antrean verifikasi Admin.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismissReveal = async (orderId: string) => {
    setDismissingOrderId(orderId);
    try {
      const res = await fetch("/api/user/dashboard", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "dismiss_reveal",
          orderId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast("error", json.error || "Gagal mengonfirmasi penyimpanan API Key.");
        return;
      }
      showToast("success", "API Key telah dikonfirmasi tersimpan dan disembunyikan demi keamanan.");
      await loadData();
    } finally {
      setDismissingOrderId(null);
    }
  };

  const inspectedOrder = inspectOrderId
    ? data?.orders.find((o) => o.id === inspectOrderId) ?? null
    : null;

  const openOrderModal = (ord: Order) => {
    setInspectOrderId(ord.id);
    setModalProofUrl(ord.paymentProofUrl);
    setModalProofName(ord.paymentProofName);
    setModalRef(ord.paymentReference || "");
  };

  const handleUploadExistingProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedOrder || !modalProofUrl) return;
    setSavingProof(true);
    try {
      const res = await fetch("/api/user/dashboard", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: inspectedOrder.id,
          paymentProofUrl: modalProofUrl,
          paymentProofName: modalProofName,
          paymentReference: modalRef,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast("error", json.error || "Gagal mengunggah bukti pembayaran.");
        return;
      }
      showToast(
        "success",
        `Bukti transaksi untuk ${inspectedOrder.id} berhasil dikirim ke Admin.`
      );
      await loadData();
    } finally {
      setSavingProof(false);
    }
  };

  const handleExecuteKeyAction = async () => {
    if (!keyActionConfirm || keyActionLoading) return;
    setKeyActionLoading(true);
    try {
      const res = await fetch("/api/user/keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hash: keyActionConfirm.key.hash,
          action: keyActionConfirm.action,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast("error", json.error || "Gagal memproses API Key.");
        return;
      }
      if (keyActionConfirm.action === "rotate" && json.rotatedPlaintextKey) {
        setRotatedResult({
          oldMasked: keyActionConfirm.key.maskedKey,
          newMasked: `jt-live-••••${String(json.rotatedPlaintextKey).slice(-4)}`,
          plaintextKey: String(json.rotatedPlaintextKey),
          balanceIdr: Number(json.newKey?.balanceIdr ?? keyActionConfirm.key.balanceIdr),
        });
        showToast("success", "API Key berhasil dirotasi. Salin dan simpan kunci baru Anda.");
      } else {
        showToast("success", `API Key ${keyActionConfirm.key.maskedKey} berhasil dicabut (revoked).`);
      }
      setKeyActionConfirm(null);
      await loadData();
    } catch {
      showToast("error", "Gangguan koneksi saat memproses API Key.");
    } finally {
      setKeyActionLoading(false);
    }
  };

  const patchProfileWithRefresh = async (payload: Record<string, unknown>) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401 && attempt === 0) {
        const refreshRes = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        }).catch(() => null);
        if (refreshRes?.ok) continue;
      }
      return res;
    }
    return fetch("/api/user/profile", {
      method: "PATCH",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    const trimmed = profileFullName.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setProfileFeedback({
        type: "error",
        text: "Nama lengkap wajib diisi (minimal 2 dan maksimal 80 karakter).",
      });
      return;
    }
    setProfileFeedback(null);
    setSavingProfile(true);
    try {
      const res = await patchProfileWithRefresh({
        action: "update_profile",
        fullName: trimmed,
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.replace("/login?next=/dashboard");
        return;
      }
      if (!res.ok || !json.success) {
        const msg = json.error || "Gagal memperbarui nama profil.";
        setProfileFeedback({ type: "error", text: msg });
        showToast("error", msg);
        return;
      }
      const nextName = json.user?.fullName || trimmed;
      setProfileFullName(nextName);
      setData((prev) => (prev ? { ...prev, user: { ...prev.user, fullName: nextName } } : prev));
      const msg = json.message || "Nama lengkap berhasil diperbarui.";
      setProfileFeedback({ type: "success", text: msg });
      showToast("success", msg);
      await loadData();
    } catch {
      const msg = "Gagal menyimpan pembaruan profil. Periksa koneksi Anda.";
      setProfileFeedback({ type: "error", text: msg });
      showToast("error", msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    if (newPassword.length < 8) {
      setProfileFeedback({
        type: "error",
        text: "Kata sandi baru minimal harus 8 karakter.",
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setProfileFeedback({
        type: "error",
        text: "Konfirmasi kata sandi baru tidak cocok.",
      });
      return;
    }
    setProfileFeedback(null);
    setSavingPassword(true);
    try {
      const res = await patchProfileWithRefresh({
        action: "change_password",
        currentPassword,
        newPassword,
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401 && !json.error) {
        window.location.replace("/login?next=/dashboard");
        return;
      }
      if (!res.ok || !json.success) {
        const msg = json.error || "Gagal memperbarui kata sandi.";
        setProfileFeedback({ type: "error", text: msg });
        showToast("error", msg);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      const msg = json.message || "Kata sandi akun berhasil diperbarui.";
      setProfileFeedback({ type: "success", text: msg });
      showToast("success", msg);
    } catch {
      const msg = "Gagal memperbarui kata sandi akun.";
      setProfileFeedback({ type: "error", text: msg });
      showToast("error", msg);
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading || !data) {
    return <DashboardPageSkeleton />;
  }

  const userInitials = getUserInitials(data.user.fullName);
  const liveModalInitials = getUserInitials(profileFullName || data.user.fullName);
  const firstDisplayName = (data.user.fullName || "Pengguna").trim().split(/\s+/)[0] || "Pengguna";
  const showAvatarPhoto = Boolean(data.user.avatarUrl) && !avatarImgError;
  const filteredUsageLogs =
    usageKeyFilter === "all"
      ? data.usageLogs ?? []
      : (data.usageLogs ?? []).filter((log) => log.keyHash === usageKeyFilter);
  const filteredTotalTokens = filteredUsageLogs.reduce((acc, l) => acc + (l.totalTokens || 0), 0);
  const filteredTotalCostIdr = filteredUsageLogs.reduce((acc, l) => acc + (l.costIdr || 0), 0);

  return (
    <div>
      <div className={`usr-nav-wrap ${scrolled ? "is-scrolled" : ""}`}>
        <header className="usr-navbar">
          <div className="usr-nav-brand-group">
            <Link href="/" className="usr-nav-brand" aria-label="Juragantoken Beranda">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo-mark.png" alt="" width={26} height={22} />
              <span className="usr-nav-brand-text">
                juragan<span>token.</span>
              </span>
            </Link>
            <span className="usr-nav-sep" aria-hidden="true" />
            <span className="usr-portal-chip">Portal</span>
          </div>

          <nav className="usr-nav-center" aria-label="Navigasi Portal">
            <div className="usr-nav-track">
              <button
                type="button"
                className={`usr-nav-pill ${activeNav === "overview" ? "is-active" : ""}`}
                onClick={() => scrollToSection("overview")}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
                <span>Ringkasan</span>
              </button>
              <button
                type="button"
                className={`usr-nav-pill ${activeNav === "keys" ? "is-active" : ""}`}
                onClick={() => scrollToSection("keys")}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                </svg>
                <span>API Key</span>
              </button>
              <button
                type="button"
                className={`usr-nav-pill ${activeNav === "usage" ? "is-active" : ""}`}
                onClick={() => scrollToSection("usage")}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
                <span>Pemakaian</span>
              </button>
              <button
                type="button"
                className={`usr-nav-pill ${activeNav === "orders" ? "is-active" : ""}`}
                onClick={() => scrollToSection("orders")}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3Z" />
                  <path d="M9 8h6M9 12h6M9 16h4" />
                </svg>
                <span>Pesanan</span>
              </button>
            </div>
          </nav>

          <div className="usr-nav-right">
            {data.user.role === "admin" && (
              <Link href="/admin" prefetch={false} className="usr-nav-admin-pill">
                Admin Panel
              </Link>
            )}
            <Link href="/docs" className="usr-nav-util">
              Panduan API
            </Link>
            <Link href="/" className="usr-nav-util">
              Beranda
            </Link>
            <span className="usr-nav-sep is-desktop-only" aria-hidden="true" />
            <div className="usr-profile-menu-wrap" ref={profileMenuRef}>
              <button
                type="button"
                className="usr-avatar-btn"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="Menu Profil & Pengaturan Akun"
                title={data.user.fullName || "Profil Pengguna"}
              >
                <span className="usr-avatar-badge">
                  {showAvatarPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.user.avatarUrl}
                      alt=""
                      className="usr-avatar-img"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarImgError(true)}
                    />
                  ) : (
                    userInitials
                  )}
                </span>
                <span className="usr-avatar-label">{firstDisplayName}</span>
                <svg
                  className="usr-avatar-chevron"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {profileMenuOpen && (
                <div className="usr-profile-dropdown" role="menu" aria-label="Menu Akun">
                  <div className="usr-profile-dd-card">
                    <span className="usr-dd-avatar">
                      {showAvatarPhoto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={data.user.avatarUrl}
                          alt=""
                          className="usr-avatar-img"
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarImgError(true)}
                        />
                      ) : (
                        userInitials
                      )}
                    </span>
                    <div className="usr-dd-identity">
                      <div className="usr-dd-name-row">
                        <strong>{data.user.fullName || "Pengguna"}</strong>
                        <span className={`usr-dd-role-badge ${data.user.role === "admin" ? "is-admin" : ""}`}>
                          {data.user.role === "admin" ? "Admin" : "Pelanggan"}
                        </span>
                      </div>
                      <span className="usr-dd-email" title={data.user.email}>
                        {data.user.email}
                      </span>
                    </div>
                  </div>

                  <div className="usr-profile-dd-list">
                    <button
                      type="button"
                      role="menuitem"
                      className="usr-profile-dd-item"
                      onClick={() => openProfileModal("profile")}
                    >
                      <span className="usr-dd-icon" aria-hidden="true">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      </span>
                      <span className="usr-dd-item-body">
                        <strong>Edit Profil</strong>
                        <small>Ubah nama tampilan akun</small>
                      </span>
                      <svg className="usr-dd-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="usr-profile-dd-item"
                      onClick={() => openProfileModal("password")}
                    >
                      <span className="usr-dd-icon" aria-hidden="true">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                      </span>
                      <span className="usr-dd-item-body">
                        <strong>Kata Sandi</strong>
                        <small>Perbarui keamanan login</small>
                      </span>
                      <svg className="usr-dd-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </button>
                  </div>

                  <div className="usr-profile-dd-sep" />

                  <button
                    type="button"
                    role="menuitem"
                    className="usr-profile-dd-item is-danger"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setLogoutConfirmOpen(true);
                    }}
                    disabled={loggingOut}
                  >
                    <span className="usr-dd-icon is-danger" aria-hidden="true">
                      {loggingOut ? (
                        <MicroSpinner size="xs" />
                      ) : (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                          <polyline points="16 17 21 12 16 7" />
                          <line x1="21" y1="12" x2="9" y2="12" />
                        </svg>
                      )}
                    </span>
                    <span className="usr-dd-item-body">
                      <strong>{loggingOut ? "Keluar..." : "Keluar dari Akun"}</strong>
                    </span>
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              className="usr-mobile-toggle"
              aria-label={mobileNavOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
              aria-expanded={mobileNavOpen}
              aria-controls="usr-mobile-drawer"
              onClick={() => setMobileNavOpen((prev) => !prev)}
            >
              {mobileNavOpen ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </svg>
              )}
            </button>
          </div>
        </header>

        {mobileNavOpen && (
          <div id="usr-mobile-drawer" className="usr-mobile-drawer" role="region" aria-label="Menu Navigasi Portal">
            <button
              type="button"
              className={`usr-drawer-item ${activeNav === "overview" ? "is-active" : ""}`}
              onClick={() => scrollToSection("overview")}
            >
              <span>Ringkasan</span>
            </button>
            <button
              type="button"
              className={`usr-drawer-item ${activeNav === "keys" ? "is-active" : ""}`}
              onClick={() => scrollToSection("keys")}
            >
              <span>API Key ({data.keys.length})</span>
            </button>
            <button
              type="button"
              className={`usr-drawer-item ${activeNav === "usage" ? "is-active" : ""}`}
              onClick={() => scrollToSection("usage")}
            >
              <span>Riwayat Pemakaian ({(data.usageLogs ?? []).length})</span>
            </button>
            <button
              type="button"
              className={`usr-drawer-item ${activeNav === "orders" ? "is-active" : ""}`}
              onClick={() => scrollToSection("orders")}
            >
              <span>Pesanan ({data.orders.length})</span>
            </button>
            <button
              type="button"
              className="usr-drawer-item"
              onClick={() => openProfileModal("profile")}
            >
              <span>Edit Profil &amp; Keamanan</span>
            </button>
            <div className="usr-drawer-sep" />
            {data.user.role === "admin" && (
              <Link
                href="/admin"
                prefetch={false}
                className="usr-drawer-item is-active"
                onClick={() => setMobileNavOpen(false)}
              >
                <span>Buka Admin Panel</span>
              </Link>
            )}
            <Link href="/docs" className="usr-drawer-item" onClick={() => setMobileNavOpen(false)}>
              <span>Panduan API</span>
            </Link>
            <Link href="/" className="usr-drawer-item" onClick={() => setMobileNavOpen(false)}>
              <span>Beranda</span>
            </Link>
            <div className="usr-drawer-sep" />
            <button
              type="button"
              className="usr-drawer-item is-danger"
              onClick={() => {
                setMobileNavOpen(false);
                setLogoutConfirmOpen(true);
              }}
              disabled={loggingOut}
              aria-busy={loggingOut}
            >
              {loggingOut && <MicroSpinner size="xs" />}
              <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
            </button>
          </div>
        )}
      </div>

      <main className="jt-user-container jt-page-enter">
        {toast && (
          <div className={`jt-floating-toast is-${toast.type}`} role="status" aria-live="polite">
            <span className="jt-floating-toast-dot" aria-hidden="true" />
            <span>{toast.text}</span>
            <button
              type="button"
              className="jt-floating-toast-close"
              onClick={() => setToast(null)}
              aria-label="Tutup notifikasi"
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        )}

        <div className="jt-page-head">
          <div>
            <h1>Halo, {data.user.fullName || "Pengguna"}</h1>
            <p>Kelola Universal API Key, pantau saldo kredit aktif, dan ajukan pesanan token dalam satu tempat.</p>
          </div>
          <div className="jt-head-actions">
            <button
              type="button"
              className="jt-btn-secondary-clean usr-refresh-btn"
              disabled={refreshing}
              aria-busy={refreshing}
              onClick={() => void loadData({ manual: true })}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={refreshing ? "usr-spin" : ""}
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
              <span>{refreshing ? "Memuat ulang..." : "Muat Ulang"}</span>
            </button>
            <button
              type="button"
              className="jt-btn-primary-solid"
              onClick={() => setOrderOpen(true)}
            >
              + Pesanan Baru
            </button>
          </div>
        </div>

        <section id="portal-ringkasan" className="jt-kpi-grid cols-3 usr-section-anchor" aria-label="Ringkasan akun">
          <article className="jt-kpi-card usr-kpi-card">
            <div className="usr-kpi-head">
              <span className="jt-kpi-label">Total Saldo Aktif</span>
              <span className="usr-kpi-dot is-blue" aria-hidden="true" />
            </div>
            <strong className="jt-kpi-val">{formatIdr(data.stats.totalBalanceIdr)}</strong>
            <span className="jt-kpi-sub">Berlaku lintas 100+ model AI tanpa masa hangus</span>
          </article>
          <article className="jt-kpi-card usr-kpi-card">
            <div className="usr-kpi-head">
              <span className="jt-kpi-label">API Key Aktif</span>
              <span className="usr-kpi-dot is-green" aria-hidden="true" />
            </div>
            <strong className="jt-kpi-val">{data.stats.activeKeysCount}</strong>
            <span className="jt-kpi-sub">
              {data.stats.totalKeysCount > 0
                ? `dari ${data.stats.totalKeysCount} kunci terdaftar`
                : "Belum ada kunci yang aktif"}
            </span>
          </article>
          <article className="jt-kpi-card usr-kpi-card">
            <div className="usr-kpi-head">
              <span className="jt-kpi-label">Total Pesanan</span>
              <span
                className={`usr-kpi-dot ${data.stats.pendingOrdersCount > 0 ? "is-amber" : "is-slate"}`}
                aria-hidden="true"
              />
            </div>
            <strong className="jt-kpi-val">{data.stats.totalOrdersCount}</strong>
            <span className="jt-kpi-sub">
              {data.stats.pendingOrdersCount > 0
                ? `${data.stats.pendingOrdersCount} menunggu verifikasi admin`
                : data.stats.totalOrdersCount > 0
                ? "Seluruh pesanan telah diproses"
                : "Belum ada pesanan masuk"}
            </span>
          </article>
        </section>

        {/* Kartu One-Time Plaintext API Key Reveal (tampil setelah pesanan disetujui Admin) */}
        {data.orders
          .filter((o) => o.status === "paid" && Boolean(o.pendingReveal))
          .map((ord) => {
            const defaultModelId = extractModelIdFromNote(ord.adminNotes);
            const plaintext = ord.pendingReveal || "";
            return (
              <section
                key={ord.id}
                className="usr-reveal-card"
                aria-label={`API Key aktif untuk ${ord.id}`}
              >
                <div className="usr-reveal-head">
                  <div>
                    <div className="usr-reveal-badges">
                      <span className="usr-reveal-pill">SIAP DIGUNAKAN · TAMPIL SEKALI</span>
                      <span className="usr-invoice-pill">{ord.id}</span>
                    </div>
                    <h2>Universal API Key Anda Sudah Aktif</h2>
                    <p>
                      Klik <strong>Tampilkan</strong> untuk melihat kunci utuh dan menyalin konfigurasi siap pakai.
                    </p>
                  </div>
                </div>

                <KeyQuickStartWorkbench
                  scopeId={`order-${ord.id}`}
                  apiKey={plaintext}
                  defaultModelId={defaultModelId}
                  keyLabel="API Key Pesanan Baru"
                  onKeyCopied={(msg) => showToast("success", msg)}
                />

                <div className="usr-reveal-foot">
                  <span>
                    Kunci utuh hanya ditampilkan satu kali di portal demi keamanan akun.
                  </span>
                  <button
                    type="button"
                    className="jt-btn-primary-solid"
                    disabled={dismissingOrderId === ord.id}
                    aria-busy={dismissingOrderId === ord.id}
                    onClick={() => void handleDismissReveal(ord.id)}
                  >
                    {dismissingOrderId === ord.id && <MicroSpinner />}
                    <span>
                      {dismissingOrderId === ord.id
                        ? "Menyimpan..."
                        : "Selesai"}
                    </span>
                  </button>
                </div>
              </section>
            );
          })}

        {/* Tabel API Key Terintegrasi */}
        <section id="portal-keys" className="jt-panel-card usr-section-anchor">
          <div className="jt-panel-card-head">
            <div>
              <div className="usr-card-title-row">
                <h2>Universal API Key</h2>
                <span className="usr-count-pill">{data.keys.length} kunci</span>
              </div>
              <span className="jt-cell-muted">
                Satu kunci untuk semua model AI di gateway.
              </span>
            </div>
            <Link href="/docs" className="jt-btn-secondary-clean">
              Panduan API
            </Link>
          </div>

          {rotatedResult && (
            <div className="usr-reveal-card usr-rotated-banner" role="region" aria-label="API Key Baru Hasil Rotasi">
              <div className="usr-reveal-head">
                <div>
                  <span className="jt-status active">ROTASI KEY BERHASIL</span>
                  <h3>
                    API Key Baru Siap Digunakan (Saldo {formatIdr(rotatedResult.balanceIdr)})
                  </h3>
                  <p>
                    Kunci lama (<code>{rotatedResult.oldMasked}</code>) dinonaktifkan permanen. Klik <strong>Tampilkan</strong> untuk melihat kunci baru.
                  </p>
                </div>
              </div>
              <KeyQuickStartWorkbench
                scopeId={`rotated-${rotatedResult.newMasked}`}
                apiKey={rotatedResult.plaintextKey}
                defaultModelId={targetModelId || "claude-sonnet-5-5"}
                keyLabel="API Key Baru Hasil Rotasi"
                onKeyCopied={(msg) => showToast("success", msg)}
              />
              <div className="usr-reveal-foot">
                <span>Pastikan konfigurasi `.env` atau IDE sudah diganti ke kunci baru.</span>
                <button
                  type="button"
                  className="jt-btn-secondary-clean"
                  onClick={() => setRotatedResult(null)}
                >
                  Tutup
                </button>
              </div>
            </div>
          )}

          {data.keys.length === 0 ? (
            <div className="usr-empty-state">
              <span className="usr-empty-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                </svg>
              </span>
              <strong>Belum ada API Key aktif</strong>
              <p>
                Ajukan pesanan kredit Standard atau Enterprise B2B. Setelah pembayaran diverifikasi, Admin akan menerbitkan Universal API Key untuk akun Anda.
              </p>
              <button
                type="button"
                className="jt-btn-primary-solid"
                onClick={() => setOrderOpen(true)}
              >
                + Ajukan Pesanan Pertama
              </button>
            </div>
          ) : (
            <div className="jt-table-scroll">
              <table className="jt-table">
                <thead>
                  <tr>
                    <th>Universal API Key</th>
                    <th>Tier &amp; Label</th>
                    <th>IP Whitelist</th>
                    <th>Sisa Saldo</th>
                    <th>Status</th>
                    <th>Dibuat</th>
                    <th>Aksi Mandiri</th>
                  </tr>
                </thead>
                <tbody>
                  {data.keys.map((k) => (
                    <tr key={k.hash}>
                      <td>
                        <span className="usr-key-pill">{k.maskedKey}</span>
                      </td>
                      <td>
                        <div className="jt-cell-stack">
                          <span className="jt-cell-primary">
                            {k.accountTier === "enterprise" ? "Enterprise" : "Standard"} · {k.label || "Key Utama"}
                          </span>
                          <span className="jt-cell-muted">
                            {[k.companyName, k.department].filter(Boolean).join(" / ") || k.planName}
                          </span>
                        </div>
                      </td>
                      <td>
                        {k.allowedIps && k.allowedIps.length > 0 ? (
                          <span className="jt-status active">{k.allowedIps.length} IP Terdaftar</span>
                        ) : (
                          <span className="jt-cell-muted">Fleksibel (Semua IP)</span>
                        )}
                      </td>
                      <td className="jt-num">{formatIdr(k.balanceIdr)}</td>
                      <td>
                        <span className={`jt-status ${k.status}`}>
                          {k.status === "active"
                            ? "Aktif"
                            : k.status === "suspended"
                            ? "Suspended"
                            : "Revoked"}
                        </span>
                      </td>
                      <td className="jt-cell-muted">{formatDate(k.createdAt)}</td>
                      <td>
                        <div className="usr-key-actions">
                          <button
                            type="button"
                            className="jt-btn-secondary-clean"
                            onClick={() => {
                              setGuideKey(k);
                              setGuideModelId(targetModelId || "claude-opus-5-5");
                            }}
                          >
                            Cara Pakai
                          </button>
                          {k.status === "active" && (
                            <>
                              <button
                                type="button"
                                className="usr-btn-warn-soft"
                                onClick={() => setKeyActionConfirm({ key: k, action: "rotate" })}
                              >
                                Rotasi
                              </button>
                              <button
                                type="button"
                                className="jt-btn-danger-ghost"
                                onClick={() => setKeyActionConfirm({ key: k, action: "revoke" })}
                              >
                                Cabut
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Riwayat Pemakaian API (usage_logs) */}
        <section id="portal-usage" className="jt-panel-card usr-section-anchor">
          <div className="jt-panel-card-head">
            <div>
              <div className="usr-card-title-row">
                <h2>Riwayat Pemakaian API</h2>
                <span className="usr-count-pill">{filteredUsageLogs.length} request</span>
              </div>
              <span className="jt-cell-muted">
                Log panggilan inferensi real-time, jumlah token prompt/output, biaya IDR, dan sisa saldo per permintaan.
              </span>
            </div>
            {data.keys.length > 0 && (
              <div className="usr-usage-toolbar">
                <label htmlFor="usage-key-filter" className="jt-cell-muted" style={{ fontSize: "12px" }}>
                  Filter Key:
                </label>
                <select
                  id="usage-key-filter"
                  className="jt-select"
                  value={usageKeyFilter}
                  onChange={(e) => setUsageKeyFilter(e.target.value)}
                >
                  <option value="all">Semua API Key ({data.keys.length})</option>
                  {data.keys.map((k) => (
                    <option key={k.hash} value={k.hash}>
                      {k.maskedKey} ({k.label || k.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="usr-usage-stats-row">
            <div className="usr-usage-stat-chip">
              <span>Total Request</span>
              <strong>{new Intl.NumberFormat("id-ID").format(filteredUsageLogs.length)}x</strong>
            </div>
            <div className="usr-usage-stat-chip">
              <span>Total Token Terpakai</span>
              <strong>{new Intl.NumberFormat("id-ID").format(filteredTotalTokens)} token</strong>
            </div>
            <div className="usr-usage-stat-chip">
              <span>Total Biaya Pemakaian</span>
              <strong>{formatIdr(filteredTotalCostIdr)}</strong>
            </div>
          </div>

          {filteredUsageLogs.length === 0 ? (
            <div className="usr-empty-state">
              <span className="usr-empty-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
              </span>
              <strong>Belum ada riwayat pemakaian API</strong>
              <p>
                Setiap panggilan ke endpoint <code>/v1/chat/completions</code> akan tercatat otomatis di sini beserta rincian model dan pemotongan saldo.
              </p>
            </div>
          ) : (
            <div className="jt-table-scroll">
              <table className="jt-table">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>API Key</th>
                    <th>Model &amp; Provider</th>
                    <th>Token (In / Out / Total)</th>
                    <th>Biaya</th>
                    <th>Sisa Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsageLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="jt-cell-muted">{formatDate(log.createdAt)}</td>
                      <td>
                        <span className="usr-key-pill">jt-live-••••{log.keyLast4 || "****"}</span>
                      </td>
                      <td>
                        <div className="jt-cell-stack">
                          <span className="jt-cell-primary">{log.model}</span>
                          <span className="jt-cell-muted">{log.provider}</span>
                        </div>
                      </td>
                      <td className="jt-num">
                        {new Intl.NumberFormat("id-ID").format(log.promptTokens)} /{" "}
                        {new Intl.NumberFormat("id-ID").format(log.completionTokens)} /{" "}
                        <strong>{new Intl.NumberFormat("id-ID").format(log.totalTokens)}</strong>
                      </td>
                      <td className="jt-num">{formatIdr(log.costIdr)}</td>
                      <td className="jt-num">{formatIdr(log.remainingBalanceIdr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Riwayat Pesanan */}
        <section id="portal-orders" className="jt-panel-card usr-section-anchor">
          <div className="jt-panel-card-head">
            <div>
              <div className="usr-card-title-row">
                <h2>Riwayat Pesanan</h2>
                <span className="usr-count-pill">{data.orders.length} transaksi</span>
              </div>
              <span className="jt-cell-muted">
                Pantau status pembayaran, unggah bukti transfer (SS), dan cetak invoice resmi.
              </span>
            </div>
          </div>
          {data.orders.length === 0 ? (
            <div className="usr-empty-state">
              <span className="usr-empty-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3Z" />
                  <path d="M9 8h6M9 12h6M9 16h4" />
                </svg>
              </span>
              <strong>Belum ada riwayat pesanan</strong>
              <p>
                Pesanan baru maupun top-up saldo yang Anda ajukan akan tercatat rapi beserta invoice resminya di sini.
              </p>
            </div>
          ) : (
            <div className="jt-table-scroll">
              <table className="jt-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Paket &amp; Metode</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Tanggal</th>
                    <th>Invoice &amp; Bukti</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((ord) => (
                    <tr key={ord.id}>
                      <td>
                        <span className="usr-invoice-pill">{ord.id}</span>
                      </td>
                      <td>
                        <div className="jt-cell-stack">
                          <span className="jt-cell-primary">{ord.packageName}</span>
                          <span className="jt-cell-muted">{ord.methodName}</span>
                        </div>
                      </td>
                      <td className="jt-num">{formatIdr(ord.totalIdr)}</td>
                      <td>
                        <span className={`jt-status ${ord.status}`}>
                          {ord.status === "paid"
                            ? "Lunas"
                            : ord.status === "pending"
                            ? "Menunggu Admin"
                            : "Expired"}
                        </span>
                      </td>
                      <td className="jt-cell-muted">{formatDate(ord.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="jt-btn-secondary-clean"
                          onClick={() => openOrderModal(ord)}
                        >
                          {ord.paymentProofUrl ? "Invoice" : "Upload Bukti"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

      </main>

      {/* Modal Edit Profil & Keamanan Akun (dari Icon Profil Navbar) */}
      {profileModalOpen && (
        <div
          className="jt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan Profil & Keamanan Akun"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProfileModalOpen(false);
          }}
        >
          <div className="jt-modal-dialog is-profile">
            <div className="jt-modal-head usr-profile-modal-head">
              <div>
                <h3>Pengaturan Akun</h3>
                <p className="usr-profile-modal-sub">
                  Kelola nama tampilan profil dan keamanan kata sandi Anda.
                </p>
              </div>
              <button
                type="button"
                className="jt-modal-close"
                onClick={() => setProfileModalOpen(false)}
                aria-label="Tutup"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <div className="usr-profile-hero-card">
              <span className="usr-profile-hero-avatar">
                {showAvatarPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.user.avatarUrl}
                    alt=""
                    className="usr-avatar-img"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarImgError(true)}
                  />
                ) : (
                  liveModalInitials
                )}
              </span>
              <div className="usr-profile-hero-meta">
                <div className="usr-profile-hero-top">
                  <strong>{(profileFullName || data.user.fullName || "Pengguna").trim()}</strong>
                  <span className="usr-verified-pill">
                    <span className="usr-verified-dot" aria-hidden="true" />
                    Aktif
                  </span>
                </div>
                <span className="usr-profile-hero-email">{data.user.email}</span>
              </div>
            </div>

            <div className="usr-profile-tabs" role="tablist" aria-label="Pengaturan Akun">
              <button
                type="button"
                role="tab"
                aria-selected={profileTab === "profile"}
                className={`usr-profile-tab ${profileTab === "profile" ? "is-active" : ""}`}
                onClick={() => {
                  setProfileTab("profile");
                  setProfileFeedback(null);
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>Profil Saya</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={profileTab === "password"}
                className={`usr-profile-tab ${profileTab === "password" ? "is-active" : ""}`}
                onClick={() => {
                  setProfileTab("password");
                  setProfileFeedback(null);
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>Kata Sandi</span>
              </button>
            </div>

            {profileFeedback && (
              <div className={`jt-alert ${profileFeedback.type}`} role="status">
                {profileFeedback.text}
              </div>
            )}

            {profileTab === "profile" ? (
              <form onSubmit={handleUpdateProfile}>
                <div className="jt-field">
                  <div className="jt-label-row">
                    <label htmlFor="acc-fullname">Nama Tampilan</label>
                    <span className="usr-char-count">{profileFullName.trim().length}/80</span>
                  </div>
                  <input
                    id="acc-fullname"
                    type="text"
                    className="jt-input"
                    value={profileFullName}
                    onChange={(e) => setProfileFullName(e.target.value)}
                    placeholder="Masukkan nama tampilan Anda"
                    minLength={2}
                    maxLength={80}
                    required
                    autoFocus
                  />
                </div>
                <div className="jt-field">
                  <div className="jt-label-row">
                    <label htmlFor="acc-email">Email Terdaftar</label>
                    <span className="usr-lock-tag">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                      Terkunci
                    </span>
                  </div>
                  <input
                    id="acc-email"
                    type="email"
                    className="jt-input usr-input-readonly"
                    value={data.user.email}
                    disabled
                    readOnly
                  />
                  <span className="usr-field-caption">
                    Digunakan sebagai identitas utama akun dan tujuan pengiriman invoice / API Key.
                  </span>
                </div>
                <div className="jt-modal-foot">
                  <button
                    type="button"
                    className="jt-btn-secondary-clean"
                    onClick={() => setProfileModalOpen(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="jt-btn-primary-solid"
                    disabled={savingProfile}
                    aria-busy={savingProfile}
                  >
                    {savingProfile && <MicroSpinner />}
                    <span>{savingProfile ? "Menyimpan..." : "Simpan"}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleChangePassword}>
                <div className="usr-pwd-hint-box">
                  <span>Gunakan minimal 8 karakter kombinasi huruf &amp; angka.</span>
                  <Link
                    href="/forgot-password"
                    className="jt-forgot-link"
                    onClick={() => setProfileModalOpen(false)}
                  >
                    Lupa / belum atur sandi?
                  </Link>
                </div>
                <div className="jt-field">
                  <label htmlFor="acc-cur-pwd">Kata Sandi Saat Ini</label>
                  <input
                    id="acc-cur-pwd"
                    type="password"
                    className="jt-input"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Masukkan kata sandi saat ini"
                    required
                    autoComplete="current-password"
                  />
                </div>
                <div className="jt-form-row-2">
                  <div className="jt-field">
                    <label htmlFor="acc-new-pwd">Kata Sandi Baru</label>
                    <input
                      id="acc-new-pwd"
                      type="password"
                      className="jt-input"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min. 8 karakter"
                      minLength={8}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="jt-field">
                    <label htmlFor="acc-conf-pwd">Konfirmasi Sandi Baru</label>
                    <input
                      id="acc-conf-pwd"
                      type="password"
                      className="jt-input"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Ulangi sandi baru"
                      minLength={8}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                <div className="jt-modal-foot">
                  <button
                    type="button"
                    className="jt-btn-secondary-clean"
                    onClick={() => setProfileModalOpen(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="jt-btn-primary-solid"
                    disabled={savingPassword}
                    aria-busy={savingPassword}
                  >
                    {savingPassword && <MicroSpinner />}
                    <span>{savingPassword ? "Memperbarui..." : "Simpan Sandi"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Ajukan Pesanan Baru */}
      {orderOpen && (
        <div
          className="jt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Ajukan Pesanan Token"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOrderOpen(false);
          }}
        >
          <div className="jt-modal-dialog is-order">
            <div className="jt-modal-head">
              <h3>Ajukan Pesanan Kredit API AI</h3>
              <button
                type="button"
                className="jt-modal-close"
                onClick={() => setOrderOpen(false)}
                aria-label="Tutup"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <form onSubmit={handleCreateOrder}>
              <div className="jt-field">
                <label htmlFor="uo-model">Model AI Utama yang Ingin Digunakan</label>
                <select
                  id="uo-model"
                  className="jt-select"
                  value={targetModelId}
                  onChange={(e) => {
                    const nextModelId = e.target.value;
                    setTargetModelId(nextModelId);
                    if (!note.trim() || note.startsWith("Aktivasi model ")) {
                      setNote(formatModelNote(nextModelId));
                    }
                  }}
                >
                  <option value="">Semua 100+ Model AI (Claude, GPT, Gemini, DeepSeek)</option>
                  <optgroup label="Model Populer">
                    {POPULAR_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Semua Model Katalog">
                    {OTHER_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="usr-universal-banner">
                <strong>1 Saldo Deposit = Akses Seluruh 100+ Model AI</strong>
                <p>
                  {targetModelId ? (
                    <>
                      Anda tidak perlu membeli saldo khusus per model. 1 Universal API Key (<code>jt-live-...</code>) dari pesanan ini langsung mengaktifkan{" "}
                      <b>{modelsCatalog.find((m) => m.id === targetModelId)?.name || targetModelId}</b>{" "}
                      (<code>{targetModelId}</code>) sekaligus Claude, GPT, Gemini, DeepSeek, dan Qwen.
                    </>
                  ) : (
                    <>
                      Anda cukup memiliki 1 Universal API Key (<code>jt-live-...</code>) dan 1 saldo kredit. Ganti model dari Claude Opus 5.5 ke GPT-6 Sol, Gemini, atau DeepSeek kapan saja cukup dengan mengganti parameter model.
                    </>
                  )}
                </p>
              </div>

              <div className="jt-field">
                <label htmlFor="uo-tier">Pilih Jalur Layanan</label>
                <select
                  id="uo-tier"
                  className="jt-select"
                  value={accountTier}
                  onChange={(e) => {
                    const next = e.target.value as "standard" | "enterprise";
                    setAccountTier(next);
                    if (next === "enterprise") {
                      setMethodName(
                        paymentChannels.some((c) => c.methodName === "Invoice B2B & Transfer PT (IDR)")
                          ? "Invoice B2B & Transfer PT (IDR)"
                          : paymentChannels[0]?.methodName || "QRIS Instan"
                      );
                      setAmount("500000");
                    } else {
                      setMethodName(paymentChannels[0]?.methodName || "QRIS Instan");
                      setAmount("50000");
                    }
                  }}
                >
                  <option value="standard">Standard (Developer / Mandiri)</option>
                  <option value="enterprise">Enterprise B2B (PT Rejeki Digital Cemerlang · Faktur Pajak)</option>
                </select>
              </div>

              {data.keys.filter((k) => k.status === "active").length > 0 && (
                <div className="jt-field">
                  <label htmlFor="uo-target-key">Tujuan Pengisian</label>
                  <select
                    id="uo-target-key"
                    className="jt-select"
                    value={targetKeyHash}
                    onChange={(e) => setTargetKeyHash(e.target.value)}
                  >
                    <option value="">Terbitkan 1 Universal API Key Baru</option>
                    {data.keys
                      .filter((k) => k.status === "active")
                      .map((k) => (
                        <option key={k.hash} value={k.hash}>
                          Top-Up ke Key Eksisting ({k.maskedKey} · Saldo {formatIdr(k.balanceIdr)})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {accountTier === "enterprise" && (
                <>
                  <div className="jt-form-row-2">
                    <div className="jt-field">
                      <label htmlFor="uo-company">Nama Perusahaan</label>
                      <input
                        id="uo-company"
                        type="text"
                        className="jt-input"
                        placeholder="PT Contoh Indonesia"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="jt-field">
                      <label htmlFor="uo-dept">Departemen</label>
                      <input
                        id="uo-dept"
                        type="text"
                        className="jt-input"
                        placeholder="IT / Engineering / Purchasing"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                      />
                    </div>
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12.5px", color: "#334155", marginBottom: "10px" }}>
                    <input
                      type="checkbox"
                      checked={requiresTaxInvoice}
                      onChange={(e) => setRequiresTaxInvoice(e.target.checked)}
                    />
                    <span>Butuh Faktur Pajak Resmi (PT Rejeki Digital Cemerlang)</span>
                  </label>
                  {requiresTaxInvoice && (
                    <div className="jt-field">
                      <label htmlFor="uo-npwp">NPWP Perusahaan (Opsional)</label>
                      <input
                        id="uo-npwp"
                        type="text"
                        className="jt-input"
                        placeholder="00.000.000.0-000.000"
                        value={npwp}
                        onChange={(e) => setNpwp(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              <div className="usr-preset-row">
                {(accountTier === "enterprise" ? [250000, 500000, 1000000, 2500000] : [25000, 50000, 100000, 250000]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`jt-btn-secondary-clean usr-preset-btn ${Number(amount) === v ? "is-active" : ""}`}
                    onClick={() => setAmount(String(v))}
                  >
                    {formatIdr(v)}
                  </button>
                ))}
              </div>
              <div className="jt-form-row-2">
                <div className="jt-field">
                  <label htmlFor="uo-amount">Nominal Kredit (IDR)</label>
                  <input
                    id="uo-amount"
                    type="number"
                    min={15000}
                    step={5000}
                    className="jt-input"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="jt-field">
                  <label htmlFor="uo-method">Metode Pembayaran</label>
                  <select
                    id="uo-method"
                    className="jt-select"
                    value={methodName}
                    onChange={(e) => setMethodName(e.target.value)}
                  >
                    {paymentChannels.map((ch) => (
                      <option key={ch.id} value={ch.methodName}>
                        {ch.methodName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <PaymentDestinationBox
                channels={paymentChannels}
                methodName={methodName}
                amountIdr={Number(amount) || 0}
                copiedTag={copiedTag}
                onCopy={(tag, value) => void handleCopy(tag, value)}
                includeUniqueHint={!proofUrl}
              />

              <div className="jt-form-row-2">
                <div className="jt-field">
                  <label htmlFor="uo-phone">Nomor WhatsApp (Opsional)</label>
                  <input
                    id="uo-phone"
                    type="text"
                    className="jt-input"
                    placeholder="08..."
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="jt-field">
                  <label htmlFor="uo-ref">Referensi Transfer (Opsional)</label>
                  <input
                    id="uo-ref"
                    type="text"
                    className="jt-input jt-mono"
                    placeholder="Misal: QRIS BCA a.n Budi / RRN ..."
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                  />
                </div>
              </div>
              <div className="jt-field">
                <label htmlFor="uo-note">Catatan (Opsional)</label>
                <input
                  id="uo-note"
                  type="text"
                  className="jt-input"
                  placeholder="Misal: Untuk Cursor IDE / Claude Opus 5.5"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <ProofUploadDropzone
                value={proofUrl}
                fileName={proofName}
                label="Upload Bukti Pembayaran (Opsional, bisa menyusul di Invoice)"
                onChange={({ url, fileName }) => {
                  setProofUrl(url ?? undefined);
                  setProofName(fileName);
                }}
              />
              <div className="jt-modal-foot">
                <button
                  type="button"
                  className="jt-btn-secondary-clean"
                  onClick={() => setOrderOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="jt-btn-primary-solid"
                  disabled={submitting}
                  aria-busy={submitting}
                >
                  {submitting && <MicroSpinner />}
                  <span>{submitting ? "Mengirim..." : "Buat Pesanan"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Invoice & Bukti Transaksi Pengguna */}
      {inspectedOrder && (
        <div
          className="jt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Invoice & Bukti ${inspectedOrder.id}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectOrderId(null);
          }}
        >
          <div className="jt-modal-dialog is-wide">
            <div className="jt-modal-head">
              <h3>Invoice &amp; Bukti Transaksi ({inspectedOrder.id})</h3>
              <button
                type="button"
                className="jt-modal-close"
                onClick={() => setInspectOrderId(null)}
                aria-label="Tutup"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginBottom: "12px" }}>
              <button
                type="button"
                className="jt-btn-secondary-clean"
                onClick={() => window.print()}
              >
                Cetak / Simpan PDF Invoice
              </button>
            </div>

            <InvoiceDocument
              order={inspectedOrder}
              linkedKeyMasked={
                data.keys.find(
                  (k) =>
                    (inspectedOrder.keyHash && k.hash === inspectedOrder.keyHash) ||
                    k.orderId === inspectedOrder.id
                )?.maskedKey
              }
            />

            {inspectedOrder.paymentProofUrl && inspectedOrder.status !== "pending" && (
              <div className="jt-dropzone-preview" style={{ marginTop: "14px" }}>
                <div className="jt-dropzone-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={inspectedOrder.paymentProofUrl} alt={`Bukti pembayaran ${inspectedOrder.id}`} />
                </div>
                <div className="jt-dropzone-meta">
                  <strong className="jt-dropzone-fname">
                    {inspectedOrder.paymentProofName || "bukti-pembayaran.png"}
                  </strong>
                  <span className="jt-dropzone-ready">Bukti transaksi terlampir &amp; terverifikasi</span>
                  <div className="jt-dropzone-btns">
                    <a
                      href={inspectedOrder.paymentProofUrl}
                      download={inspectedOrder.paymentProofName || `${inspectedOrder.id}-bukti.png`}
                      className="jt-btn-secondary-clean"
                    >
                      Unduh Screenshot
                    </a>
                  </div>
                </div>
              </div>
            )}

            {inspectedOrder.status === "pending" && (
              <form onSubmit={handleUploadExistingProof} style={{ marginTop: "18px" }}>
                <PaymentDestinationBox
                  channels={paymentChannels}
                  methodName={inspectedOrder.methodName}
                  amountIdr={inspectedOrder.totalIdr}
                  copiedTag={copiedTag}
                  onCopy={(tag, value) => void handleCopy(tag, value)}
                />
                <ProofUploadDropzone
                  value={modalProofUrl}
                  fileName={modalProofName}
                  label="Unggah / Perbarui Screenshot Pembayaran Berhasil"
                  disabled={savingProof}
                  onChange={({ url, fileName }) => {
                    setModalProofUrl(url ?? undefined);
                    setModalProofName(fileName);
                  }}
                />
                <div className="jt-field">
                  <label htmlFor="user-modal-ref">Referensi Transfer (Opsional)</label>
                  <input
                    id="user-modal-ref"
                    type="text"
                    className="jt-input jt-mono"
                    value={modalRef}
                    onChange={(e) => setModalRef(e.target.value)}
                    placeholder="Nomor RRN / Bank Pengirim"
                  />
                </div>
                <div className="jt-modal-foot">
                  <button
                    type="button"
                    className="jt-btn-secondary-clean"
                    onClick={() => setInspectOrderId(null)}
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="jt-btn-primary-solid"
                    disabled={savingProof || !modalProofUrl}
                    aria-busy={savingProof}
                  >
                    {savingProof && <MicroSpinner />}
                    <span>{savingProof ? "Mengirim..." : "Kirim Bukti"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Cara Pakai API Key dengan Model Pilihan */}
      {guideKey && (
        <div
          className="jt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Panduan Pakai Universal API Key"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideKey(null);
          }}
        >
          <div className="jt-modal-dialog is-order">
            <div className="jt-modal-head">
              <h3>Panduan Pakai Universal API Key</h3>
              <button
                type="button"
                className="jt-modal-close"
                onClick={() => setGuideKey(null)}
                aria-label="Tutup"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <div className="usr-universal-banner">
              <strong>Key: {guideKey.maskedKey} · Saldo {formatIdr(guideKey.balanceIdr)}</strong>
              <p>
                Masukkan Base URL dan nama model di bawah ini ke aplikasi Anda (Cursor, Claude Code CLI, Chatbox, atau SDK), lalu isi API Key utuh yang Anda simpan saat aktivasi.
              </p>
            </div>
            <QuickStartIntegrationPanel
              scopeId="modal-guide"
              apiKeyText="jt-live-TOKEN-UTUH-ANDA"
              modelId={guideModelId}
              onModelChange={setGuideModelId}
              copiedTag={copiedTag}
              onCopy={(tag, value) => void handleCopy(tag, value)}
            />
            <div className="jt-modal-foot">
              <Link href="/docs" className="jt-btn-secondary-clean">
                Dokumentasi API
              </Link>
              <button
                type="button"
                className="jt-btn-primary-solid"
                onClick={() => setGuideKey(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Rotasi / Pencabutan API Key Mandiri */}
      {keyActionConfirm && (
        <div
          className="jt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Aksi API Key"
          onClick={(e) => {
            if (e.target === e.currentTarget && !keyActionLoading) {
              setKeyActionConfirm(null);
            }
          }}
        >
          <div className="jt-modal-dialog">
            <div className="jt-modal-head">
              <h3>
                {keyActionConfirm.action === "rotate"
                  ? "Konfirmasi Rotasi API Key"
                  : "Konfirmasi Cabut API Key Permanen"}
              </h3>
              <button
                type="button"
                className="jt-modal-close"
                onClick={() => !keyActionLoading && setKeyActionConfirm(null)}
                aria-label="Tutup"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <div className="usr-universal-banner">
              <strong>
                Target Key: <code>{keyActionConfirm.key.maskedKey}</code> · Saldo{" "}
                {formatIdr(keyActionConfirm.key.balanceIdr)}
              </strong>
              <p>
                {keyActionConfirm.action === "rotate"
                  ? "Kunci lama akan langsung dinonaktifkan permanen (revoked) dan saldo akan dipindahkan otomatis 100% ke Universal API Key baru yang langsung ditampilkan satu kali."
                  : "API Key akan dicabut permanen (revoked) dan semua request dengan kunci ini akan langsung ditolak server. Tindakan ini tidak dapat dibatalkan."}
              </p>
            </div>

            <div className="jt-modal-foot">
              <button
                type="button"
                className="jt-btn-secondary-clean"
                onClick={() => setKeyActionConfirm(null)}
                disabled={keyActionLoading}
              >
                Batal
              </button>
              <button
                type="button"
                className={
                  keyActionConfirm.action === "rotate"
                    ? "jt-btn-primary-solid"
                    : "jt-btn-danger-ghost"
                }
                onClick={() => void handleExecuteKeyAction()}
                disabled={keyActionLoading}
                aria-busy={keyActionLoading}
              >
                {keyActionLoading && <MicroSpinner />}
                <span>
                  {keyActionLoading
                    ? "Memproses..."
                    : keyActionConfirm.action === "rotate"
                    ? "Rotasi Kunci"
                    : "Cabut Kunci"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <LogoutConfirmModal
        open={logoutConfirmOpen}
        loading={loggingOut}
        userEmail={data.user.email}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}
