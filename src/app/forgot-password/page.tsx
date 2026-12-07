import { Suspense } from "react";
import type { Metadata } from "next";
import "../portal.css";
import { ForgotPasswordCard } from "@/components/auth/ForgotPasswordCard";
import { AuthPageSkeleton } from "@/components/ui/LoadingPrimitives";

export const metadata: Metadata = {
  title: "Lupa Kata Sandi — Juragantoken",
  description: "Pulihkan akses akun Juragantoken Anda melalui tautan reset kata sandi resmi.",
};

export default function ForgotPasswordPage() {
  return (
    <div className="jt-portal-body">
      <Suspense fallback={<AuthPageSkeleton compact />}>
        <ForgotPasswordCard />
      </Suspense>
    </div>
  );
}
