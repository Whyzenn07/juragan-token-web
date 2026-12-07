import { Suspense } from "react";
import type { Metadata } from "next";
import "../portal.css";
import { AuthCard } from "@/components/auth/AuthCard";
import { AuthPageSkeleton } from "@/components/ui/LoadingPrimitives";

export const metadata: Metadata = {
  title: "Sign Up — Juragantoken",
  description: "Daftarkan akun Gmail Anda untuk mulai menggunakan Juragantoken Unified AI Gateway.",
};

export default function SignUpPage() {
  return (
    <div className="jt-portal-body">
      <Suspense fallback={<AuthPageSkeleton isSignup />}>
        <AuthCard mode="signup" />
      </Suspense>
    </div>
  );
}
