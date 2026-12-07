"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { MicroSpinner } from "@/components/ui/LoadingPrimitives";

export function ForgotPasswordCard() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setDevResetUrl(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        devResetUrl?: string;
        error?: string;
      };

      if (!res.ok || !data.success) {
        setError(data.error || "Gagal memproses permintaan reset kata sandi.");
        setLoading(false);
        return;
      }

      setSuccessMessage(
        data.message ||
          "Jika alamat email terdaftar di sistem kami, tautan reset kata sandi telah dikirim."
      );
      if (data.devResetUrl) {
        setDevResetUrl(data.devResetUrl);
      }
      setLoading(false);
    } catch {
      setError("Koneksi terganggu. Silakan coba beberapa saat lagi.");
      setLoading(false);
    }
  }

  return (
    <div className="jt-auth-shell">
      <div className="jt-auth-card jt-page-enter">
        <div className="jt-auth-brand">
          <Link href="/" className="jt-brand-inline">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/logo-mark.png" alt="Juragantoken" width={26} height={22} />
            <span className="jt-brand-text">
              juragan<span>token.</span>
            </span>
          </Link>
          <Link href="/login" className="jt-back-home">
            &larr; Kembali ke Sign In
          </Link>
        </div>

        <h1 className="jt-auth-title">Lupa Kata Sandi</h1>
        <p className="jt-auth-subtitle">
          Masukkan alamat Gmail / email akun Anda. Kami akan mengirimkan tautan aman (berlaku 30 menit) untuk membuat kata sandi baru.
        </p>

        {error && <div className="jt-alert error">{error}</div>}
        {successMessage && <div className="jt-alert success">{successMessage}</div>}

        {devResetUrl && (
          <div className="jt-dev-hint" style={{ marginBottom: "14px", wordBreak: "break-all" }}>
            <strong>Mode Development Lokal:</strong> SMTP Gmail lokal belum aktif. Gunakan tautan langsung berikut untuk menguji reset password:
            <div style={{ marginTop: "8px" }}>
              <Link href={devResetUrl.replace(/^https?:\/\/[^/]+/, "")} className="jt-btn-primary-solid full">
                Buka Halaman Reset Password &rarr;
              </Link>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="jt-field">
            <label htmlFor="forgot-email">Alamat Gmail / Email Terdaftar</label>
            <input
              id="forgot-email"
              type="email"
              className="jt-input"
              placeholder="nama@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <button type="submit" className="jt-btn-primary-solid full" disabled={loading} aria-busy={loading}>
            {loading && <MicroSpinner />}
            <span>{loading ? "Mengirim Tautan..." : "Kirim Tautan Reset Kata Sandi"}</span>
          </button>
        </form>

        <div className="jt-auth-divider">ingat kata sandi?</div>
        <Link href="/login" className="jt-btn-secondary-clean full" style={{ width: "100%", textAlign: "center", justifyContent: "center" }}>
          Masuk ke Portal Pelanggan
        </Link>
      </div>
    </div>
  );
}
