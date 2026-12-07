"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MicroSpinner } from "@/components/ui/LoadingPrimitives";

export function ResetPasswordCard() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Token reset kata sandi tidak ditemukan di URL. Ajukan ulang permintaan lupa kata sandi.");
      return;
    }

    if (newPassword.length < 8) {
      setError("Kata sandi baru minimal harus 8 karakter.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.success) {
        setError(data.error || "Tautan reset tidak valid atau telah kedaluwarsa.");
        setLoading(false);
        return;
      }

      setDone(true);
      setLoading(false);
    } catch {
      setError("Terjadi gangguan jaringan. Silakan coba sebentar lagi.");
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
            &larr; Ke Sign In
          </Link>
        </div>

        <h1 className="jt-auth-title">Buat Kata Sandi Baru</h1>
        <p className="jt-auth-subtitle">
          Atur ulang kata sandi baru untuk akun Portal Juragan Token Anda.
        </p>

        {!token && !done && (
          <div className="jt-alert error">
            Token reset kata sandi tidak ditemukan atau tidak lengkap.{" "}
            <Link href="/forgot-password" style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }}>
              Ajukan ulang tautan reset
            </Link>
            .
          </div>
        )}

        {error && <div className="jt-alert error">{error}</div>}

        {done ? (
          <div>
            <div className="jt-alert success">
              Kata sandi Anda berhasil diperbarui. Tautan reset ini otomatis dinonaktifkan demi keamanan.
            </div>
            <Link
              href="/login"
              className="jt-btn-primary-solid full"
              style={{ width: "100%", textAlign: "center", justifyContent: "center" }}
            >
              Masuk dengan Kata Sandi Baru &rarr;
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="jt-field">
              <label htmlFor="reset-new-password">Kata Sandi Baru</label>
              <input
                id="reset-new-password"
                type="password"
                className="jt-input"
                placeholder="Minimal 8 karakter"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                disabled={!token || loading}
              />
            </div>

            <div className="jt-field">
              <label htmlFor="reset-confirm-password">Konfirmasi Kata Sandi Baru</label>
              <input
                id="reset-confirm-password"
                type="password"
                className="jt-input"
                placeholder="Ulangi kata sandi baru"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                disabled={!token || loading}
              />
            </div>

            <button
              type="submit"
              className="jt-btn-primary-solid full"
              disabled={!token || loading}
              aria-busy={loading}
            >
              {loading && <MicroSpinner />}
              <span>{loading ? "Menyimpan Kata Sandi..." : "Simpan Kata Sandi Baru"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
