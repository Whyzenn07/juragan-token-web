import { Suspense } from "react";
import type { Metadata } from "next";
import "../portal.css";
import { ResetPasswordCard } from "@/components/auth/ResetPasswordCard";

export const metadata: Metadata = {
  title: "Reset Kata Sandi — Juragantoken",
  description: "Tetapkan kata sandi baru untuk akun Portal Pelanggan Juragantoken Anda.",
};

export default function ResetPasswordPage() {
  return (
    <div className="jt-portal-body">
      <Suspense fallback={<div className="jt-auth-shell">Memuat halaman reset kata sandi...</div>}>
        <ResetPasswordCard />
      </Suspense>
    </div>
  );
}
