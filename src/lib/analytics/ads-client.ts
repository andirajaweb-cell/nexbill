"use client";
/**
 * Pengirim konversi Google Ads di browser (2026-12-06). Dipakai oleh:
 * - GoogleAdsTag (kunjungan halaman pemasaran + klik lead: WhatsApp / demo / daftar),
 * - /daftar (Sign-up, setelah outlet berhasil dibuat),
 * - /dashboard/billing (Purchase, saat tagihan langganan/toko lunas).
 *
 * Setiap konversi SELALU didorong juga ke dataLayer sebagai event (nb_lead / sign_up / purchase)
 * supaya bisa dipakai di Google Tag Manager tanpa ubah kode. Konversi gtag ke Google Ads hanya
 * dikirim bila labelnya ada (lib/analytics/google-ads.ts) dan hanya di host nexbill.id /
 * dashboard.nexbill.id. Consent Mode tetap berlaku (lib/analytics/google-tag.ts).
 */
import {
  ADS_ENABLED,
  ADS_GOOGLE_TAG_ID,
  ADS_ID,
  ADS_LEAD_SEND_TO,
  ADS_PURCHASE_SEND_TO,
  ADS_SIGNUP_SEND_TO,
  isAdsConversionHost,
  type LeadKind,
} from "./google-ads";

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[]; __nbAdsLoaded?: boolean };

function addScript(src: string) {
  if (document.querySelector(`script[src="${src}"]`)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/**
 * Pasang tag Google Ads sekali per halaman:
 * - container Google tag akun Ads (GTM-…) lewat gtm.js — persis seperti petunjuk "Install manually"
 *   di Google Ads (sebelumnya keliru dimuat lewat gtag/js, sehingga Google menandai "Misconfigured");
 * - gtag.js untuk ID Google Ads (AW-…) supaya perintah gtag('config') & event konversi diproses.
 */
export function ensureAdsTag(): GtagWindow | null {
  if (typeof window === "undefined" || !ADS_ENABLED) return null;
  const w = window as GtagWindow;
  if (!isAdsConversionHost(w.location.hostname)) return null;
  w.dataLayer = w.dataLayer || [];
  if (!w.gtag) {
    // Cadangan bila bootstrap root layout (google-tag.ts) belum terpasang.
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params -- format resmi gtag memakai objek arguments
      (w.dataLayer as unknown[]).push(arguments);
    };
    w.gtag("js", new Date());
  }
  if (w.__nbAdsLoaded) return w;
  w.__nbAdsLoaded = true;
  if (/^GTM-[A-Z0-9]+$/.test(ADS_GOOGLE_TAG_ID)) addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(ADS_GOOGLE_TAG_ID)}`);
  addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ADS_ID)}`);
  w.gtag("config", ADS_ID);
  return w;
}

function pushDataLayer(event: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  const w = window as GtagWindow;
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push(event);
}

/** Klik lead di halaman pemasaran (WhatsApp, demo, mulai daftar). */
export function trackLead(kind: LeadKind, path: string) {
  pushDataLayer({ event: "nb_lead", lead_type: kind, page_path: path });
  const w = ensureAdsTag();
  if (w && ADS_LEAD_SEND_TO) w.gtag?.("event", "conversion", { send_to: ADS_LEAD_SEND_TO, value: 1.0, currency: "IDR" });
}

/** Pendaftaran outlet berhasil. transactionId = id outlet (Google memakai ini untuk dedup). */
export function trackSignUp(transactionId: string | null | undefined) {
  pushDataLayer({ event: "sign_up", method: "nexbill_wizard" });
  const w = ensureAdsTag();
  if (w && ADS_SIGNUP_SEND_TO) {
    w.gtag?.("event", "conversion", { send_to: ADS_SIGNUP_SEND_TO, value: 1.0, currency: "IDR", ...(transactionId ? { transaction_id: transactionId } : {}) });
  }
}

/** Tagihan lunas. Nilai dalam IDR; transactionId = id tagihan (dedup di Google). */
export function trackPurchase(transactionId: string, value: number) {
  pushDataLayer({ event: "purchase", ecommerce: { transaction_id: transactionId, value, currency: "IDR" } });
  const w = ensureAdsTag();
  if (w && ADS_PURCHASE_SEND_TO) w.gtag?.("event", "conversion", { send_to: ADS_PURCHASE_SEND_TO, value, currency: "IDR", transaction_id: transactionId });
}

const REPORTED_KEY = "nb_ads_purchase_reported";

/** Id tagihan yang sudah dilaporkan dari browser ini (localStorage; aman bila diblokir). */
export function reportedPurchaseIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(REPORTED_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function rememberPurchaseIds(ids: string[]) {
  try {
    const all = [...reportedPurchaseIds(), ...ids].slice(-100);
    window.localStorage.setItem(REPORTED_KEY, JSON.stringify(all));
  } catch {
    // penyimpanan diblokir — Google tetap mendedup lewat transaction_id
  }
}
