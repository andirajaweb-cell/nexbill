"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isMarketingPage } from "@/lib/analytics/google-ads";
import { CLARITY_ENABLED, loadClarity } from "@/lib/analytics/clarity";

const CONSENT_COOKIE = /(?:^|; )nb_cookie_consent=accepted(?:;|$)/;

/**
 * Microsoft Clarity — lihat lib/analytics/clarity.ts. Hanya di halaman pemasaran, dimuat saat
 * browser idle (maks. 4 detik setelah halaman tampil) supaya tidak bersaing dengan render pertama.
 */
export function ClarityTag() {
  const pathname = usePathname();
  useEffect(() => {
    if (!CLARITY_ENABLED || typeof window === "undefined") return;
    if (!isMarketingPage(window.location.hostname, pathname ?? "/")) return;
    const start = () => loadClarity(CONSENT_COOKIE.test(document.cookie));
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(start, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(start, 2500);
    return () => window.clearTimeout(t);
  }, [pathname]);
  return null;
}
