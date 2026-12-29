"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isMarketingPage, leadKindOfHref } from "@/lib/analytics/google-ads";
import { ATTR_COOKIE, ATTR_COOKIE_DAYS, ATTR_PARAM, decodeAttribution, encodeAttribution, mergeTouch, touchFrom, type Attribution } from "@/lib/analytics/attribution";
import { CONSENT_RE, cookieValue } from "@/lib/analytics/chatgpt-ads";

/** Asal pengunjung untuk muat halaman ini (di memori saja sampai cookie disetujui). */
let current: Attribution | null = null;
let captured = false;

function capture() {
  if (captured) return;
  captured = true;
  let referrerHost: string | null = null;
  try {
    referrerHost = document.referrer ? new URL(document.referrer).hostname : null;
  } catch {
    referrerHost = null;
  }
  const saved = decodeAttribution(cookieValue(document.cookie, ATTR_COOKIE));
  current = mergeTouch(saved, touchFrom({ search: window.location.search, referrerHost, path: window.location.pathname, now: new Date().toISOString() }));
}

/** Simpan ke cookie bersama nexbill.id + dashboard.nexbill.id — hanya setelah pengunjung menyetujui cookie. */
function persistIfConsented() {
  if (!current || !CONSENT_RE.test(document.cookie)) return;
  document.cookie = `${ATTR_COOKIE}=${encodeURIComponent(encodeAttribution(current))}; domain=.nexbill.id; path=/; max-age=${ATTR_COOKIE_DAYS * 86400}; samesite=lax; secure`;
}

/**
 * Mencatat asal pengunjung situs pemasaran dan membawanya ke halaman Daftar (lib/analytics/attribution.ts).
 * Tautan Daftar diberi parameter nb_src saat diklik, jadi asalnya tetap terbawa walau cookie ditolak.
 */
export function AttributionCapture() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isMarketingPage(window.location.hostname, pathname ?? "/")) return;
    capture();
    persistIfConsented();
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!isMarketingPage(window.location.hostname, window.location.pathname)) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || leadKindOfHref(a.getAttribute("href")) !== "signup_start") return;
      capture();
      persistIfConsented();
      if (!current) return;
      const url = new URL(a.href, window.location.href);
      url.searchParams.set(ATTR_PARAM, encodeAttribution(current));
      a.href = url.toString();
      // next/link memakai prop href-nya sendiri, bukan atribut DOM — klik biasa diarahkan langsung di sini.
      // (Daftar ada di host dashboard, jadi perpindahannya memang selalu muat halaman penuh.)
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && (!a.target || a.target === "_self")) {
        e.preventDefault();
        window.location.assign(url.toString());
      }
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
