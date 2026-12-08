"use client";
import { useCallback, useEffect, useState } from "react";
import { showAlert } from "@/lib/ui/dialog";

/** Klien kecil untuk /api/platform-admin/seo (GET view, POST action) dengan pesan galat yang ramah. */
export async function seoGet<T>(view: string, extra = ""): Promise<T | null> {
  try {
    const res = await fetch(`/api/platform-admin/seo?view=${view}${extra}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      await showAlert(data.error ?? "Gagal memuat data AI SEO.");
      return null;
    }
    return data as T;
  } catch {
    await showAlert("Gagal terhubung ke server.");
    return null;
  }
}

export async function seoPost<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T | null> {
  try {
    const res = await fetch("/api/platform-admin/seo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      await showAlert(data.error ?? "Aksi gagal.");
      return null;
    }
    return data as T;
  } catch {
    await showAlert("Gagal terhubung ke server.");
    return null;
  }
}

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—");

export const INTENT_LABEL: Record<string, string> = { informational: "Info", commercial: "Komersial", transactional: "Transaksi", navigational: "Navigasi" };
export const KW_STATUS_LABEL: Record<string, string> = { new: "Baru", planned: "Direncanakan", content: "Sudah ada konten", ignored: "Diabaikan" };
export const CONTENT_STATUS_LABEL: Record<string, string> = { draft: "Draf", approved: "Disetujui", published: "Terbit", archived: "Diarsipkan" };
export const DIST_STATUS_LABEL: Record<string, string> = { queued: "Antre", sent: "Dikirim ke n8n", posted: "Terposting", failed: "Gagal", skipped: "Dilewati" };
export const CHANNEL_LABEL: Record<string, string> = { website: "Website", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", x: "X" };
export const OUTREACH_KIND_LABEL: Record<string, string> = { guest_post: "Guest post", directory: "Direktori", community: "Komunitas", partner: "Partner", media: "Media", youtube: "YouTube" };
export const OUTREACH_STATUS_LABEL: Record<string, string> = { idea: "Ide", drafted: "Draf pitch", sent: "Terkirim", replied: "Dibalas", won: "Dapat backlink", lost: "Gagal" };

export const scoreTone = (n: number) => (n >= 80 ? "text-emerald-300" : n >= 60 ? "text-amber-300" : "text-rose-300");

/** Muat satu view; panggil reload() setelah aksi untuk memuat ulang. */
export function useSeoView<T>(view: string, extra = ""): [T | null, () => void] {
  const [data, setData] = useState<T | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let off = false;
    seoGet<T>(view, extra).then((d) => {
      if (!off && d) setData(d);
    });
    return () => {
      off = true;
    };
  }, [view, extra, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return [data, reload];
}
