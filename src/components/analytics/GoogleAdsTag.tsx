"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ADS_CONVERSION_SEND_TO, ADS_ENABLED, ADS_GOOGLE_TAG_ID, ADS_ID, type AdsVisitPayload, isMarketingPage } from "@/lib/analytics/google-ads";

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[]; __nbAdsLoaded?: boolean };

const SESSION_KEY = "nb_ads_visit_sent";
const CONSENT_COOKIE = /(?:^|; )nb_cookie_consent=accepted(?:;|$)/;

/** Pasang gtag.js (Google tag + config Google Ads) sekali per halaman. */
function loadTag(w: GtagWindow) {
  if (w.__nbAdsLoaded) return;
  w.__nbAdsLoaded = true;
  w.dataLayer = w.dataLayer || [];
  // gtag() + Consent Mode default sudah dipasang root layout (lib/analytics/google-tag.ts); cadangan bila belum.
  if (!w.gtag) {
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params -- format resmi gtag memakai objek arguments
      (w.dataLayer as unknown[]).push(arguments);
    };
    w.gtag("js", new Date());
  }
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ADS_GOOGLE_TAG_ID)}`;
  document.head.appendChild(s);
  w.gtag("config", ADS_GOOGLE_TAG_ID);
  w.gtag("config", ADS_ID);
}

/**
 * Google tag Google Ads + konversi "kunjungan situs" — HANYA di halaman pemasaran nexbill.id
 * (lihat isMarketingPage). Konversi dikirim sekali per sesi browser, lalu kunjungan yang sama
 * dicatat ke /api/marketing/visit supaya bisa dipantau di Platform Admin › Google Ads.
 * Consent Mode tetap berlaku: tanpa persetujuan cookie Google hanya menerima ping tanpa cookie.
 */
export function GoogleAdsTag() {
  const pathname = usePathname();

  useEffect(() => {
    if (!ADS_ENABLED || typeof window === "undefined") return;
    if (!isMarketingPage(window.location.hostname, pathname ?? "/")) return;
    const w = window as GtagWindow;
    loadTag(w);

    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // penyimpanan diblokir: tetap kirim, paling banyak sekali per muat halaman
    }

    const consent = CONSENT_COOKIE.test(document.cookie);
    w.gtag?.("event", "conversion", { send_to: ADS_CONVERSION_SEND_TO, value: 1.0, currency: "IDR" });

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
