/**
 * CCTV NEXBILL — bagian MURNI (tanpa db, tanpa jaringan): merek kamera → alamat stream, dan validasi
 * perintah. Dipakai app (Vercel), relay hub, dan disalin di nexbill-agent-dist/index.js (bagian "CCTV").
 *
 * JALUR VIDEO. Browser tidak bisa memutar RTSP, jadi PC outlet menjalankan go2rtc (MIT, dikelola
 * NexbillAgent 1.10+) yang membaca kamera di LAN dan mengirimnya sebagai WebRTC. Yang lewat server
 * NEXBILL (app → hub → agent) hanya jabat tangan SDP beberapa KB; gambarnya mengalir langsung dari PC
 * outlet ke browser, terenkripsi, sehingga tidak disimpan dan tidak memakai bandwidth server.
 *
 * KEAMANAN. go2rtc juga menerima sumber `exec:`/`echo:`/`ffmpeg:` yang menjalankan program di PC. Karena
 * itu sumber hanya boleh skema kamera di CCTV_SCHEMES dan hanya ke IPv4 jaringan lokal — diperiksa di app,
 * di hub, DAN di agent.
 */

/**
 * Sakelar rilis. false = menu CCTV tidak tampil dan barisnya belum muncul di tabel paket nexbill.id, tetapi
 * halaman /dashboard/cctv sudah bisa dibuka lewat alamatnya untuk uji dengan kamera asli. Ubah ke true
 * setelah lulus uji (lihat catatan CCTV di CLAUDE.md).
 */
export const CCTV_PUBLIC: boolean = false;

export const CCTV_RELAY_ACTIONS = ["cctvOffer", "cctvTest", "cctvScan"] as const;
export type CctvRelayAction = (typeof CCTV_RELAY_ACTIONS)[number];
export const isCctvRelayAction = (v: unknown): v is CctvRelayAction => typeof v === "string" && (CCTV_RELAY_ACTIONS as readonly string[]).includes(v);

/** Versi NexbillAgent pertama yang membawa kemampuan "cctv". */
export const CCTV_MIN_AGENT_VERSION = "1.10";

export const CCTV_SCHEMES = ["rtsp", "rtsps", "rtspx", "rtmp", "http", "https", "onvif", "dvrip", "bubble", "tapo", "vigi", "kasa"] as const;

export const CCTV_MAX_CAMERAS = 64;
export const CCTV_MAX_SDP = 60_000;
const MAX_SOURCE = 600;

export interface RelayCctvParams {
  /** Alamat kamera (dengan kata sandinya) — cctvOffer & cctvTest. */
  source?: string;
  /** SDP offer browser — hanya cctvOffer. */
  sdp?: string;
}

export interface CctvFound {
  ip: string;
  port: number;
  name: string;
}

export interface RelayCctvResult {
  /** SDP answer go2rtc (cctvOffer). */
  sdp?: string;
  /** Codec video kamera, mis. ["H264"] (cctvTest). */
  codecs?: string[];
  /** Kamera ONVIF di LAN (cctvScan). */
  found?: CctvFound[];
}

export type CctvBrand = "hikvision" | "dahua" | "ezviz" | "tplink" | "uniview" | "reolink" | "xmeye" | "v380" | "onvif" | "custom";

interface BrandDef {
  label: string;
  port: number;
  /** Nama pengguna bawaan — hanya isian awal di formulir. */
  user: string;
  /** DVR/NVR: satu alamat IP, banyak channel. */
  channels: boolean;
  build: (c: { auth: string; host: string; ch: number }, sub: boolean) => string;
}

const ch2 = (n: number) => String(n).padStart(2, "0");

/** Nama merek = nama dagang; tidak diterjemahkan. "onvif" & "custom" labelnya dari kamus. */
export const CCTV_BRANDS: Record<Exclude<CctvBrand, "custom">, BrandDef> = {
  hikvision: { label: "Hikvision / HiLook / HiWatch", port: 554, user: "admin", channels: true, build: (c, sub) => `rtsp://${c.auth}${c.host}/Streaming/Channels/${c.ch}0${sub ? 2 : 1}` },
  dahua: { label: "Dahua / IMOU / CP Plus / Amcrest", port: 554, user: "admin", channels: true, build: (c, sub) => `rtsp://${c.auth}${c.host}/cam/realmonitor?channel=${c.ch}&subtype=${sub ? 1 : 0}` },
  ezviz: { label: "EZVIZ", port: 554, user: "admin", channels: true, build: (c, sub) => `rtsp://${c.auth}${c.host}/h264/ch${c.ch}/${sub ? "sub" : "main"}/av_stream` },
  tplink: { label: "TP-Link Tapo / VIGI", port: 554, user: "", channels: false, build: (c, sub) => `rtsp://${c.auth}${c.host}/stream${sub ? 2 : 1}` },
  uniview: { label: "Uniview (UNV)", port: 554, user: "admin", channels: true, build: (c, sub) => `rtsp://${c.auth}${c.host}/unicast/c${c.ch}/s${sub ? 1 : 0}/live` },
  reolink: { label: "Reolink", port: 554, user: "admin", channels: true, build: (c, sub) => `rtsp://${c.auth}${c.host}/h264Preview_${ch2(c.ch)}_${sub ? "sub" : "main"}` },
  xmeye: { label: "XMeye / DVR AHD", port: 34567, user: "admin", channels: true, build: (c, sub) => `dvrip://${c.auth}${c.host}?channel=${c.ch - 1}&subtype=${sub ? 1 : 0}` },
  v380: { label: "V380", port: 554, user: "admin", channels: false, build: (c, sub) => `rtsp://${c.auth}${c.host}/live/ch00_${sub ? 1 : 0}` },
  onvif: { label: "ONVIF", port: 80, user: "admin", channels: false, build: (c, sub) => `onvif://${c.auth}${c.host}?subtype=${sub ? 1 : 0}` },
};

export const CCTV_BRAND_IDS: CctvBrand[] = ["hikvision", "dahua", "ezviz", "tplink", "uniview", "reolink", "xmeye", "v380", "onvif", "custom"];
export const isCctvBrand = (v: unknown): v is CctvBrand => typeof v === "string" && (CCTV_BRAND_IDS as string[]).includes(v);

function isLanIp(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168);
}

const SOURCE_RE = /^([a-z]+):\/\/(?:[^/?#@\s]*@)?(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::(\d{1,5}))?([/?][^\s#]*)?(#backchannel=0)?$/;

/** Alamat kamera yang boleh diteruskan ke go2rtc, atau null. SAMA PERSIS dengan validateCctvSource di agent. */
export function validateCctvSource(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  // `{`/`$` = templat & variabel lingkungan go2rtc; karakter kontrol & kutip tidak pernah sah di alamat kamera.
  if (v.length > MAX_SOURCE || /[\u0000-\u0020\u007f"'`\\<>{}$|^]/.test(v)) return null;
  const m = v.match(SOURCE_RE);
  if (!m || !(CCTV_SCHEMES as readonly string[]).includes(m[1]) || !isLanIp(m[2])) return null;
  if (m[3] !== undefined && (Number(m[3]) < 1 || Number(m[3]) > 65535)) return null;
  return v;
}

/** SDP offer dari browser: hanya bentuk dasarnya — isinya ditafsirkan go2rtc, bukan shell. */
export function validateSdpOffer(value: unknown): string | null {
  if (typeof value !== "string" || value.length > CCTV_MAX_SDP) return null;
  return value.startsWith("v=0") && value.includes("m=video") && value.includes("a=fingerprint:") ? value : null;
}

/** Dipakai hub: hanya parameter milik aksinya yang diteruskan. */
export function validateCctvDispatch(action: CctvRelayAction, raw: unknown): { ok: true; cctv: RelayCctvParams } | { ok: false; error: string } {
  if (action === "cctvScan") return { ok: true, cctv: {} };
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const source = validateCctvSource(p.source);
  if (!source) return { ok: false, error: "Alamat kamera tidak valid — harus kamera di jaringan lokal outlet." };
  if (action === "cctvTest") return { ok: true, cctv: { source } };
  const sdp = validateSdpOffer(p.sdp);
  if (!sdp) return { ok: false, error: "Permintaan video dari browser tidak valid." };
  return { ok: true, cctv: { source, sdp } };
}

export interface CameraConfig {
  brand: CctvBrand;
  ip: string;
  port: number | null;
  username: string;
  password: string;
  channel: number;
  /** Hanya brand "custom". */
  mainUrl: string;
  subUrl: string;
}

/** Alamat stream utama (jernih) & sub (hemat, untuk layar split). Melempar dengan pesan untuk pengguna. */
export function buildCameraSource(c: CameraConfig, quality: "main" | "sub"): string {
  let url: string;
  if (c.brand === "custom") {
    url = (quality === "sub" && c.subUrl ? c.subUrl : c.mainUrl).trim();
  } else {
    const def = CCTV_BRANDS[c.brand];
    const auth = c.username || c.password ? `${encodeURIComponent(c.username)}:${encodeURIComponent(c.password).replace(/'/g, "%27")}@` : "";
    url = def.build({ auth, host: `${c.ip}:${c.port ?? def.port}`, ch: def.channels ? c.channel : 1 }, quality === "sub");
  }
  // Tanpa audio dua arah: beberapa kamera (Dahua, doorbell) macet bila jalur mikrofonnya ikut diminta.
  if (/^rtsps?:/.test(url) && !url.includes("#")) url += "#backchannel=0";
  const ok = validateCctvSource(url);
  if (!ok) throw new Error(c.brand === "custom" ? "Alamat stream tidak valid. Contoh: rtsp://admin:sandi@192.168.1.10:554/stream1 — harus IP jaringan lokal." : "IP kamera harus alamat jaringan lokal, mis. 192.168.1.10.");
  return ok;
}

/** Sembunyikan kata sandi di alamat sebelum dikirim ke browser. */
export function maskSource(url: string): string {
  return url.replace(/^([a-z]+:\/\/)([^/?#@]*)@/, (_m, scheme: string, cred: string) => `${scheme}${cred.includes(":") ? `${cred.split(":")[0]}:•••` : "•••"}@`);
}

/** Peringatan codec untuk pemilik: browser umumnya hanya memutar H.264 lewat WebRTC. */
export function codecAdvice(codecs: string[]): "ok" | "h265" | "unsupported" {
  if (codecs.includes("H264")) return "ok";
  return codecs.includes("H265") ? "h265" : "unsupported";
}

/* ------------------------------------------------ Layar split ------------------------------------------------ */

export const CCTV_LAYOUTS = [1, 4, 6, 9, 16] as const;
export type CctvLayout = (typeof CCTV_LAYOUTS)[number];
export const toLayout = (v: unknown): CctvLayout | null => (CCTV_LAYOUTS as readonly number[]).includes(Number(v)) ? (Number(v) as CctvLayout) : null;

/** Kamera pada halaman ini. Halaman di luar jangkauan dijepit ke halaman terakhir. */
export function wallPage<T>(cameras: T[], layout: CctvLayout, page: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(cameras.length / layout));
  const p = Math.min(Math.max(0, page), pages - 1);
  return { items: cameras.slice(p * layout, (p + 1) * layout), page: p, pages };
}
