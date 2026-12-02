"use client";

import Link from "next/link";
import "./portal.css";

export default function GlobalRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="jt-portal-body">
      <div className="jt-auth-shell">
        <div className="jt-auth-card" style={{ textAlign: "center" }}>
          <div className="jt-auth-brand" style={{ justifyContent: "center" }}>
            <Link href="/" className="jt-brand-inline">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo-mark.png" alt="Juragantoken" width={26} height={22} />
              <span className="jt-brand-text">
                juragan<span>token.</span>
              </span>
            </Link>
          </div>
          <p className="jt-eyebrow" style={{ marginBottom: "8px" }}>Gangguan Sementara</p>
          <h1 className="jt-auth-title">Terjadi Kesalahan Memuat Halaman</h1>
          <p className="jt-auth-subtitle">
            Kami mengalami gangguan sementara saat memproses permintaan ini. Silakan muat ulang atau kembali ke halaman utama.
          </p>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginTop: "18px" }}>
            <button type="button" onClick={reset} className="jt-btn-primary-solid">
              Coba Muat Ulang
            </button>
            <Link href="/" className="jt-btn-secondary-clean">
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
