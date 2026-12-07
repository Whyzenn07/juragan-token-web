import { Suspense } from "react";
import type { Metadata } from "next";
import "../portal.css";
import { UserDashboardClient } from "./UserDashboardClient";
import { DashboardPageSkeleton } from "@/components/ui/LoadingPrimitives";

export const metadata: Metadata = {
  title: "Portal Pengguna — API Key & Pesanan | Juragantoken",
  description: "Kelola Universal API Key, saldo aktif, invoice resmi, dan riwayat pesanan Anda di Juragantoken.",
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return (
    <div className="jt-portal-body">
      <Suspense fallback={<DashboardPageSkeleton />}>
        <UserDashboardClient />
      </Suspense>
    </div>
  );
}
