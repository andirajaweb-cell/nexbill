import { isLanTvPlatform } from "@/lib/relay/capabilities";
/**
 * Failover kontrol bertingkat — MURNI (tanpa db/jaringan), diuji di failover-rules.test.ts.
 *
 * Satu unit bisa dikontrol beberapa jalur. Urutannya tetap, dari yang paling halus ke yang paling kasar:
 *
 *   1. app        — aplikasi NEXBILL TV di TV itu (mengunci/membuka layar game sendiri, ±5 detik)
 *   2. adb        — TV Android lewat NexbillAgent (ADB)
 *   3. lan        — TV Samsung/LG lewat API jaringan lokalnya (NexbillAgent 1.6+), standby
 *   4. smart_plug — memutus/menyambung listrik (Tuya, Tasmota, eWeLink, HTTP, CozyLife)
 *
 * Perangkat utama unit tetap rental_units.device_id. Jalur cadangan disimpan TANPA MIGRASI di JSON
 * konfigurasi perangkat utama: devices.config.fallbackDeviceId. Saat sesi selesai, jalur paling atas
 * dicoba lebih dulu; listrik baru diputus bila semua jalur di atasnya gagal — jadi TV tidak pernah
 * tertinggal menyala tanpa sesi, tapi juga tidak diputus listriknya kalau sebenarnya bisa standby.
 * Saat sesi mulai, smart plug cadangan yang tercatat mati dinyalakan lebih dulu (listrik harus ada
 * sebelum TV bisa dibangunkan), lalu jalur TV dicoba berurutan.
 */

export type ControlTier = "app" | "adb" | "lan" | "smart_plug";
export const CONTROL_TIER_ORDER: readonly ControlTier[] = ["app", "adb", "lan", "smart_plug"];

/** Disalin dari SMART_PLUG_PROTOCOLS (lib/subscription/config.ts) — diuji tetap sinkron. */
export const FAILOVER_SMART_PLUG_PROTOCOLS = ["tuya", "tasmota_mqtt", "sonoff_ewelink", "http_generic", "cozylife_relay"] as const;

export interface FailoverDevice {
  id: string;
  outletId: string;
  name: string;
  protocol: string;
  config: string | null;
  lastKnownState?: string | null;
}

function parseConfig(config: string | null | undefined): Record<string, unknown> {
  if (!config) return {};
  try {
    const v: unknown = JSON.parse(config);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Jalur kontrol satu perangkat; null = protokol yang tidak ikut failover. */
export function deviceTier(protocol: string, config: string | null | undefined): Exclude<ControlTier, "app"> | null {
  if (protocol === "android_tv_relay") {
    const p = parseConfig(config).platform;
    return isLanTvPlatform(p) ? "lan" : "adb";
  }
  if (protocol === "android_tv_adb") return "adb";
  if ((FAILOVER_SMART_PLUG_PROTOCOLS as readonly string[]).includes(protocol)) return "smart_plug";
  return null;
}

export function isTvTier(tier: ControlTier | null): boolean {
  return tier === "adb" || tier === "lan";
}

/** id perangkat cadangan dari JSON konfigurasi perangkat utama, atau null. */
export function fallbackDeviceIdOf(config: string | null | undefined): string | null {
  const v = parseConfig(config).fallbackDeviceId;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Konfigurasi dengan (atau tanpa, bila id null) perangkat cadangan; kunci lain dipertahankan. */
export function withFallbackDeviceId(config: string | null | undefined, fallbackId: string | null): string | null {
  const cfg = parseConfig(config);
  if (fallbackId) cfg.fallbackDeviceId = fallbackId;
  else delete cfg.fallbackDeviceId;
  return Object.keys(cfg).length ? JSON.stringify(cfg) : null;
}

/** Pesan galat untuk merchant bila cadangan tidak sah, atau null bila boleh disimpan. */
export function validateFallback(primary: Pick<FailoverDevice, "id" | "outletId">, fallback: Pick<FailoverDevice, "id" | "outletId" | "protocol" | "config"> | null): string | null {
  if (!fallback) return "Perangkat cadangan tidak ditemukan. Pilih ulang dari daftar.";
  if (fallback.id === primary.id) return "Perangkat cadangan tidak boleh sama dengan perangkatnya sendiri.";
  if (fallback.outletId !== primary.outletId) return "Perangkat cadangan harus milik outlet yang sama.";
  if (deviceTier(fallback.protocol, fallback.config) === null) return "Jenis perangkat ini tidak bisa dipakai sebagai cadangan.";
  return null;
}

/**
 * Rantai kontrol unit: perangkat utama + cadangan, diurutkan menurut CONTROL_TIER_ORDER (utama dulu
 * bila jalurnya sama). Perangkat yang protokolnya tidak dikenal tetap ikut, di belakang.
 */
export function orderControlChain<T extends Pick<FailoverDevice, "id" | "protocol" | "config">>(primary: T, fallback: T | null): T[] {
  const list = fallback && fallback.id !== primary.id ? [primary, fallback] : [primary];
  const rank = (d: T) => {
    const tier = deviceTier(d.protocol, d.config);
    return tier ? CONTROL_TIER_ORDER.indexOf(tier) : CONTROL_TIER_ORDER.length;
  };
  return list.map((d, i) => ({ d, i, r: rank(d) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.d);
}

/**
 * Smart plug di rantai yang perlu dinyalakan DULU saat sesi mulai: hanya bila rantai juga punya
 * jalur TV (listriknya dibutuhkan TV) dan status terakhirnya bukan "on" (mis. diputus failover
 * sesi sebelumnya). Plug yang memang perangkat satu-satunya dinyalakan lewat jalur biasa.
 */
export function plugsNeedingPower<T extends Pick<FailoverDevice, "protocol" | "config" | "lastKnownState">>(chain: T[]): T[] {
  if (!chain.some((d) => isTvTier(deviceTier(d.protocol, d.config)))) return [];
  return chain.filter((d) => deviceTier(d.protocol, d.config) === "smart_plug" && d.lastKnownState !== "on");
}

/** Aplikasi NEXBILL TV dianggap aktif bila memanggil /api/tv/state dalam 30 detik terakhir (sama dengan TV_ONLINE_MS). */
export const APP_LIVE_MS = 30_000;
export function appIsLive(lastSeenAt: string | null | undefined, now: number): boolean {
  if (!lastSeenAt) return false;
  const t = new Date(lastSeenAt).getTime();
  return Number.isFinite(t) && now - t <= APP_LIVE_MS;
}

const TIER_LABEL: Record<ControlTier, string> = {
  app: "aplikasi NEXBILL TV",
  adb: "TV Android (ADB)",
  lan: "TV Samsung/LG/VIDAA/Coocaa (WiFi)",
  smart_plug: "smart plug",
};
export function tierLabel(tier: ControlTier | null): string {
  return tier ? TIER_LABEL[tier] : "perangkat";
}

/** Kalimat untuk kasir saat jalur cadangan yang akhirnya berhasil. */
export function failoverNote(unitName: string, usedDeviceName: string, usedTier: ControlTier | null, failures: string[]): string {
  const why = failures.join(" ");
  return `Jalur utama unit ${unitName} gagal, dipindah otomatis ke ${tierLabel(usedTier)} "${usedDeviceName}". ${why}`.trim();
}
