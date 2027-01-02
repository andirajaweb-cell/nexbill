"use client";

import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, ExternalLink, Maximize, Minimize, RefreshCw, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CCTV_LAYOUTS, toLayout, wallPage, type CctvLayout } from "@/lib/cctv/protocol";
import type { CameraView, CctvAgentView, IceServer } from "@/lib/cctv/service";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-cctv";
import { useCctvStream } from "./useCctvStream";

export interface CctvData {
  outletId: string;
  cameras: CameraView[];
  agents: CctvAgentView[];
  canManage: boolean;
  iceServers: IceServer[];
}

const GRID: Record<CctvLayout, string> = {
  1: "grid-cols-1 grid-rows-1",
  4: "grid-cols-2 grid-rows-2",
  6: "grid-cols-3 grid-rows-3",
  9: "grid-cols-3 grid-rows-3",
  16: "grid-cols-4 grid-rows-4",
};

const LAYOUT_KEY = "nexbill-cctv-layout";
const readLayout = (): CctvLayout => {
  try {
    return toLayout(localStorage.getItem(LAYOUT_KEY)) ?? 4;
  } catch {
    return 4;
  }
};

function CameraTile({ camera, quality, iceServers, onOpen, onClose }: { camera: CameraView; quality: "main" | "sub"; iceServers: IceServer[]; onOpen?: () => void; onClose?: () => void }) {
  const { t } = useDashboardLang();
  const big = !!onClose;
  const { videoRef, phase, problem, retry } = useCctvStream({ cameraId: camera.id, quality, iceServers, withAudio: big });
  const [muted, setMuted] = useState(true);
  const message =
    problem?.kind === "server"
      ? problem.message
      : problem?.kind === "p2p"
        ? t("cctv.err.p2p", "Video tidak bisa lewat jaringan ini. Coba WiFi lain, atau tonton dari jaringan outlet.")
        : problem?.kind === "codec"
          ? t("cctv.err.codec", "Kamera tersambung tetapi gambarnya tidak bisa diputar. Ubah format video kamera ke H.264.")
          : null;
  const btn = "rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80";

  return (
    <div className="group relative h-full w-full min-h-0 min-w-0 overflow-hidden bg-black">
      <video ref={videoRef} autoPlay playsInline muted={muted} className="h-full w-full object-contain" />
      {onOpen && <button type="button" onClick={onOpen} className="absolute inset-0" aria-label={t("cctv.enlarge", "Perbesar {name}").replace("{name}", camera.name)} />}
      {phase !== "live" && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-black/60 px-2 pb-1 pt-7 text-center text-[11px] leading-tight text-neutral-300">
          <span className="line-clamp-3 max-w-sm" title={message ?? undefined}>{phase === "error" && message ? message : t("cctv.connecting", "Menyambungkan...")}</span>
          {phase === "error" && (
            <button type="button" onClick={retry} className="pointer-events-auto relative inline-flex shrink-0 items-center gap-1 rounded-md border border-white/20 px-2 py-0.5 text-white hover:bg-white/10">
              <RefreshCw size={12} /> {t("cctv.retry", "Coba lagi")}
            </button>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute left-1.5 top-1.5 flex max-w-[85%] items-center gap-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
        <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", phase === "live" ? "bg-emerald-400" : phase === "error" ? "bg-rose-400" : "animate-pulse bg-amber-300")} />
        <span className="truncate">{camera.name}</span>
      </div>
      {onClose && (
        <div className="absolute right-2 top-2 flex gap-2">
          <button type="button" className={btn} onClick={() => setMuted((m) => !m)} aria-label={muted ? t("cctv.soundOn", "Nyalakan suara") : t("cctv.soundOff", "Matikan suara")}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button type="button" className={btn} onClick={onClose} aria-label={t("cctv.back", "Kembali ke layar split")}>
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Layar split. `standalone` = jendela /cctv: memenuhi jendela, tombol menghilang saat tidak dipakai. */
export function CctvWall({ data, standalone = false }: { data: CctvData; standalone?: boolean }) {
  const { t } = useDashboardLang();
  const rootRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<CctvLayout>(4);
  const [pageWanted, setPage] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);

  useEffect(() => setLayout(readLayout()), []);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  useEffect(() => {
    if (!focusId) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && setFocusId(null);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [focusId]);

  const immersive = standalone || full;
  useEffect(() => {
    if (!immersive) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 4000);
    };
    wake();
    for (const ev of ["pointermove", "pointerdown", "keydown"]) window.addEventListener(ev, wake);
    return () => {
      clearTimeout(timer);
      for (const ev of ["pointermove", "pointerdown", "keydown"]) window.removeEventListener(ev, wake);
    };
  }, [immersive]);

  // Monitor CCTV tidak boleh mati sendiri. Kunci dilepas browser saat tab disembunyikan, jadi diminta lagi.
  useEffect(() => {
    if (!immersive || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const ask = () => {
      if (!document.hidden) navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => undefined);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      lock?.release().catch(() => undefined);
    };
  }, [immersive]);

  const { items, page, pages } = wallPage(data.cameras, layout, pageWanted);
  const focus = data.cameras.find((c) => c.id === focusId) ?? null;
  const chooseLayout = (l: CctvLayout) => {
    // Kamera pertama yang sedang tampil tetap tampil setelah jumlah kotaknya berubah.
    setPage(Math.floor((page * layout) / l));
    setLayout(l);
    setFocusId(null);
    try {
      localStorage.setItem(LAYOUT_KEY, String(l));
    } catch {
      /* mode privat — pilihan hanya berlaku untuk halaman ini */
    }
  };
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen?.())?.catch(() => undefined);
  const openWindow = (e: React.MouseEvent) => {
    // Jendela sendiri; bila diblokir browser, tautannya tetap terbuka sebagai tab biasa.
    if (window.open("/cctv", "nexbill-cctv", "popup,width=1280,height=760")) e.preventDefault();
  };
  const tool = "inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-white/10 disabled:opacity-30";

  return (
    <div ref={rootRef} className={clsx("relative flex flex-col bg-black", immersive ? "h-full w-full" : "overflow-hidden rounded-xl border border-white/10")}>
      <div className={clsx("flex flex-wrap items-center justify-between gap-2 p-2 transition-opacity", immersive ? "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 to-transparent" : "bg-white/[0.03]", immersive && idle && "pointer-events-none opacity-0")}>
        <div className="flex gap-1" role="group" aria-label={t("cctv.layout", "Jumlah layar")}>
          {CCTV_LAYOUTS.map((l) => (
            <button key={l} type="button" aria-pressed={layout === l} onClick={() => chooseLayout(l)} className={clsx("min-w-8 rounded-lg px-2 py-1.5 text-xs", layout === l ? "bg-cyan-400/20 text-cyan-200" : "text-neutral-300 hover:bg-white/10")}>
              {l}
            </button>
          ))}
        </div>
        {pages > 1 && (
          <div className="flex items-center gap-1 text-xs text-neutral-300">
            <button type="button" className={tool} disabled={page === 0} onClick={() => setPage(page - 1)} aria-label={t("cctv.prevPage", "Kamera sebelumnya")}><ChevronLeft size={14} /></button>
            <span className="px-1 tabular-nums">{page + 1}/{pages}</span>
            <button type="button" className={tool} disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label={t("cctv.nextPage", "Kamera berikutnya")}><ChevronRight size={14} /></button>
          </div>
        )}
        <div className="flex gap-1.5">
          {!standalone && (
            <a href="/cctv" target="_blank" rel="noopener" onClick={openWindow} className={tool}>
              <ExternalLink size={14} /> {t("cctv.openWindow", "Jendela terpisah")}
            </a>
          )}
          <button type="button" onClick={toggleFull} className={tool}>
            {full ? <Minimize size={14} /> : <Maximize size={14} />} {full ? t("cctv.exitFull", "Keluar layar penuh") : t("cctv.full", "Layar penuh")}
          </button>
        </div>
      </div>
      <div className={clsx("relative min-h-0 w-full", immersive ? "flex-1" : "aspect-video")}>
        <div className={clsx("absolute inset-0 grid gap-0.5", GRID[layout])}>
          {items.map((c, i) => (
            <div key={c.id} className={clsx("min-h-0 min-w-0", layout === 6 && i === 0 && "col-span-2 row-span-2")}>
              <CameraTile camera={c} quality={layout === 1 ? "main" : "sub"} iceServers={data.iceServers} onOpen={() => setFocusId(c.id)} />
            </div>
          ))}
        </div>
        {focus && (
          <div className="absolute inset-0 z-10">
            <CameraTile key={focus.id} camera={focus} quality="main" iceServers={data.iceServers} onClose={() => setFocusId(null)} />
          </div>
        )}
      </div>
    </div>
  );
}
