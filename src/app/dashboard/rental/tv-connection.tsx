"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Lock, RefreshCw, Tv, Unlock } from "lucide-react";
import { showAlert } from "@/lib/ui/dialog";
import { STAFF_UNLOCK_MINUTES, type TvCommandKind } from "@/lib/tv/remote-command";
import { usePollingWhenVisible } from "@/lib/api/use-polling";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { minutesSince, tvConnState, type TvConnState } from "@/lib/tv/connection-rules";
import "@/lib/i18n/dict-tv-connection";

export interface TvConn {
  state: TvConnState;
  minutes: number | null;
  screenId: string;
  screenName: string;
  appVersion: string | null;
}

interface Row {
  unitId: string;
  screenId: string;
  screenName: string;
  isPaired: boolean;
  lastSeenAt: string | null;
  appVersion: string | null;
}

/**
 * Status sambungan NEXBILL TV per unit (lib/tv/connection-rules.ts), diperbarui tiap 15 detik.
 * Unit tanpa layar TV tidak ada di peta → tidak ada chip.
 */
export function useTvConnection(): Map<string, TvConn> {
  const [map, setMap] = useState<Map<string, TvConn>>(new Map());
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/tv/connection", { cache: "no-store" });
      if (!res.ok) return;
      const d = (await res.json()) as { serverTime: string; screens: Row[] };
      // Pakai jam server supaya jam komputer kasir yang melenceng tidak membuat TV tampak offline.
      const now = Date.parse(d.serverTime) || Date.now();
      const next = new Map<string, TvConn>();
      for (const r of d.screens) {
        const conn: TvConn = { state: tvConnState(r.lastSeenAt, now, r.isPaired), minutes: minutesSince(r.lastSeenAt, now), screenId: r.screenId, screenName: r.screenName, appVersion: r.appVersion };
        const prev = next.get(r.unitId);
        // Dua layar untuk satu unit: yang online yang dipakai.
        if (!prev || (prev.state !== "online" && conn.state === "online")) next.set(r.unitId, conn);
      }
      setMap(next);
    } catch {
      /* offline — chip terakhir dipertahankan */
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  usePollingWhenVisible(() => {
    void load();
  }, 15_000);
  return map;
}

/** "18 jam 36 mnt" / "2 hari 3 jam" — menit mentah (mis. 1116 mnt) sulit dibaca sekilas. */
function offlineDuration(minutes: number, t: (k: string, f: string) => string): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return t("tvConn.durMin", "{m} mnt").replace("{m}", String(m));
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? t("tvConn.durHourMin", "{h} jam {m} mnt").replace("{h}", String(h)).replace("{m}", String(r)) : t("tvConn.durHour", "{h} jam").replace("{h}", String(h));
  }
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return h ? t("tvConn.durDayHour", "{d} hari {h} jam").replace("{d}", String(d)).replace("{h}", String(h)) : t("tvConn.durDay", "{d} hari").replace("{d}", String(d));
}

/** Perintah dashboard → TV butuh aplikasi 1.2.8+ (lib/tv/remote-command.ts). */
function supportsCommands(version: string | null): boolean {
  if (!version) return false;
  const [a, b, c] = version.split(".").map((x) => parseInt(x, 10) || 0);
  return a > 1 || (a === 1 && (b > 2 || (b === 2 && c >= 8)));
}

/**
 * Kontrol NEXBILL TV dari dashboard (2026-12-07): sesi sudah diikuti TV otomatis dari kartu unit;
 * panel ini untuk tugas staf yang dulu harus pakai remote (buka layar game tanpa sesi, kunci, muat ulang).
 */
function TvControlPanel({ conn }: { conn: TvConn }) {
  const { t } = useDashboardLang();
  const [busy, setBusy] = useState(false);
  const send = async (kind: TvCommandKind, minutes?: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/tv/screens/${conn.screenId}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, minutes }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      await showAlert(res.ok ? t("tvConn.sent", "Perintah terkirim — TV menjalankannya dalam ±5 detik.") : out.error ?? "Error");
    } finally {
      setBusy(false);
    }
  };
  if (!supportsCommands(conn.appVersion)) {
    return <p className="text-[11px] leading-relaxed text-amber-300/90">{t("tvConn.needUpdate", "Perintah dari dashboard butuh aplikasi NEXBILL TV versi 1.2.8 atau lebih baru.")}</p>;
  }
  const btn = "inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-neutral-200 hover:border-cyan-400/40 disabled:opacity-50";
  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-relaxed text-neutral-400">{t("tvConn.controlHint", "Sesi (mulai, tambah waktu, jeda, akhiri) cukup dari kartu unit ini — TV mengikuti otomatis. Tombol di bawah untuk keperluan staf; remote TV hanya dipakai saat internet putus.")}</p>
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-200">
          <Unlock size={12} /> {t("tvConn.staffUnlock", "Buka layar game untuk staf")}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {STAFF_UNLOCK_MINUTES.map((m) => (
            <button key={m} type="button" disabled={busy} className={btn} onClick={() => void send("staffUnlock", m)}>
              {t("tvConn.minutes", "{n} mnt").replace("{n}", String(m))}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[10px] text-neutral-500">{t("tvConn.staffUnlockNote", "Tanpa sesi & tanpa tagihan — untuk tes konsol/update game. Tercatat di Audit Log.")}</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" disabled={busy} className={btn} onClick={() => void send("lock")}>
          <Lock size={12} /> {t("tvConn.lock", "Kunci ke screensaver")}
        </button>
        <button type="button" disabled={busy} className={btn} onClick={() => void send("refresh")}>
          <RefreshCw size={12} /> {t("tvConn.refresh", "Muat ulang layar TV")}
        </button>
      </div>
    </div>
  );
}

/**
 * Baris status NEXBILL TV di kartu unit — ditaruh di bawah tombol utama (Pilih Stasiun Ini / End Session),
 * dengan penanda merek "NEXBILL TV" supaya jelas bilik ini memakai aplikasi NEXBILL TV (bukan smart plug
 * atau Relay Agent). Unit tanpa layar NEXBILL TV tidak menampilkan apa pun.
 */
export function TvConnectionChip({ conn }: { conn: TvConn | undefined }) {
  const { t } = useDashboardLang();
  const [open, setOpen] = useState(false);
  if (!conn) return null;
  const online = conn.state === "online";
  const never = conn.state === "never";
  const status = online
    ? t("tvConn.online", "TV terhubung")
    : never
      ? t("tvConn.never", "TV belum dipasangkan")
      : t("tvConn.offlineFor", "TV offline {d}").replace("{d}", offlineDuration(conn.minutes ?? 0, t));
  const tone = online
    ? "border-emerald-400/25 bg-emerald-500/[0.06]"
    : never
      ? "border-amber-400/25 bg-amber-500/[0.06]"
      : "border-rose-400/30 bg-rose-500/[0.07]";
  const dot = online ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" : never ? "bg-amber-400" : "bg-rose-400";
  const text = online ? "text-emerald-300" : never ? "text-amber-300" : "text-rose-300";
  return (
    <div className={`rounded-lg border text-[11px] ${tone}`}>
    <div
      className="flex items-center gap-2 px-2 py-1.5"
      title={`${conn.screenName}${conn.appVersion ? ` · NEXBILL TV ${conn.appVersion}` : ""}`}
    >
      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-cyan-500/15 border border-cyan-400/30 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-cyan-200">
        <Tv size={10} /> NEXBILL TV
      </span>
      <span className={`inline-flex min-w-0 items-center gap-1.5 font-semibold ${text}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
        <span className="truncate">{status}</span>
      </span>
      {conn.appVersion && <span className="ml-auto shrink-0 text-[10px] text-neutral-500">v{conn.appVersion}</span>}
      {online && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`${conn.appVersion ? "" : "ml-auto "}inline-flex shrink-0 items-center gap-0.5 rounded border border-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-200 hover:border-cyan-400/40`}
        >
          {t("tvConn.control", "Kontrol TV")} <ChevronDown size={10} className={open ? "rotate-180" : ""} />
        </button>
      )}
    </div>
    {online && open && (
      <div className="border-t border-white/10 px-2 py-2">
        <TvControlPanel conn={conn} />
      </div>
    )}
    </div>
  );
}
