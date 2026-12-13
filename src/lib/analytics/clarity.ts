/**
 * Microsoft Clarity (heatmap & rekaman sesi) — 2026-12-13, proyek dari Bing Webmaster Tools.
 *
 * Aturan:
 *  - HANYA halaman pemasaran nexbill.id (isMarketingPage, sama dengan Google Ads). Dashboard TIDAK
 *    direkam: layarnya berisi data pelanggan, transaksi, dan keuangan outlet.
 *  - Dimuat SETELAH halaman tampil & idle — tidak boleh menambah LCP/INP beranda.
 *  - Ikut banner cookie (`nb_cookie_consent`): sebelum Terima → Clarity ConsentV2 "denied" (tanpa
 *    cookie); Terima/Tolak di banner memperbarui statusnya.
 */
export const CLARITY_ID = (process.env.NEXT_PUBLIC_CLARITY_ID ?? "zsc932bvg1").trim();
export const CLARITY_ENABLED = /^[a-z0-9]{6,20}$/i.test(CLARITY_ID);

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
type ClarityWindow = Window & { clarity?: ClarityFn };

/** Status ConsentV2 dari pilihan banner. */
export function clarityConsent(choice: "accepted" | "declined" | null) {
  const v = choice === "accepted" ? "granted" : "denied";
  return { ad_Storage: v, analytics_Storage: v };
}

/** Antrean clarity() + skrip tag (setara potongan resmi Clarity, tanpa inline script). */
export function loadClarity(consentAccepted: boolean) {
  if (!CLARITY_ENABLED || typeof window === "undefined" || typeof document === "undefined") return;
  const w = window as ClarityWindow;
  if (!w.clarity) {
    const fn: ClarityFn = (...args: unknown[]) => {
      (fn.q = fn.q || []).push(args);
    };
    w.clarity = fn;
  }
  w.clarity("consentv2", clarityConsent(consentAccepted ? "accepted" : null));
  if (document.getElementById("nb-clarity")) return;
  const s = document.createElement("script");
  s.id = "nb-clarity";
  s.async = true;
  s.src = `https://www.clarity.ms/tag/${encodeURIComponent(CLARITY_ID)}?ref=bwt`;
  document.head.appendChild(s);
}

/** Dipanggil banner cookie saat pengunjung memilih Terima/Tolak. */
export function updateClarityConsent(choice: "accepted" | "declined") {
  if (typeof window === "undefined") return;
  (window as ClarityWindow).clarity?.("consentv2", clarityConsent(choice));
}
