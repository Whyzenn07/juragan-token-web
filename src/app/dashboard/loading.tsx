import "../portal.css";
import { DashboardPageSkeleton } from "@/components/ui/LoadingPrimitives";

export default function DashboardLoading() {
  return (
    <div className="jt-portal-body">
      <DashboardPageSkeleton />
    </div>
  );
}
