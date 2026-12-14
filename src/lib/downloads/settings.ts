/**
 * Pengaturan menu Downloads dari Platform Admin (2026-12-14) — MURNI, diuji di settings.test.ts.
 *
 *  - Sembunyikan berkas tertentu (mis. rilis yang ternyata bermasalah — versi sebelumnya otomatis
 *    menjadi "Terbaru" lagi).
 *  - Catatan rilis per berkas (tampil di menu Downloads dan di isi notifikasi).
 *  - Notifikasi otomatis: setiap rilis/pembaruan baru di manifest.json muncul di lonceng notifikasi
 *    dashboard selama `days` hari sejak diunggah. Bisa dimatikan seluruhnya, per alat, atau per
 *    berkas ("tanpa notifikasi").
 *
 * Disimpan sebagai JSON di tabel activity_sync_state (key DOWNLOAD_SETTINGS_KEY) supaya tidak
 * perlu migrasi baru — lihat lib/downloads/server.ts.
 */
import { DOWNLOAD_TOOLS, groupDownloads, guideSlug, type DownloadEntry, type DownloadTool } from "./catalog";

export interface DownloadEntrySetting {
  hidden?: boolean;
  /** Catatan rilis singkat (maks NOTE_MAX karakter). */
  note?: string;
  /** true = rilis ini tidak memunculkan notifikasi. */
  silent?: boolean;
}

export interface DownloadSettings {
  notify: { enabled: boolean; days: number; tools: Record<DownloadTool, boolean> };
  entries: Record<string, DownloadEntrySetting>;
  updatedAt?: string;
  updatedBy?: string;
}

export const NOTE_MAX = 500;
export const NOTIFY_DAYS_MIN = 1;
export const NOTIFY_DAYS_MAX = 90;

export const DEFAULT_DOWNLOAD_SETTINGS: DownloadSettings = {
  notify: { enabled: true, days: 14, tools: { "nexbill-tv": true, "nexbill-agent": true, guides: true, "ps3-driver": false } },
  entries: {},
};

/** Bersihkan masukan dari DB/klien: tipe salah diabaikan, angka dibatasi, path yang tidak dikenal dibuang. */
export function normalizeDownloadSettings(raw: unknown, knownPaths?: Set<string>): DownloadSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (r.notify && typeof r.notify === "object" ? r.notify : {}) as Record<string, unknown>;
  const toolsIn = (n.tools && typeof n.tools === "object" ? n.tools : {}) as Record<string, unknown>;
  const tools = { ...DEFAULT_DOWNLOAD_SETTINGS.notify.tools };
  for (const t of DOWNLOAD_TOOLS) if (typeof toolsIn[t] === "boolean") tools[t] = toolsIn[t] as boolean;
  const daysRaw = Number(n.days);
  const days = Number.isFinite(daysRaw) ? Math.min(NOTIFY_DAYS_MAX, Math.max(NOTIFY_DAYS_MIN, Math.round(daysRaw))) : DEFAULT_DOWNLOAD_SETTINGS.notify.days;

  const entries: Record<string, DownloadEntrySetting> = {};
  const entriesIn = (r.entries && typeof r.entries === "object" ? r.entries : {}) as Record<string, unknown>;
  for (const [path, v] of Object.entries(entriesIn)) {
    if (!path.startsWith("/downloads/") || (knownPaths && !knownPaths.has(path))) continue;
    const e = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const out: DownloadEntrySetting = {};
    if (e.hidden === true) out.hidden = true;
    if (e.silent === true) out.silent = true;
    if (typeof e.note === "string" && e.note.trim()) out.note = e.note.trim().slice(0, NOTE_MAX);
    if (Object.keys(out).length) entries[path] = out;
  }
  return {
    notify: { enabled: typeof n.enabled === "boolean" ? n.enabled : DEFAULT_DOWNLOAD_SETTINGS.notify.enabled, days, tools },
    entries,
    ...(typeof r.updatedAt === "string" ? { updatedAt: r.updatedAt } : {}),
    ...(typeof r.updatedBy === "string" ? { updatedBy: r.updatedBy } : {}),
  };
}

export type VisibleDownload = DownloadEntry & { note: string | null };

/** Berkas yang tampil di menu Downloads (yang disembunyikan dibuang) + catatan rilisnya. */
export function visibleDownloads(files: DownloadEntry[], settings: DownloadSettings): VisibleDownload[] {
  return files.filter((f) => !settings.entries[f.path]?.hidden).map((f) => ({ ...f, note: settings.entries[f.path]?.note ?? null }));
}

export interface DownloadNotice {
  /** Kunci notifikasi (notification_reads) — berubah tiap rilis/pembaruan baru. */
  key: string;
  tool: DownloadTool;
  version: string | null;
  path: string;
  uploadedAt: string;
  note: string | null;
}

/**
 * Rilis yang diberitahukan sekarang: per alat berversi hanya versi TERBARU yang tampil (bila diunggah
 * dalam `days` hari terakhir); per panduan, panduan yang diperbarui dalam `days` hari terakhir.
 * Kunci panduan memuat potongan SHA-256 supaya setiap pembaruan isi menjadi notifikasi baru.
 */
export function downloadNotices(files: DownloadEntry[], settings: DownloadSettings, now: Date = new Date()): DownloadNotice[] {
  if (!settings.notify.enabled) return [];
  const since = now.getTime() - settings.notify.days * 86_400_000;
  const recent = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= since && t <= now.getTime() + 86_400_000;
  };
  const out: DownloadNotice[] = [];
  for (const g of groupDownloads(visibleDownloads(files, settings))) {
    if (!settings.notify.tools[g.tool]) continue;
    const candidates = g.tool === "guides" ? g.versions : g.versions.slice(0, 1);
    for (const v of candidates) {
      if (!recent(v.uploadedAt)) continue;
      const loud = v.files.filter((f) => !settings.entries[f.path]?.silent);
      if (!loud.length) continue;
      const f = loud[0];
      out.push({
        key: g.tool === "guides" ? `download:guide:${guideSlug(f.path)}:${f.sha256.slice(0, 12)}` : `download:${g.tool}:${v.version}`,
        tool: g.tool,
        version: v.version,
        path: f.path,
        uploadedAt: v.uploadedAt,
        note: loud.map((x) => settings.entries[x.path]?.note).find(Boolean) ?? null,
      });
    }
  }
  return out;
}
