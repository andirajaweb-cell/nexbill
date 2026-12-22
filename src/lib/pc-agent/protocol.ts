/**
 * Protokol LAN NEXBILL PC Agent — MURNI (tanpa db, jaringan, crypto, DOM), karena dipakai di banyak
 * tempat yang harus sepakat: scripts/relay-hub.ts (validasi dispatch), adapter pc_agent_relay
 * (lib/devices/adapters/pc-agent-relay.ts), Kontrol Lokal (lib/relay/local-control.ts, juga dibundel
 * ke browser papan kasir offline) dan unit test. Bagian kriptografinya ada di ./crypto.ts (node:crypto).
 * Implementasi lain yang WAJIB mengikuti berkas ini: NexbillAgent (nexbill-agent-dist/index.js, sisi
 * pengirim) dan NEXBILL PC Agent Windows (sisi penerima, lihat PC-AGENT-DESIGN.md di folder proyek).
 *
 * Bentuk jaringannya (PC-AGENT-DESIGN.md §2): PC Agent adalah "perangkat LAN" seperti TV. NEXBILL tidak
 * pernah menghubunginya langsung — perintah lewat Relay Hub → NexbillAgent kasir → PC Agent (HTTP di LAN).
 *
 *   Penemuan : NexbillAgent mengirim broadcast UDP `NEXBILL_PC_DISCOVER 1` ke port PC_AGENT_PORT; tiap
 *              PC Agent membalas JSON PcAgentInfo (tanpa rahasia apa pun).
 *   Info     : GET  /v1/info   → PcAgentInfo (tanpa autentikasi, tanpa rahasia).
 *   Pairing  : POST /v1/pair   → pertukaran kunci ECDH P-256 yang diikat kode 6 angka di layar PC
 *              (crypto.ts: pairProof/pairConfirm/derivePcKey). Kunci tidak pernah lewat jaringan.
 *              PC Agent hanya menampilkan kode (dan menerima pairing) saat BELUM dipasangkan, atau
 *              setelah staf membuka mode "pasangkan ulang" dengan PIN di layar kunci — pelanggan yang
 *              duduk di depan PC terkunci tidak boleh bisa memasangkan alatnya sendiri.
 *   Nonce    : GET  /v1/nonce  → { nonce } sekali pakai, berlaku PC_NONCE_TTL_MS. Tidak bergantung jam:
 *              jam PC kasir dan PC gaming boleh berbeda berapa pun.
 *   Perintah : POST /v1/cmd    body = buildCommandBody(...) apa adanya, header PC_SIG_HEADER =
 *              HMAC-SHA256(kunci, body mentah) hex. PC Agent memeriksa tanda tangan atas byte MENTAH
 *              sebelum mem-parse, lalu pcId dan nonce (sekali pakai). Balasan: { ok, status } atau
 *              { ok:false, code, error }.
 */

export const PC_AGENT_PROTOCOL_VERSION = 1;
/** TCP (HTTP) dan UDP (penemuan) — 8737 dipakai Kontrol Lokal NexbillAgent. */
export const PC_AGENT_PORT = 8739;
export const PC_DISCOVER_PROBE = "NEXBILL_PC_DISCOVER 1";
export const PC_SIG_HEADER = "X-Nexbill-Sig";
export const PC_NONCE_TTL_MS = 30_000;
/** Salah kode sebanyak ini → PC Agent membuat kode baru (mencegah tebak-tebakan 6 angka). */
export const PC_PAIR_MAX_ATTEMPTS = 5;
export const PC_MESSAGE_MAX = 200;
/** Batas atas sisa waktu yang diterima (24 jam) — sama longgarnya dengan sesi terpanjang yang masuk akal. */
export const PC_MAX_REMAINING_MS = 24 * 60 * 60 * 1000;

export const PC_COMMANDS = ["lock", "unlock", "state", "message", "restart", "shutdown"] as const;
export type PcCommand = (typeof PC_COMMANDS)[number];

/** Alasan layar kunci — PC Agent memilih teksnya ("Hubungi kasir", "DIJEDA", "Waktu habis", "Dikunci kasir"). */
export const PC_LOCK_REASONS = ["idle", "paused", "time_up", "staff"] as const;
export type PcLockReason = (typeof PC_LOCK_REASONS)[number];

export const PC_POWER_ACTIONS = ["restart", "shutdown"] as const;
export type PcPowerAction = (typeof PC_POWER_ACTIONS)[number];

/** Yang dilaporkan PC Agent tentang dirinya — balasan penemuan dan GET /v1/info. Tanpa rahasia. */
export interface PcAgentInfo {
  pcId: string;
  name: string;
  version: string;
  port: number;
  paired: boolean;
}

/** Status kunci PC — bagian dari balasan /v1/cmd. */
export interface PcAgentStatus {
  pcId: string;
  locked: boolean;
  /** Sisa waktu main (ms) saat dibuka; null = tanpa batas waktu, atau sedang terkunci. */
  remainingMs: number | null;
  reason: PcLockReason | null;
  version: string;
}

/** Hasil pairing yang dikirim NexbillAgent ke server (lewat WSS yang terautentikasi). */
export interface PcPairResult {
  pcId: string;
  /** Kunci perangkat base64url (32 byte) — disimpan di devices.config, dipakai menandatangani perintah. */
  key: string;
  name: string;
  version: string;
}

// ---------------------------------------------------------------------------------------------
// Validasi — nilai dari luar (dispatch, laporan agent, input dashboard) tidak dipercaya begitu saja.
// ---------------------------------------------------------------------------------------------

/** ID PC buatan PC Agent: 8–40 huruf kecil/angka. */
export function validatePcId(value: unknown): string | null {
  return typeof value === "string" && /^[a-z0-9]{8,40}$/.test(value) ? value : null;
}

/** Kode pairing yang tampil di layar PC: tepat 6 angka (spasi diabaikan). */
export function validatePairCode(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const v = String(value).replace(/\s+/g, "");
  return /^\d{6}$/.test(v) ? v : null;
}

/** Kunci perangkat: base64url tanpa padding dari 32 byte (43 karakter). */
export function validatePcKey(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

export function validatePcPort(value: unknown): number | null {
  if (value === undefined || value === null) return PC_AGENT_PORT;
  return typeof value === "number" && Number.isInteger(value) && value >= 1024 && value <= 65535 ? value : null;
}

/** undefined = tidak diisi; null = tanpa batas waktu; angka = sisa waktu (ms). "invalid" = ditolak. */
export function validateRemainingMs(value: unknown): number | null | undefined | "invalid" {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) return "invalid";
  if (value <= 0 || value > PC_MAX_REMAINING_MS) return "invalid";
  return Math.round(value);
}

export function isPcLockReason(value: unknown): value is PcLockReason {
  return typeof value === "string" && (PC_LOCK_REASONS as readonly string[]).includes(value);
}

export function isPcPowerAction(value: unknown): value is PcPowerAction {
  return typeof value === "string" && (PC_POWER_ACTIONS as readonly string[]).includes(value);
}

/**
 * Pesan kasir untuk layar PC: karakter kontrol dibuang, spasi dirapikan, maks. PC_MESSAGE_MAX.
 * Hanya DITAMPILKAN sebagai teks oleh PC Agent — tidak pernah ditafsirkan sebagai perintah/HTML.
 */
export function sanitizePcMessage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!v) return null;
  return v.length > PC_MESSAGE_MAX ? v.slice(0, PC_MESSAGE_MAX) : v;
}

/** Balasan penemuan / GET /v1/info dari PC Agent → PcAgentInfo yang sudah dibersihkan, atau null. */
export function sanitizePcAgentInfo(raw: unknown): PcAgentInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const pcId = validatePcId(r.pcId);
  const port = validatePcPort(r.port);
  if (!pcId || port === null) return null;
  const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 60) : pcId.slice(0, 8);
  const version = typeof r.version === "string" && /^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/.test(r.version) ? r.version : "0.0";
  return { pcId, name, version, port, paired: r.paired === true };
}

/** Status dari PC Agent → PcAgentStatus yang sudah dibersihkan, atau null. */
export function sanitizePcStatus(raw: unknown): PcAgentStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const pcId = validatePcId(r.pcId);
  if (!pcId || typeof r.locked !== "boolean") return null;
  const rem = typeof r.remainingMs === "number" && Number.isFinite(r.remainingMs) && r.remainingMs > 0 ? Math.round(r.remainingMs) : null;
  const version = typeof r.version === "string" && /^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/.test(r.version) ? r.version : "0.0";
  return { pcId, locked: r.locked, remainingMs: r.locked ? null : rem, reason: r.locked && isPcLockReason(r.reason) ? r.reason : null, version };
}

/** Body perintah /v1/cmd. Urutan kunci tetap; yang ditandatangani adalah string hasil fungsi ini apa adanya. */
export function buildCommandBody(input: { pcId: string; cmd: PcCommand; nonce: string; args?: Record<string, unknown> }): string {
  return JSON.stringify({ v: PC_AGENT_PROTOCOL_VERSION, pcId: input.pcId, cmd: input.cmd, nonce: input.nonce, args: input.args ?? {} });
}

// ---------------------------------------------------------------------------------------------
// Status sesi → keadaan PC yang diinginkan (dipakai adapter saat sesi mulai/jeda/lanjut/tambah waktu).
// ---------------------------------------------------------------------------------------------

export type PcDesiredState = { cmd: "unlock"; remainingMs: number | null } | { cmd: "lock"; reason: PcLockReason };

export interface PcSessionInput {
  status: string;
  startedAt: string;
  accumulatedPauseMs: number;
  plannedMinutes: number | null;
  extendedMinutes: number;
}

/**
 * Tidak ada sesi → kunci ("idle"). Dijeda → kunci ("paused"): beda dengan TV yang tetap menyala saat
 * jeda, PC yang ditinggal harus terkunci supaya tidak dipakai orang lain (keputusan PC-AGENT-DESIGN §4).
 * Berjalan → buka dengan sisa waktu (null = main bebas); waktu sudah habis → kunci ("time_up").
 */
export function desiredPcState(session: PcSessionInput | null, nowMs: number): PcDesiredState {
  if (!session || (session.status !== "running" && session.status !== "paused")) return { cmd: "lock", reason: "idle" };
  if (session.status === "paused") return { cmd: "lock", reason: "paused" };
  if (session.plannedMinutes === null) return { cmd: "unlock", remainingMs: null };
  const start = Date.parse(session.startedAt);
  if (!Number.isFinite(start)) return { cmd: "unlock", remainingMs: null };
  const endsAt = start + (session.accumulatedPauseMs || 0) + (session.plannedMinutes + (session.extendedMinutes || 0)) * 60_000;
  const remaining = endsAt - nowMs;
  if (remaining <= 0) return { cmd: "lock", reason: "time_up" };
  return { cmd: "unlock", remainingMs: Math.min(Math.round(remaining), PC_MAX_REMAINING_MS) };
}

// ---------------------------------------------------------------------------------------------
// Dispatch Relay Hub (app → hub → NexbillAgent). Divalidasi di hub DAN diulang oleh agent.
// ---------------------------------------------------------------------------------------------

/**
 * Bahasa layar kunci & pesan di PC (sama dengan bahasa dashboard). Dikirim bersama SETIAP perintah
 * bertanda tangan (bahasa outlet, outlets.preferredLang); PC menyimpannya. PC Agent/NexbillAgent lama
 * mengabaikannya — aman untuk versi campuran.
 */
export const PC_LANGS = ["id", "en", "ms", "th", "vi", "fil"] as const;
export type PcLang = (typeof PC_LANGS)[number];
export function toPcLang(value: unknown): PcLang | undefined {
  return typeof value === "string" && (PC_LANGS as readonly string[]).includes(value) ? (value as PcLang) : undefined;
}

export const PC_RELAY_ACTIONS = ["pcScan", "pcPair", "pcState", "pcUnlock", "pcLock", "pcMessage", "pcPower"] as const;
export type PcRelayAction = (typeof PC_RELAY_ACTIONS)[number];

export function isPcRelayAction(value: unknown): value is PcRelayAction {
  return typeof value === "string" && (PC_RELAY_ACTIONS as readonly string[]).includes(value);
}

/** Parameter khusus PC di RelayDispatchRequest/RelayCommandMessage (`pc`). */
export interface RelayPcParams {
  /** ID PC (semua aksi kecuali pcScan/pcPair). */
  id?: string;
  /** Kunci perangkat (semua aksi kecuali pcScan/pcPair). Lewat dispatch terautentikasi + WSS saja. */
  key?: string;
  /** pcPair: kode 6 angka yang tampil di layar PC. */
  code?: string;
  /** pcUnlock: sisa waktu (ms); null = tanpa batas. */
  remainingMs?: number | null;
  /** pcLock */
  reason?: PcLockReason;
  /** pcMessage */
  text?: string;
  /** pcPower */
  power?: PcPowerAction;
  /** Semua aksi bertanda tangan: bahasa tampilan di PC (lihat PC_LANGS). */
  lang?: PcLang;
}

/** Hasil aksi PC di balasan agent / dispatch. */
export interface RelayPcResult {
  status?: PcAgentStatus;
  pair?: PcPairResult;
  /** pcScan: PC yang menjawab siaran penemuan, dengan IP pengirim balasannya. */
  found?: (PcAgentInfo & { ip: string })[];
}

export type PcDispatchCheck =
  | { ok: true; ip: string; port: number; pc: RelayPcParams }
  | { ok: false; error: string };

/**
 * Hanya parameter milik aksinya yang diteruskan — sisanya dibuang, seperti hdmiPort/browserPackage di
 * jalur TV. pcScan tidak punya tujuan (agent menyiarkan ke LAN), jadi ip/port diabaikan.
 */
export function validatePcDispatch(
  action: PcRelayAction,
  ip: unknown,
  port: unknown,
  raw: unknown,
  isPrivateLanIPv4: (ip: unknown) => boolean
): PcDispatchCheck {
  const pc = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (action === "pcScan") return { ok: true, ip: "", port: PC_AGENT_PORT, pc: {} };
  if (!isPrivateLanIPv4(ip)) return { ok: false, error: "IP PC harus alamat jaringan lokal (192.168.x.x, 10.x.x.x, 172.16-31.x.x)." };
  const p = validatePcPort(port);
  if (p === null) return { ok: false, error: "Port PC Agent tidak valid." };
  const target = String(ip).trim();
  if (action === "pcPair") {
    const code = validatePairCode(pc.code);
    if (!code) return { ok: false, error: "Kode pairing harus 6 angka (lihat layar kunci PC)." };
    return { ok: true, ip: target, port: p, pc: { code } };
  }
  const id = validatePcId(pc.id);
  const key = validatePcKey(pc.key);
  if (!id || !key) return { ok: false, error: "PC ini belum dipasangkan dengan benar — pasangkan ulang dari halaman PC Gaming." };
  const lang = toPcLang(pc.lang);
  const base: RelayPcParams = lang ? { id, key, lang } : { id, key };
  switch (action) {
    case "pcState":
      return { ok: true, ip: target, port: p, pc: base };
    case "pcUnlock": {
      const rem = validateRemainingMs(pc.remainingMs);
      if (rem === "invalid" || rem === undefined) return { ok: false, error: "Sisa waktu untuk membuka PC tidak valid." };
      return { ok: true, ip: target, port: p, pc: { ...base, remainingMs: rem } };
    }
    case "pcLock":
      return { ok: true, ip: target, port: p, pc: { ...base, reason: isPcLockReason(pc.reason) ? pc.reason : "staff" } };
    case "pcMessage": {
      const text = sanitizePcMessage(pc.text);
      if (!text) return { ok: false, error: "Pesan untuk PC kosong." };
      return { ok: true, ip: target, port: p, pc: { ...base, text } };
    }
    case "pcPower":
      if (!isPcPowerAction(pc.power)) return { ok: false, error: 'Perintah daya PC harus "restart" atau "shutdown".' };
      return { ok: true, ip: target, port: p, pc: { ...base, power: pc.power } };
  }
}

// ---------------------------------------------------------------------------------------------
// devices.config PC — kunci perangkat tidak pernah dikirim ke browser.
// ---------------------------------------------------------------------------------------------

/** Protokol perangkat untuk seat PC (lib/devices/adapters/pc-agent-relay.ts). */
export const PC_DEVICE_PROTOCOL = "pc_agent_relay";

/**
 * devices.config PC tanpa `key` (diganti `paired: true`) — untuk SETIAP respons API yang memuat baris
 * devices. Konfigurasi lain dikembalikan apa adanya.
 */
export function redactDeviceConfig(protocol: string, config: string | null): string | null {
  if (protocol !== PC_DEVICE_PROTOCOL || !config) return config;
  try {
    const v: unknown = JSON.parse(config);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const { key, ...rest } = v as Record<string, unknown>;
    return JSON.stringify({ ...rest, paired: typeof key === "string" && key.length > 0 });
  } catch {
    return null;
  }
}
