"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Bilah progres tipis (2.5px) di bagian atas viewport untuk memberikan
 * umpan balik instan saat user berpindah antar halaman App Router.
 */
export function NavigationProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() || ""}`;

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const trickleRef = useRef<number | null>(null);
  const hideRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const prevRouteRef = useRef(routeKey);

  const clearTimers = useCallback(() => {
    if (trickleRef.current !== null) {
      window.clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (hideRef.current !== null) {
      window.clearTimeout(hideRef.current);
      hideRef.current = null;
    }
  }, []);

  const completeNavigation = useCallback(() => {
    clearTimers();
    if (!activeRef.current) return;
    activeRef.current = false;
    setProgress(100);
    hideRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 220);
  }, [clearTimers]);

  const startNavigation = useCallback(() => {
    clearTimers();
    activeRef.current = true;
    setVisible(true);
    setProgress(22);

    trickleRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 86) return prev;
        const step = prev < 50 ? 12 : prev < 75 ? 6 : 2;
        return Math.min(86, prev + step);
      });
    }, 180);

    // Safety guard bila navigasi dibatalkan atau gagal
    hideRef.current = window.setTimeout(() => {
      completeNavigation();
    }, 8000);
  }, [clearTimers, completeNavigation]);

  useEffect(() => {
    if (prevRouteRef.current !== routeKey) {
      prevRouteRef.current = routeKey;
      const doneTimer = window.setTimeout(() => {
        completeNavigation();
      }, 0);
      return () => window.clearTimeout(doneTimer);
    }
    return undefined;
  }, [routeKey, completeNavigation]);

  useEffect(() => {
    const onDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      try {
        const destUrl = new URL(anchor.href, window.location.origin);
        if (destUrl.origin !== window.location.origin) return;
        const sameLocation =
          destUrl.pathname === window.location.pathname && destUrl.search === window.location.search;
        if (sameLocation) return;
        startNavigation();
      } catch {
        /* abaikan URL non-standar */
      }
    };

    document.addEventListener("click", onDocumentClick, true);
    return () => {
      document.removeEventListener("click", onDocumentClick, true);
      clearTimers();
    };
  }, [clearTimers, startNavigation]);

  return (
    <div
      className={`jt-nav-progress ${visible ? "is-visible" : ""}`}
      aria-hidden="true"
    >
      <div className="jt-nav-progress-bar" style={{ width: `${progress}%` }} />
    </div>
  );
}
