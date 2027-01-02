/**
 * Versi dan kemampuan Relay Agent — MURNI (tanpa db, tanpa jaringan, tanpa process.env), karena
 * dipakai di TIGA tempat yang harus selalu sepakat:
 *
 *   - scripts/relay-hub.ts           — menolak meneruskan perintah yang tidak didukung agent
 *   - src/lib/devices/adapters/...   — (tahap 2) memilih perintah berdasarkan kemampuan agent
 *   - nexbill-agent-dist/index.js    — (tahap 3) agent v1.2 melaporkan kemampuannya
 *
 * Lihat AGENT-V1.2-DESIGN.md di root folder proyek untuk rancangan lengkapnya.
 *
 * KENAPA MODUL INI ADA — satu bug nyata di agent v1.1 (nexbill-agent-dist/index.js):
 *
 *     if (action === 'turnOn')  { ... }
 *     if (action === 'turnOff') { ... }
 *     // action === 'getState'   ← SEMUA perintah lain jatuh ke sini, lalu ok: true
 *
 * Agent v1.1 membalas BERHASIL untuk perintah yang tidak ia kenal. Begitu NEXBILL mulai
 * mengirim perintah baru (buka screensaver, pindah HDMI), agent lama akan pura-pura berhasil
 * sementara TV diam saja. Agent yang sudah terpasang di outlet tidak bisa diperbaiki dari jauh —
 * jadi penjaganya harus di hub, dan hub harus tahu persis apa yang mampu dilakukan tiap agent.
 */

import { PC_RELAY_ACTIONS } from "@/lib/pc-agent/protocol";
import { CCTV_MIN_AGENT_VERSION, CCTV_RELAY_ACTIONS } from "@/lib/cctv/protocol";

/**
 * Setiap perintah yang dikenal hub. Perintah di luar daftar ini DITOLAK hub, tidak diteruskan.
 * v1.9: aksi `pc*` untuk NEXBILL PC Agent (seat PC gaming/warnet) — lihat lib/pc-agent/protocol.ts.
 */
export const RELAY_ACTIONS = ["turnOn", "turnOff", "getState", "openScreensaver", "switchHdmi", "getTvInfo", ...PC_RELAY_ACTIONS, ...CCTV_RELAY_ACTIONS] as const;
export type RelayAction = (typeof RELAY_ACTIONS)[number];

/**
 * Kemampuan yang bisa dilaporkan agent.
 *
 * "self_update" tidak memetakan ke perintah mana pun — agent mengambil update sendiri, bukan
 * disuruh hub. Ia ada di daftar supaya dashboard bisa tahu agent mana yang akan memperbarui
 * dirinya dan mana yang masih harus dipasang manual.
 *
 * "local_control" (agent v1.4+) juga tidak memetakan ke perintah hub: agent membuka halaman Kontrol
 * Lokal di LAN dan menerima local_config (lihat lib/relay/local-control.ts) supaya TV & plug
 * Tasmota tetap bisa dikontrol saat internet outlet putus.
 */
/**
 * "tv_setup" (agent v1.5+) juga bukan perintah hub: agent punya layar Hubungkan TV di
 * http://localhost:8737/setup dan mengirim laporan tv_report (lib/relay/tv-discovery.ts).
 */
/**
 * "smart_tv_lan" (agent v1.6+): perintah yang sama (turnOn/turnOff/getState/switchHdmi/openScreensaver/
 * getTvInfo) bisa dikirim untuk TV Samsung (Tizen) dan LG (webOS) dengan `tvPlatform`. Agent memakai API
 * jaringan lokal TV itu sendiri, jadi TV masuk standby — tidak perlu smart plug yang memutus listrik.
 */
/**
 * "cozylife_lan" (agent v1.7+): perintah turnOn/turnOff/getState dengan `plugType: "cozylife"` — agent
 * mengontrol smart plug CozyLife lewat protokol lokalnya (TCP 5555), tanpa cloud. Lihat lib/devices/cozylife.ts.
 */
/**
 * "smart_tv_lan2" (agent v1.8+): juga TV VIDAA (Hisense/Toshiba, broker MQTT bawaan TV) dan Coocaa
 * (Coolita OS, protokol Coolink) dengan `tvPlatform` "vidaa"/"coocaa".
 */
/**
 * "pc_lock" (agent v1.9+): mengunci/membuka NEXBILL PC Agent di seat PC gaming/warnet lewat LAN
 * (aksi pcScan/pcPair/pcState/pcUnlock/pcLock/pcMessage/pcPower), termasuk lewat Kontrol Lokal.
 */
/**
 * "cctv" (agent v1.10+, hanya bila go2rtc.exe ada di foldernya): membuka kamera CCTV di LAN outlet untuk
 * ditonton di browser (aksi cctvOffer/cctvTest/cctvScan) — lib/cctv/protocol.ts.
 */
export const RELAY_CAPABILITIES = ["power", "open_screensaver", "switch_hdmi", "tv_info", "self_update", "local_control", "tv_setup", "smart_tv_lan", "cozylife_lan", "smart_tv_lan2", "pc_lock", "cctv"] as const;
export type RelayCapability = (typeof RELAY_CAPABILITIES)[number];

export const ACTION_REQUIRES: Record<RelayAction, RelayCapability> = {
  turnOn: "power",
  turnOff: "power",
  getState: "power",
  openScreensaver: "open_screensaver",
  switchHdmi: "switch_hdmi",
  getTvInfo: "tv_info",
  pcScan: "pc_lock",
  pcPair: "pc_lock",
  pcState: "pc_lock",
  pcUnlock: "pc_lock",
  pcLock: "pc_lock",
  pcMessage: "pc_lock",
  pcPower: "pc_lock",
  cctvOffer: "cctv",
  cctvTest: "cctv",
  cctvScan: "cctv",
};

/**
 * Agent yang tidak melaporkan versi dianggap v1.1 — satu-satunya versi yang pernah dirilis
 * sebelum laporan versi ada — dan hanya dipercaya untuk "power". Itu persis kemampuan v1.1
 * yang sesungguhnya, jadi agent lama tetap bekerja seperti biasa, tidak lebih.
 */
export const LEGACY_AGENT_VERSION = "1.1";
export const LEGACY_CAPABILITIES: readonly RelayCapability[] = ["power"];

const KNOWN_CAPABILITIES = new Set<string>(RELAY_CAPABILITIES);
const KNOWN_ACTIONS = new Set<string>(RELAY_ACTIONS);
const VERSION_PATTERN = /^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/;

export function isRelayAction(value: unknown): value is RelayAction {
  return typeof value === "string" && KNOWN_ACTIONS.has(value);
}

export interface AgentHandshake {
  agentVersion: string;
  capabilities: RelayCapability[];
  /** true = agent melaporkan versinya (v1.2+). false = agent lama, dianggap v1.1. */
  reported: boolean;
}

/**
 * Menormalkan pesan auth dari agent menjadi versi + kemampuan yang boleh dipercaya hub.
 *
 * Tiga aturan yang disengaja:
 *
 *   1. Kemampuan yang tidak dikenal DIBUANG. Agent versi masa depan boleh melaporkan kemampuan
 *      baru, tapi hub yang belum mengenalnya tidak boleh ikut "mengizinkan" sesuatu yang tidak
 *      ia pahami.
 *
 *   2. "power" selalu disertakan. Setiap versi agent yang pernah ada bisa menyalakan/mematikan
 *      TV; agent v1.2 yang lupa mencantumkannya tidak boleh tiba-tiba kehilangan kontrol TV
 *      paling dasar dan membuat kasir tidak bisa memulai sesi.
 *
 *   3. Versi yang formatnya aneh diperlakukan sebagai v1.1 — gagal ke sisi paling terbatas,
 *      bukan paling longgar.
 */
export function normalizeHandshake(msg: { agentVersion?: unknown; capabilities?: unknown }): AgentHandshake {
  const rawVersion = typeof msg.agentVersion === "string" ? msg.agentVersion.trim() : "";
  if (!VERSION_PATTERN.test(rawVersion)) {
    return { agentVersion: LEGACY_AGENT_VERSION, capabilities: [...LEGACY_CAPABILITIES], reported: false };
  }

  const reported = Array.isArray(msg.capabilities) ? msg.capabilities : [];
  const caps = new Set<RelayCapability>(["power"]);
  for (const c of reported) {
    if (typeof c === "string" && KNOWN_CAPABILITIES.has(c)) caps.add(c as RelayCapability);
  }
  // Urutan tetap (mengikuti RELAY_CAPABILITIES) supaya nilai yang disimpan ke database stabil dan
  // mudah dibandingkan antar-koneksi.
  return { agentVersion: rawVersion, capabilities: RELAY_CAPABILITIES.filter((c) => caps.has(c)), reported: true };
}

/** Membaca kolom relay_agents.capabilities (teks JSON). Kosong/rusak = kemampuan v1.1. */
export function parseStoredCapabilities(stored: string | null | undefined): RelayCapability[] {
  if (!stored) return [...LEGACY_CAPABILITIES];
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [...LEGACY_CAPABILITIES];
    const caps = new Set<RelayCapability>(["power"]);
    for (const c of parsed) if (typeof c === "string" && KNOWN_CAPABILITIES.has(c)) caps.add(c as RelayCapability);
    return RELAY_CAPABILITIES.filter((c) => caps.has(c));
  } catch {
    return [...LEGACY_CAPABILITIES];
  }
}

export type ActionCheck = { ok: true } | { ok: false; error: string };

export function checkActionAllowed(capabilities: readonly RelayCapability[], action: RelayAction, agentVersion: string): ActionCheck {
  const needed = ACTION_REQUIRES[action];
  if (capabilities.includes(needed)) return { ok: true };
  if (needed === "pc_lock") {
    return { ok: false, error: `NexbillAgent di outlet ini (versi ${agentVersion}) belum bisa mengontrol PC Gaming. Perbarui NexbillAgent ke versi 1.9 atau lebih baru.` };
  }
  if (needed === "cctv") {
    return { ok: false, error: `NexbillAgent di outlet ini (versi ${agentVersion}) belum bisa membuka CCTV. Unduh NexbillAgent ${CCTV_MIN_AGENT_VERSION} atau lebih baru dari menu Downloads, lalu salin SEMUA isi zip-nya (termasuk go2rtc.exe).` };
  }
  return {
    ok: false,
    error: `NexbillAgent di outlet ini (versi ${agentVersion}) belum mendukung perintah "${action}". Perbarui NexbillAgent ke versi terbaru.`,
  };
}

/** Jenis TV di balik perangkat "android_tv_relay". "android" = ADB (bawaan, termasuk perangkat lama tanpa kolom ini). */
export const TV_PLATFORMS = ["android", "samsung", "lg", "vidaa", "coocaa"] as const;
export type TvPlatform = (typeof TV_PLATFORMS)[number];

/** TV non-Android yang dikontrol agent lewat API jaringan lokal TV itu sendiri (tanpa ADB, tanpa smart plug). */
export const LAN_TV_PLATFORMS = ["samsung", "lg", "vidaa", "coocaa"] as const;
export type LanTvPlatform = (typeof LAN_TV_PLATFORMS)[number];
export function isLanTvPlatform(value: unknown): value is LanTvPlatform {
  return typeof value === "string" && (LAN_TV_PLATFORMS as readonly string[]).includes(value);
}
/** Nama merek/OS untuk pesan ke kasir. */
export const LAN_TV_BRAND: Record<LanTvPlatform, string> = { samsung: "Samsung", lg: "LG", vidaa: "VIDAA (Hisense/Toshiba)", coocaa: "Coocaa (Coolita OS)" };
/** Kemampuan agent yang dibutuhkan tiap jenis TV LAN, dan versi agent pertama yang membawanya. */
const LAN_TV_REQUIRES: Record<LanTvPlatform, { cap: RelayCapability; version: string }> = {
  samsung: { cap: "smart_tv_lan", version: "1.6" },
  lg: { cap: "smart_tv_lan", version: "1.6" },
  vidaa: { cap: "smart_tv_lan2", version: "1.8" },
  coocaa: { cap: "smart_tv_lan2", version: "1.8" },
};

/** Kosong = "android". Nilai di luar daftar = null (ditolak, bukan dianggap Android). */
export function validateTvPlatform(value: unknown): TvPlatform | null {
  if (value === undefined || value === null || value === "") return "android";
  return typeof value === "string" && (TV_PLATFORMS as readonly string[]).includes(value) ? (value as TvPlatform) : null;
}

/** MAC "aa:bb:cc:dd:ee:ff" dari bentuk umum (titik dua/strip/tanpa pemisah), atau null. Dipakai Wake-on-LAN. */
export function normalizeMac(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/[:-]/g, "").toLowerCase();
  if (!/^[0-9a-f]{12}$/.test(hex) || hex === "000000000000" || hex === "ffffffffffff") return null;
  return hex.match(/../g)!.join(":");
}

/** TV Samsung/LG butuh agent dengan "smart_tv_lan" (v1.6+); VIDAA/Coocaa butuh "smart_tv_lan2" (v1.8+). */
export function checkPlatformAllowed(capabilities: readonly RelayCapability[], platform: TvPlatform, agentVersion: string): ActionCheck {
  if (platform === "android") return { ok: true };
  const need = LAN_TV_REQUIRES[platform];
  if (capabilities.includes(need.cap)) return { ok: true };
  return {
    ok: false,
    error: `NexbillAgent di outlet ini (versi ${agentVersion}) belum bisa mengontrol TV ${LAN_TV_BRAND[platform]}. Perbarui NexbillAgent ke versi ${need.version} atau lebih baru.`,
  };
}

/** Jenis smart plug LAN yang dikontrol agent (bukan TV). Kosong = perintah untuk TV seperti biasa. */
export const RELAY_PLUG_TYPES = ["cozylife"] as const;
export type RelayPlugType = (typeof RELAY_PLUG_TYPES)[number];

/** undefined = bukan perintah plug. null = nilai tidak dikenal (ditolak). */
export function validatePlugType(value: unknown): RelayPlugType | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  return typeof value === "string" && (RELAY_PLUG_TYPES as readonly string[]).includes(value) ? (value as RelayPlugType) : null;
}

/**
 * Smart plug CozyLife hanya bisa dikontrol agent yang melaporkan "cozylife_lan" (v1.7+), dan hanya
 * dengan perintah daya. Agent lama yang menerima plugType akan mengabaikannya lalu mencoba ADB ke
 * IP plug — jadi hub menolaknya lebih dulu dengan pesan yang jelas.
 */
export function checkPlugAllowed(capabilities: readonly RelayCapability[], plugType: RelayPlugType, action: RelayAction, agentVersion: string): ActionCheck {
  if (action !== "turnOn" && action !== "turnOff" && action !== "getState") {
    return { ok: false, error: `Perintah "${action}" tidak berlaku untuk smart plug.` };
  }
  if (capabilities.includes("cozylife_lan")) return { ok: true };
  return {
    ok: false,
    error: `NexbillAgent di outlet ini (versi ${agentVersion}) belum bisa mengontrol smart plug CozyLife. Perbarui NexbillAgent ke versi 1.7 atau lebih baru.`,
  };
}

/** Port HDMI 1-4 sebagai bilangan bulat, atau null. Nilai lain (0, 5, "2; rm -rf", 2.5) ditolak. */
export function validateHdmiPort(value: unknown): 1 | 2 | 3 | 4 | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 1 && value <= 4 ? (value as 1 | 2 | 3 | 4) : null;
}

/**
 * Nama paket Android, mis. "com.contoh.browser". Pola ketat — huruf/angka/garis bawah, minimal dua
 * segmen dipisah titik, setiap segmen diawali huruf. Nilai ini akhirnya menjadi bagian perintah
 * `am start` di TV, jadi apa pun yang mengandung spasi, titik koma, kutip, atau karakter shell
 * lain harus ditolak di sini, bukan "dibersihkan".
 */
export function validateAndroidPackage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (v.length > 150) return null;
  return /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(v) ? v : null;
}

/**
 * Alamat IPv4 jaringan lokal (RFC 1918): 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.
 *
 * TV di bilik selalu ada di jaringan lokal outlet. Agent yang disuruh `adb connect` ke alamat di
 * internet berarti ada yang salah — salah ketik IP, atau hub yang disalahgunakan.
 */
export function isPrivateLanIPv4(ip: unknown): boolean {
  if (typeof ip !== "string") return false;
  const m = ip.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return false;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}
