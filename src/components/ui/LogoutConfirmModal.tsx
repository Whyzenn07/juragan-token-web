"use client";

import { useEffect } from "react";
import { MicroSpinner } from "@/components/ui/LoadingPrimitives";

export type LogoutConfirmModalProps = {
  open: boolean;
  loading?: boolean;
  userEmail?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
};

export function LogoutConfirmModal({
  open,
  loading = false,
  userEmail,
  onCancel,
  onConfirm,
}: LogoutConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="jt-logout-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 300,
        background: "rgba(10, 36, 66, 0.52)",
        backdropFilter: "blur(4px)",
        WebkitBackdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "400px",
          background: "#ffffff",
          border: "1px solid #dce6f2",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "0 24px 54px rgba(10, 36, 66, 0.22)",
          color: "#0f172a",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "14px",
            marginBottom: "18px",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "12px",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#dc2626",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </span>
          <div style={{ minWidth: 0, flex: "1 1 auto" }}>
            <h3
              id="jt-logout-title"
              style={{
                margin: "0 0 5px",
                fontSize: "17px",
                fontWeight: 750,
                color: "#0a2442",
                lineHeight: 1.3,
              }}
            >
              Keluar dari Akun?
            </h3>
            <p
              style={{
                margin: 0,
                fontSize: "13.5px",
                color: "#475569",
                lineHeight: 1.5,
              }}
            >
              Apakah Anda yakin ingin keluar dari sesi akun ini?
              {userEmail ? (
                <>
                  {" "}
                  Anda sedang masuk sebagai{" "}
                  <strong style={{ color: "#0f172a", wordBreak: "break-all" }}>{userEmail}</strong>.
                </>
              ) : null}
            </p>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "10px",
          }}
        >
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            style={{
              padding: "9px 16px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#334155",
              fontSize: "13px",
              fontWeight: 650,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.6 : 1,
            }}
          >
            Tidak, Batal
          </button>
          <button
            type="button"
            disabled={loading}
            aria-busy={loading}
            onClick={() => void onConfirm()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "7px",
              padding: "9px 16px",
              borderRadius: "10px",
              border: "1px solid #b91c1c",
              background: "#dc2626",
              color: "#ffffff",
              fontSize: "13px",
              fontWeight: 650,
              cursor: loading ? "wait" : "pointer",
              opacity: loading ? 0.85 : 1,
            }}
          >
            {loading && <MicroSpinner size="xs" />}
            <span>{loading ? "Keluar..." : "Ya, Keluar"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
