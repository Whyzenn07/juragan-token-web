import "../portal.css";
import { AuthPageSkeleton } from "@/components/ui/LoadingPrimitives";

export default function ResetPasswordLoading() {
  return (
    <div className="jt-portal-body">
      <AuthPageSkeleton compact />
    </div>
  );
}
