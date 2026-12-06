"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ADS_ENABLED, ADS_PAGEVIEW_SEND_TO, type AdsVisitPayload, isMarketingPage, leadKindOfHref } from "@/lib/analytics/google-ads";
import { ensureAdsTag, trackLead } from "@/lib/analytics/ads-client";

const SESSION_KEY = "nb_ads_visit_sent";
const CONSENT_COOKIE = /(?:^|; )nb_cookie_consent=accepted(?:;|$)/;

/**
 * Google tag Google Ads + konversi "kunjungan situs" (Page view, bila labelnya diisi) — HANYA di halaman pemasaran nexbill.id
 * (lihat isMarketingPage). Konversi dikirim sekali per sesi browser, lalu kunjungan yang sama
 * dicatat ke /api/marketing/visit supaya bisa dipantau di Platform Admin › Google Ads.
 * Klik WhatsApp / demo / daftar di halaman pemasaran dicatat sebagai lead (trackLead) lewat satu
 * pendengar klik di dokumen — halaman baru tidak perlu kode tambahan.
 * Consent Mode tetap berlaku: tanpa persetujuan cookie Google hanya menerima ping tanpa cookie.
 */
export function GoogleAdsTag() {
  const pathname = usePathname();

  // Lead: satu pendengar klik untuk semua tautan WhatsApp / demo / daftar.
  useEffect(() => {
    if (!ADS_ENABLED || typeof window === "undefined") return;
    if (!isMarketingPage(window.location.hostname, window.location.pathname)) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const kind = (a.dataset.nbLead as ReturnType<typeof leadKindOfHref>) || leadKindOfHref(a.getAttribute("href"));
      if (kind) trackLead(kind, window.location.pathname);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [pathname]);

  useEffect(() => {
    if (!ADS_ENABLED || typeof window === "undefined") return;
    if (!isMarketingPage(window.location.hostname, pathname ?? "/")) return;
    const w = ensureAdsTag();
    if (!w) return;

    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // penyimpanan diblokir: tetap kirim, paling banyak sekali per muat halaman
    }

    const consent = CONSENT_COOKIE.test(document.cookie);
    // Page view hanya bila labelnya diisi (lib/analytics/google-ads.ts) — bukan label Submit lead form.
    if (ADS_PAGEVIEW_SEND_TO) w.gtag?.("event", "conversion", { send_to: ADS_PAGEVIEW_SEND_TO, value: 1.0, currency: "IDR" });

    const q = new URLSearchParams(window.location.search);
    let referrerHost: string | null = null;
    try {
      referrerHost = document.referrer ? new URL(document.referrer).hostname : null;
    } catch {
      referrerHost = null;
    }
    const payload: AdsVisitPayload = {
      path: pathname ?? "/",
      referrerHost,
      utmSource: q.get("utm_source"),
      utmMedium: q.get("utm_medium"),
      utmCampaign: q.get("utm_campaign"),
      fromAds: q.has("gclid") || q.has("gbraid") || q.has("wbraid"),
      consent,
      device: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "mobile" : "desktop",
    };
    fetch("/api/marketing/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), keepalive: true }).catch(() => {});
  }, [pathname]);

  return null;
}
