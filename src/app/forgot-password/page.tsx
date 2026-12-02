import { Suspense } from "react";
import type { Metadata } from "next";
import "../portal.css";
import { ForgotPasswordCard } from "@/components/auth/ForgotPasswordCard";

export const metadata: Metadata = {
  title: "Lupa Kata Sandi — Juragantoken",
  description: "Pulihkan akses akun Juragantoken Anda melalui tautan reset kata sandi resmi.",
};

export default function ForgotPasswordPage() {
  return (
    <div className="jt-portal-body">
      <Suspense fallback={<div className="jt-auth-shell">Memuat halaman lupa kata sandi...</div>}>
        <ForgotPasswordCard />
      </Suspense>
    </div>
  );
}
