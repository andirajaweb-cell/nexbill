"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isAdsConversionHost, isMarketingPage } from "@/lib/analytics/google-ads";
import { ensureChatgptPixel, hasConsent, loadChatgptAdsConfig } from "@/lib/analytics/chatgpt-ads-client";

/**
 * Pixel ChatGPT Ads (lib/analytics/chatgpt-ads.ts): halaman pemasaran nexbill.id (tempat iklan
 * mendarat — pixel menyimpan oppref), halaman Daftar, dan Tagihan. Tidak di halaman outlet/aplikasi
 * lain, dan hanya setelah pengunjung menyetujui cookie. Diatur di Platform Admin › ChatGPT Ads.
 */
export function ChatGptAdsPixel() {
  const pathname = usePathname();
  useEffect(() => {
    if (typeof window === "undefined" || !hasConsent()) return;
    const host = window.location.hostname;
    const path = pathname ?? "/";
    const wanted = isMarketingPage(host, path) || (isAdsConversionHost(host) && (path === "/daftar" || path.startsWith("/dashboard/billing")));
    if (!wanted) return;
    loadChatgptAdsConfig().then((cfg) => {
      if (cfg) ensureChatgptPixel(cfg);
    });
  }, [pathname]);
  return null;
}
