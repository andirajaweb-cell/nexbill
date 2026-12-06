"use client";
import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Video dekoratif yang HEMAT KUOTA (2026-12-06, optimasi pengunjung Google Ads di HP).
 *
 * Sebelumnya beranda memasang <video autoPlay> untuk 14+ klip sekaligus; autoPlay memaksa browser
 * mengunduh semuanya saat halaman dibuka — terukur ±32 MB dan LCP ±5,3 detik di layar HP. Komponen
 * ini:
 * - tidak memasang `src` sampai video mendekati layar (IntersectionObserver, margin 300px);
 * - memutar hanya selama terlihat, dan menjeda saat keluar layar;
 * - bila `watchAncestor` diisi (mis. ".solusi-panel"), juga menunggu panel itu tidak
 *   `visibility:hidden` — panel SOLUSI ditumpuk dan hanya satu yang tampil;
 * - `skipOnPhone`: di layar ≤767px video tidak pernah dimuat (cukup poster/latar);
 * - menghormati Data Saver (navigator.connection.saveData) dan prefers-reduced-motion.
 */
export interface LazyVideoProps {
  src: string;
  poster?: string;
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  ariaLabel?: string;
  ariaHidden?: boolean;
  watchAncestor?: string;
  skipOnPhone?: boolean;
}

type NavConn = Navigator & { connection?: { saveData?: boolean } };

export function LazyVideo({ src, poster, className, style, width, height, ariaLabel, ariaHidden, watchAncestor, skipOnPhone }: LazyVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v || typeof window === "undefined") return;
    if ((navigator as NavConn).connection?.saveData) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (skipOnPhone && window.matchMedia("(max-width: 767px)").matches) return;

    let inView = false;
    const ancestor = watchAncestor ? (v.closest(watchAncestor) as HTMLElement | null) : null;

    const sync = () => {
      const shown = !ancestor || getComputedStyle(ancestor).visibility !== "hidden";
      if (inView && shown) {
        if (!v.getAttribute("src")) {
          v.setAttribute("src", src);
          v.load();
        }
        v.play().catch(() => {});
      } else if (!v.paused) {
        v.pause();
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting);
        sync();
      },
      { rootMargin: "300px 0px" }
    );
    io.observe(v);

    let mo: MutationObserver | null = null;
    if (ancestor) {
      mo = new MutationObserver(sync);
      mo.observe(ancestor, { attributes: true, attributeFilter: ["style", "class"] });
    }

    return () => {
      io.disconnect();
      mo?.disconnect();
    };
  }, [src, watchAncestor, skipOnPhone]);

  return (
    <video
      ref={ref}
      poster={poster}
      className={className}
      style={style}
      width={width}
      height={height}
      muted
      loop
      playsInline
      preload="none"
      aria-label={ariaLabel}
      aria-hidden={ariaHidden || undefined}
    />
  );
}
