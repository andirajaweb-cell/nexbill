"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth/client";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-shell";

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  imageUrl?: string | null;
}

// Display labels resolved via t() inside the component (hooks can't run at module scope) — see
// SEVERITY_LABEL_KEY below.
const SEVERITY_STYLE: Record<string, { border: string; badge: string }> = {
  info: { border: "border-cyan-500/40", badge: "bg-cyan-500/15 text-cyan-300" },
  warning: { border: "border-amber-500/40", badge: "bg-amber-500/15 text-amber-300" },
  critical: { border: "border-rose-500/40", badge: "bg-rose-500/15 text-rose-300" },
};
const SEVERITY_LABEL_KEY: Record<string, { key: string; fallback: string }> = {
  info: { key: "announcement.severityInfo", fallback: "Info" },
  warning: { key: "announcement.severityWarning", fallback: "Peringatan" },
  critical: { key: "announcement.severityCritical", fallback: "Penting" },
};

/**
 * One-time popup for platform-broadcast announcements (see platformAnnouncements in
 * src/db/schema.ts) — mounted once in the outlet dashboard's root layout so it can interrupt any
 * page on load. Queues multiple undismissed announcements one at a time (dismissing one reveals
 * the next) rather than stacking them. Dismissing POSTs the same `announcement:{id}` key the
 * notification bell uses, so it disappears from both places at once.
 */
export function AnnouncementPopup() {
  const { t } = useDashboardLang();
  const { user } = useAuth();
  const [queue, setQueue] = useState<AnnouncementItem[]>([]);
  const [dismissing, setDismissing] = useState(false);
  // Gambar penuh (lightbox): banner pengumuman sering berisi teks kecil — di HP tetap bisa dibaca.
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!user) return;
    fetch("/api/announcements/active")
      .then((r) => r.json())
      .then((d) => setQueue(d?.items ?? []))
      .catch(() => {});
  }, [user]);

  const current = queue[0];
  if (!current) return null;

  const dismiss = async () => {
    setDismissing(true);
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: `announcement:${current.id}` }),
      });
      setQueue((prev) => prev.slice(1));
      setZoomed(false);
    } finally {
      setDismissing(false);
    }
  };

  const style = SEVERITY_STYLE[current.severity] ?? SEVERITY_STYLE.info;
  const severityLabelMeta = SEVERITY_LABEL_KEY[current.severity] ?? SEVERITY_LABEL_KEY.info;

  const hasImage = !!current.imageUrl;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6">
      {/*
        Lebar mengikuti layar (2026-12-13): dulu max-w-md (448px) + aspect-video + object-cover, sehingga
        banner terpotong dan teksnya tidak terbaca di laptop/PC. Kini pengumuman bergambar melebar
        bertahap (HP penuh → tablet 640px → laptop 768px → PC 896px), gambar tampil utuh
        (object-contain, tinggi maks. mengikuti layar), dan kartu bisa digulir bila layar pendek.
      */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-title"
        className={`flex w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex-col rounded-2xl border ${style.border} bg-[#0b0f1e] shadow-2xl overflow-hidden ${
          hasImage ? "max-w-full sm:max-w-xl md:max-w-2xl lg:max-w-3xl xl:max-w-4xl" : "max-w-md"
        }`}
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          {hasImage && (
            <button
              type="button"
              onClick={() => setZoomed(true)}
              className="group relative block w-full bg-neutral-950 cursor-zoom-in"
              aria-label={t("announcement.zoomHint", "Ketuk gambar untuk memperbesar")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={current.imageUrl as string}
                alt={current.title}
                className="mx-auto block h-auto w-full max-h-[55dvh] sm:max-h-[60dvh] object-contain"
              />
              <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-neutral-200 opacity-90 group-hover:opacity-100">
                ⤢ {t("announcement.zoomHint", "Ketuk gambar untuk memperbesar")}
              </span>
            </button>
          )}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <span className={`text-[10px] px-1.5 py-0.5 rounded ${style.badge}`}>{t(severityLabelMeta.key, severityLabelMeta.fallback)}</span>
              <span className="text-[10px] text-neutral-500 uppercase tracking-wide">{t("announcement.fromNexbill", "Pengumuman dari NEXBILL")}</span>
            </div>
            <h2 id="announcement-title" className="text-base sm:text-lg font-semibold text-neutral-100">{current.title}</h2>
            <p className="text-sm sm:text-[15px] text-neutral-400 whitespace-pre-line leading-relaxed">{current.message}</p>
          </div>
        </div>
        {/* Tombol selalu terlihat di bawah, walau isi digulir. */}
        <div className="flex items-center justify-between gap-3 border-t border-white/5 px-4 py-3 sm:px-5">
          {queue.length > 1 ? (
            <span className="text-xs text-neutral-600">{t("announcement.moreQueued", "{n} pengumuman lain menyusul").replace("{n}", String(queue.length - 1))}</span>
          ) : (
            <span />
          )}
          <Button onClick={dismiss} disabled={dismissing}>
            {dismissing ? "..." : t("announcement.gotIt", "Mengerti")}
          </Button>
        </div>
      </div>

      {zoomed && hasImage && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/95 p-2 sm:p-6" onClick={() => setZoomed(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.imageUrl as string} alt={current.title} className="max-h-full max-w-full object-contain" />
          <button
            type="button"
            onClick={() => setZoomed(false)}
            className="absolute right-3 top-3 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20"
            aria-label={t("announcement.closeImage", "Tutup gambar")}
          >
            ✕ {t("announcement.closeImage", "Tutup gambar")}
          </button>
        </div>
      )}
    </div>
  );
}
