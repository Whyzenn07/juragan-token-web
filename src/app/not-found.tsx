import Link from "next/link";
import "./portal.css";

export default function NotFoundPage() {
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
          <p className="jt-eyebrow" style={{ marginBottom: "8px" }}>Error 404</p>
          <h1 className="jt-auth-title">Halaman Tidak Ditemukan</h1>
          <p className="jt-auth-subtitle">
            Tautan yang Anda tuju tidak tersedia atau telah dipindahkan. Silakan kembali ke beranda atau buka dokumentasi API.
          </p>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginTop: "18px" }}>
            <Link href="/" className="jt-btn-primary-solid">
              &larr; Kembali ke Beranda
            </Link>
            <Link href="/docs" className="jt-btn-secondary-clean">
              Panduan Integrasi API
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
