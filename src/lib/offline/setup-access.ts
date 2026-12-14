import type { StaffRole } from "@/lib/auth/permissions";

/**
 * Langkah Mode Offline (2026-12-14) — popup yang muncul saat WiFi/internet outlet putus, berisi
 * langkah yang harus dilakukan, alamat + PIN Kontrol Lokal (NexbillAgent), dan tautan panduan.
 *
 * Boleh dijalankan Owner (dan superuser), Manager, dan Kasir — termasuk melihat PIN Kontrol Lokal,
 * yang sebelumnya hanya untuk role berizin Kontrol Perangkat. Kasir adalah yang berjaga saat
 * internet mati, jadi justru dia yang butuh alamat & PIN itu.
 *
 * Saat offline server tidak bisa dihubungi, jadi data Kontrol Lokal disimpan di perangkat setiap
 * kali online (localStorage, satu kunci — dihapus saat logout). Bagian murni diuji di
 * setup-access.test.ts.
 */
export const OFFLINE_SETUP_ROLES: readonly StaffRole[] = ["superuser", "owner", "manager", "cashier"];

export function canRunOfflineSetup(role: string | null | undefined): boolean {
  return !!role && (OFFLINE_SETUP_ROLES as readonly string[]).includes(role);
}

/** Bentuk respons GET /api/devices/local-control yang dipakai di sini. */
export interface LocalControlAgentResponse {
  name: string;
  supportsLocal: boolean;
  urls: string[];
  pin: string | null;
  covered: unknown[];
}

export interface CachedLocalAgent {
  name: string;
  urls: string[];
  pin: string | null;
  /** Jumlah unit yang tetap bisa dikontrol lewat agent ini saat offline. */
  units: number;
}

export interface CachedLocalControl {
  outletId: string;
  savedAt: string;
  agents: CachedLocalAgent[];
}

/** Hanya agent yang mendukung Kontrol Lokal dan sudah melaporkan alamat di WiFi outlet. */
export function toCachedLocalControl(outletId: string, agents: LocalControlAgentResponse[], now: Date = new Date()): CachedLocalControl {
  return {
    outletId,
    savedAt: now.toISOString(),
    agents: agents
      .filter((a) => a.supportsLocal && Array.isArray(a.urls) && a.urls.length > 0)
      .map((a) => ({ name: a.name, urls: a.urls.filter((u) => /^http:\/\/[\w.:[\]-]+$/.test(u)), pin: a.pin ?? null, units: Array.isArray(a.covered) ? a.covered.length : 0 }))
      .filter((a) => a.urls.length > 0),
  };
}

/** Halaman yang disimpan service worker agar tetap bisa dibuka saat offline (lihat public/sw.js). */
export const OFFLINE_GUIDE_PAGES = {
  helpOffline: "/dashboard/help?category=nexbill-tv",
  agentGuide: "/downloads/nexbill-agent/panduan-nexbillagent.html",
  tvGuide: "/downloads/nexbill-tv/panduan-nexbill-tv.html",
  deviceGuide: "/downloads/panduan-kontrol-perangkat.html",
  downloads: "/dashboard/downloads",
} as const;

export const OFFLINE_WARM_URLS = ["/dashboard/rental", "/dashboard/help", "/dashboard/downloads", OFFLINE_GUIDE_PAGES.agentGuide, OFFLINE_GUIDE_PAGES.tvGuide, OFFLINE_GUIDE_PAGES.deviceGuide];

const STORAGE_KEY = "nexbill_offline_local_control";

export function loadLocalControlCache(outletId: string | null | undefined): CachedLocalControl | null {
  if (!outletId) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as CachedLocalControl) : null;
    return v && v.outletId === outletId && Array.isArray(v.agents) ? v : null;
  } catch {
    return null;
  }
}

export function saveLocalControlCache(v: CachedLocalControl | null) {
  try {
    if (v) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage diblokir — popup tetap tampil, hanya tanpa alamat/PIN
  }
}
