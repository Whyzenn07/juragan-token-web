import type { CSSProperties } from "react";

export type MicroSpinnerProps = {
  size?: "xs" | "sm" | "md";
  className?: string;
};

/**
 * Micro-spinner 14px–16px untuk tombol transaksi dan autentikasi.
 */
export function MicroSpinner({ size = "sm", className = "" }: MicroSpinnerProps) {
  const sizeClass = size === "xs" ? "is-xs" : size === "md" ? "is-md" : "";
  return (
    <span
      className={`jt-micro-spinner ${sizeClass} ${className}`.trim()}
      aria-hidden="true"
    />
  );
}

export type SkeletonBlockProps = {
  width?: string;
  height?: string;
  radius?: string;
  className?: string;
};

/**
 * Blok skeleton dasar dengan animasi light shimmer GPU-composited.
 */
export function SkeletonBlock({
  width = "100%",
  height = "14px",
  radius = "8px",
  className = "",
}: SkeletonBlockProps) {
  const style: CSSProperties = { width, height, borderRadius: radius };
  return <span className={`jt-skel ${className}`.trim()} style={style} aria-hidden="true" />;
}

export function AuthPageSkeleton({
  isSignup = false,
  compact = false,
}: {
  isSignup?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className="jt-skel-auth-shell"
      role="status"
      aria-live="polite"
      aria-label="Memuat halaman autentikasi"
    >
      <SkeletonBlock width="140px" height="16px" radius="6px" />
      <div className="jt-skel-auth-card">
        <div className="jt-skel-row-between">
          <SkeletonBlock width="150px" height="24px" radius="8px" />
          {compact && <SkeletonBlock width="84px" height="16px" radius="6px" />}
        </div>
        {!compact && <SkeletonBlock width="100%" height="38px" radius="10px" />}
        <SkeletonBlock width="72%" height="22px" radius="8px" />
        <SkeletonBlock width="94%" height="14px" radius="6px" />
        {!compact && <SkeletonBlock width="100%" height="42px" radius="10px" />}
        {isSignup && <SkeletonBlock width="100%" height="40px" radius="9px" />}
        <SkeletonBlock width="100%" height="40px" radius="9px" />
        {!compact && <SkeletonBlock width="100%" height="40px" radius="9px" />}
        {isSignup && <SkeletonBlock width="100%" height="40px" radius="9px" />}
        <SkeletonBlock width="100%" height="42px" radius="9px" />
      </div>
    </div>
  );
}

export function DashboardPageSkeleton({ label = "Memuat portal pelanggan" }: { label?: string }) {
  return (
    <div className="jt-skel-shell" role="status" aria-live="polite" aria-label={label}>
      <div className="jt-skel-dash-nav">
        <div className="jt-skel-row-gap">
          <SkeletonBlock width="136px" height="24px" radius="8px" />
          <SkeletonBlock width="58px" height="20px" radius="999px" />
        </div>
        <div className="jt-skel-row-gap">
          <SkeletonBlock width="92px" height="32px" radius="999px" />
          <SkeletonBlock width="88px" height="32px" radius="999px" />
          <SkeletonBlock width="96px" height="32px" radius="9px" />
        </div>
      </div>

      <div className="jt-skel-dash-main">
        <div className="jt-skel-row-between">
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", flex: 1 }}>
            <SkeletonBlock width="240px" height="26px" radius="8px" />
            <SkeletonBlock width="320px" height="14px" radius="6px" />
          </div>
          <SkeletonBlock width="168px" height="38px" radius="9px" />
        </div>

        <div className="jt-skel-kpi-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="jt-skel-card">
              <SkeletonBlock width="56%" height="12px" radius="6px" />
              <SkeletonBlock width="78%" height="26px" radius="8px" />
              <SkeletonBlock width="64%" height="12px" radius="6px" />
            </div>
          ))}
        </div>

        <div className="jt-skel-card">
          <div className="jt-skel-row-between">
            <SkeletonBlock width="210px" height="18px" radius="6px" />
            <SkeletonBlock width="120px" height="30px" radius="8px" />
          </div>
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} width="100%" height="44px" radius="8px" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminPageSkeleton() {
  return (
    <div
      className="jt-skel-admin-shell"
      role="status"
      aria-live="polite"
      aria-label="Memuat panel administrasi"
    >
      <div className="jt-skel-admin-sidebar">
        <SkeletonBlock width="160px" height="26px" radius="8px" />
        <SkeletonBlock width="100%" height="38px" radius="9px" />
        <SkeletonBlock width="100%" height="38px" radius="9px" />
        <SkeletonBlock width="100%" height="38px" radius="9px" />
        <SkeletonBlock width="100%" height="38px" radius="9px" />
      </div>

      <div className="jt-skel-admin-main">
        <div className="jt-skel-row-between">
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", flex: 1 }}>
            <SkeletonBlock width="260px" height="26px" radius="8px" />
            <SkeletonBlock width="340px" height="14px" radius="6px" />
          </div>
          <div className="jt-skel-row-gap">
            <SkeletonBlock width="110px" height="36px" radius="9px" />
            <SkeletonBlock width="130px" height="36px" radius="9px" />
          </div>
        </div>

        <div className="jt-skel-kpi-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="jt-skel-card">
              <SkeletonBlock width="58%" height="12px" radius="6px" />
              <SkeletonBlock width="72%" height="26px" radius="8px" />
              <SkeletonBlock width="70%" height="12px" radius="6px" />
            </div>
          ))}
        </div>

        <div className="jt-skel-card">
          <SkeletonBlock width="240px" height="18px" radius="6px" />
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBlock key={i} width="100%" height="46px" radius="8px" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function DocsPageSkeleton() {
  return (
    <div
      className="jt-skel-shell"
      role="status"
      aria-live="polite"
      aria-label="Memuat dokumentasi API"
    >
      <div className="jt-skel-dash-nav">
        <SkeletonBlock width="170px" height="24px" radius="8px" />
        <div className="jt-skel-row-gap">
          <SkeletonBlock width="84px" height="30px" radius="8px" />
          <SkeletonBlock width="96px" height="30px" radius="8px" />
        </div>
      </div>
      <div className="jt-skel-docs-wrap">
        <SkeletonBlock width="280px" height="28px" radius="8px" />
        <SkeletonBlock width="100%" height="58px" radius="12px" />
        <div className="jt-skel-row-gap">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBlock key={i} width="105px" height="34px" radius="8px" />
          ))}
        </div>
        <div className="jt-skel-card">
          <SkeletonBlock width="220px" height="18px" radius="6px" />
          <SkeletonBlock width="100%" height="190px" radius="10px" />
        </div>
      </div>
    </div>
  );
}

export function StatusPageSkeleton() {
  return (
    <div
      className="jt-skel-shell"
      role="status"
      aria-live="polite"
      aria-label="Memuat status infrastruktur"
    >
      <div className="jt-skel-dash-nav">
        <SkeletonBlock width="180px" height="24px" radius="8px" />
        <div className="jt-skel-row-gap">
          <SkeletonBlock width="92px" height="30px" radius="8px" />
          <SkeletonBlock width="96px" height="30px" radius="8px" />
        </div>
      </div>
      <div className="jt-skel-status-wrap">
        <div className="jt-skel-card">
          <SkeletonBlock width="190px" height="24px" radius="999px" />
          <SkeletonBlock width="320px" height="28px" radius="8px" />
          <SkeletonBlock width="78%" height="14px" radius="6px" />
          <div className="jt-skel-kpi-grid" style={{ marginTop: "8px" }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBlock key={i} width="100%" height="84px" radius="12px" />
            ))}
          </div>
        </div>
        <div className="jt-skel-card">
          <SkeletonBlock width="230px" height="20px" radius="6px" />
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonBlock key={i} width="100%" height="56px" radius="10px" />
          ))}
        </div>
      </div>
    </div>
  );
}
