import "../portal.css";
import "./admin.css";
import { AdminPageSkeleton } from "@/components/ui/LoadingPrimitives";

export default function AdminLoading() {
  return (
    <div className="jt-portal-body">
      <AdminPageSkeleton />
    </div>
  );
}
