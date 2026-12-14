import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { activitySyncState } from "@/db/schema";
// Ikut dibundel saat build: setiap deploy dengan manifest baru langsung menghasilkan notifikasi baru.
import manifestJson from "../../../public/downloads/manifest.json";
import type { DownloadEntry, DownloadManifest } from "./catalog";
import { DEFAULT_DOWNLOAD_SETTINGS, normalizeDownloadSettings, type DownloadSettings } from "./settings";

/**
 * Sisi server menu Downloads. Pengaturan Platform Admin disimpan sebagai JSON di
 * activity_sync_state (tabel key/payload yang sudah ada) — sengaja tanpa migrasi baru.
 */
export const DOWNLOAD_SETTINGS_KEY = "platform:downloads_settings";

export function downloadManifestFiles(): DownloadEntry[] {
  return ((manifestJson as unknown as DownloadManifest).files ?? []).slice();
}

// Notifikasi dihitung di setiap muat dashboard (TopBar polling 60 dtk) — pengaturan di-cache singkat.
const CACHE_MS = 60_000;
let cached: { at: number; value: DownloadSettings } | null = null;

export async function loadDownloadSettings(opts: { fresh?: boolean } = {}): Promise<DownloadSettings> {
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  try {
    const [row] = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(eq(activitySyncState.key, DOWNLOAD_SETTINGS_KEY)).limit(1);
    const value = row?.payload ? normalizeDownloadSettings(JSON.parse(row.payload)) : DEFAULT_DOWNLOAD_SETTINGS;
    cached = { at: Date.now(), value };
    return value;
  } catch {
    // Tabel/JSON bermasalah: menu Downloads & notifikasi tetap jalan dengan pengaturan bawaan.
    return DEFAULT_DOWNLOAD_SETTINGS;
  }
}

export async function saveDownloadSettings(input: unknown, updatedBy: string): Promise<DownloadSettings> {
  const known = new Set(downloadManifestFiles().map((f) => f.path));
  const now = new Date().toISOString();
  const value = { ...normalizeDownloadSettings(input, known), updatedAt: now, updatedBy };
  const payload = JSON.stringify(value);
  await db
    .insert(activitySyncState)
    .values({ key: DOWNLOAD_SETTINGS_KEY, payload, lastSuccessAt: now, lastAttemptAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: activitySyncState.key, set: { payload, lastSuccessAt: now, lastAttemptAt: now, updatedAt: now } });
  cached = { at: Date.now(), value };
  return value;
}
