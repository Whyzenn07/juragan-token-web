import "../portal.css";
import { AuthPageSkeleton } from "@/components/ui/LoadingPrimitives";

export default function SignUpLoading() {
  return (
    <div className="jt-portal-body">
      <AuthPageSkeleton isSignup />
    </div>
  );
}
