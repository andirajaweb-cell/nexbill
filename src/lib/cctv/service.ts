import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/db/client";
import { activitySyncState, relayAgents } from "@/db/schema";
import { lockEntity } from "@/lib/accounting/journal";
import { dispatchPcToHub } from "@/lib/devices/adapters/pc-agent-relay";
import { isPrivateLanIPv4, parseStoredCapabilities } from "@/lib/relay/capabilities";
import type { RelayDispatchResponse } from "@/lib/relay/config";
import { buildCameraSource, CCTV_BRANDS, CCTV_MAX_CAMERAS, isCctvBrand, maskSource, type CameraConfig, type CctvBrand, type CctvFound, type CctvRelayAction, type RelayCctvParams } from "./protocol";

/**
 * Daftar kamera per outlet disimpan di activity_sync_state (kunci "cctv:<outletId>") — tanpa migrasi.
 * Kata sandi kamera dienkripsi (AES-256-GCM) dan hanya dibuka di server saat perintah dikirim ke agent;
 * ke browser yang dikirim hanya "sudah diisi / belum".
 */

const storeKey = (outletId: string) => `cctv:${outletId}`;

/** Galat yang pesannya untuk pengguna (HTTP 400). */
export class CctvError extends Error {
  /**
   * "auth" = kata sandi kamera salah: layar TIDAK boleh mencoba ulang sendiri (kamera mengunci diri setelah
   * beberapa kali salah). "stream" = alamat sub-stream tidak ada: layar mencoba stream utama.
   */
  constructor(message: string, readonly code?: "auth" | "stream") {
    super(message);
  }
}

/** Kalimatnya dibuat cctvErrorText di nexbill-agent-dist/index.js — ubah keduanya bersama. */
function agentErrorCode(message: string): "auth" | "stream" | undefined {
  if (message.includes("kata sandi kamera salah")) return "auth";
  if (message.includes("alamat stream/channel-nya tidak ada")) return "stream";
  return undefined;
}

interface StoredCamera {
  id: string;
  name: string;
  brand: CctvBrand;
  relayAgentId: string;
  ip: string;
  port: number | null;
  username: string;
  channel: number;
  /** Terenkripsi: JSON { password, mainUrl, subUrl }. */
  secret: string;
}

export interface CameraView {
  id: string;
  name: string;
  brand: CctvBrand;
  relayAgentId: string;
  ip: string;
  port: number | null;
  username: string;
  channel: number;
  hasPassword: boolean;
  mainUrl: string;
  subUrl: string;
}

export interface CctvAgentView {
  id: string;
  name: string;
  online: boolean;
  capable: boolean;
  agentVersion: string | null;
}

// ---------------------------------------------------------------- Enkripsi

function cipherKey(outletId: string): Buffer {
  const base = process.env.CCTV_SECRET_KEY || process.env.JWT_SECRET;
  if (!base) {
    if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET belum diisi — kata sandi kamera tidak bisa disimpan dengan aman.");
    return Buffer.from(hkdfSync("sha256", "dev", outletId, "nexbill-cctv-1", 32));
  }
  return Buffer.from(hkdfSync("sha256", base, outletId, "nexbill-cctv-1", 32));
}

export function sealSecret(outletId: string, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cipherKey(outletId), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** null = tidak bisa dibuka (kunci server berganti) → pemilik diminta mengisi ulang kata sandinya. */
export function openSecret(outletId: string, sealed: string): string | null {
  try {
    const buf = Buffer.from(sealed, "base64");
    const d = createDecipheriv("aes-256-gcm", cipherKey(outletId), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

interface Secret {
  password: string;
  mainUrl: string;
  subUrl: string;
}

function readSecret(outletId: string, cam: StoredCamera): Secret | null {
  const plain = openSecret(outletId, cam.secret);
  if (plain === null) return null;
  return { password: "", mainUrl: "", subUrl: "", ...(JSON.parse(plain) as Partial<Secret>) };
}

// ---------------------------------------------------------------- Penyimpanan

async function readCameras(outletId: string, dbc: DbOrTx = db): Promise<StoredCamera[]> {
  const [row] = await dbc.select({ payload: activitySyncState.payload }).from(activitySyncState).where(eq(activitySyncState.key, storeKey(outletId))).limit(1);
  if (!row?.payload) return [];
  const v = JSON.parse(row.payload) as { cameras?: StoredCamera[] };
  return Array.isArray(v.cameras) ? v.cameras : [];
}

/** Baca–ubah–simpan di bawah kunci, supaya dua staf yang mengubah bersamaan tidak saling menimpa. */
async function mutateCameras<T>(outletId: string, fn: (cameras: StoredCamera[]) => { cameras: StoredCamera[]; result: T }): Promise<T> {
  return db.transaction(async (tx) => {
    await lockEntity(tx, storeKey(outletId));
    const { cameras, result } = fn(await readCameras(outletId, tx));
    const payload = JSON.stringify({ cameras });
    const now = new Date().toISOString();
    await tx
      .insert(activitySyncState)
      .values({ key: storeKey(outletId), payload, updatedAt: now })
      .onConflictDoUpdate({ target: activitySyncState.key, set: { payload, updatedAt: now } });
    return result;
  });
}

function toView(outletId: string, c: StoredCamera): CameraView {
  const s = readSecret(outletId, c);
  return {
    id: c.id, name: c.name, brand: c.brand, relayAgentId: c.relayAgentId, ip: c.ip, port: c.port, username: c.username, channel: c.channel,
    hasPassword: !!s?.password,
    mainUrl: maskSource(s?.mainUrl ?? ""),
    subUrl: maskSource(s?.subUrl ?? ""),
  };
}

export async function listCameras(outletId: string): Promise<CameraView[]> {
  return (await readCameras(outletId)).map((c) => toView(outletId, c));
}

export async function listCctvAgents(outletId: string): Promise<CctvAgentView[]> {
  return (await agentsWithToken(outletId)).map(({ token: _token, ...view }) => view);
}

async function agentsWithToken(outletId: string): Promise<(CctvAgentView & { token: string })[]> {
  const rows = await db
    .select({ id: relayAgents.id, name: relayAgents.name, token: relayAgents.token, status: relayAgents.status, agentVersion: relayAgents.agentVersion, capabilities: relayAgents.capabilities })
    .from(relayAgents)
    .where(eq(relayAgents.outletId, outletId));
  return rows.map((r) => ({ id: r.id, name: r.name, token: r.token, online: r.status === "online", capable: parseStoredCapabilities(r.capabilities).includes("cctv"), agentVersion: r.agentVersion }));
}

// ---------------------------------------------------------------- Ubah daftar

export type CameraInput = Partial<Record<"name" | "brand" | "relayAgentId" | "ip" | "port" | "username" | "password" | "channel" | "channelCount" | "mainUrl" | "subUrl", unknown>>;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** Gabungkan isian formulir dengan data tersimpan. Kata sandi/alamat yang tidak diubah tetap memakai yang lama. */
function resolveInput(outletId: string, input: CameraInput, existing?: StoredCamera): { config: CameraConfig; name: string; relayAgentId: string } {
  const old = existing ? readSecret(outletId, existing) : null;
  const brand = input.brand ?? existing?.brand;
  if (!isCctvBrand(brand)) throw new CctvError("Pilih merek kamera.");
  const ip = input.ip !== undefined ? str(input.ip, 15) : existing?.ip ?? "";
  const keepUrl = (v: unknown, prev: string) => {
    const s = str(v, 600);
    // Browser hanya menerima alamat bersensor; bila dikirim balik apa adanya berarti tidak diubah.
    if (v === undefined || (s && s === maskSource(prev))) return prev;
    if (s.includes("•")) throw new CctvError("Tulis ulang kata sandi di dalam alamat stream.");
    return s;
  };
  const password = typeof input.password === "string" && input.password !== "" ? input.password.slice(0, 128) : old?.password ?? "";
  // Kata sandi lama tidak boleh ikut terkirim ke alamat lain yang baru diketik.
  if (existing && !input.password && old?.password && brand !== "custom" && ip !== existing.ip) throw new CctvError("IP kamera berubah — isi ulang kata sandinya.");
  const portRaw = input.port !== undefined ? input.port : existing?.port;
  const port = portRaw === null || portRaw === undefined || portRaw === "" ? null : int(portRaw, 1, 65535);
  if (port === null && portRaw !== null && portRaw !== undefined && portRaw !== "") throw new CctvError("Port harus angka 1–65535.");
  const config: CameraConfig = {
    brand,
    ip: brand === "custom" ? "" : ip,
    port,
    username: input.username !== undefined ? str(input.username, 64) : existing?.username ?? "",
    password,
    channel: int(input.channel ?? existing?.channel ?? 1, 1, 64) ?? 1,
    mainUrl: brand === "custom" ? keepUrl(input.mainUrl, old?.mainUrl ?? "") : "",
    subUrl: brand === "custom" ? keepUrl(input.subUrl, old?.subUrl ?? "") : "",
  };
  if (brand !== "custom" && !isPrivateLanIPv4(config.ip)) throw new CctvError("IP kamera harus alamat jaringan lokal, mis. 192.168.1.10.");
  try {
    buildCameraSource(config, "main");
    buildCameraSource(config, "sub");
  } catch (err) {
    throw new CctvError((err as Error).message);
  }
  return { config, name: input.name !== undefined ? str(input.name, 60) : existing?.name ?? "", relayAgentId: str(input.relayAgentId, 64) || existing?.relayAgentId || "" };
}

function toStored(outletId: string, id: string, name: string, relayAgentId: string, c: CameraConfig): StoredCamera {
  return { id, name, brand: c.brand, relayAgentId, ip: c.ip, port: c.port, username: c.username, channel: c.channel, secret: sealSecret(outletId, JSON.stringify({ password: c.password, mainUrl: c.mainUrl, subUrl: c.subUrl })) };
}

async function assertAgent(outletId: string, relayAgentId: string): Promise<void> {
  if (!(await agentsWithToken(outletId)).some((a) => a.id === relayAgentId)) throw new CctvError("Pilih PC (NexbillAgent) yang satu jaringan dengan kamera.");
}

/** channelCount > 1 = DVR/NVR: semua channel mulai dari `channel` ditambahkan sekaligus. */
export async function addCameras(outletId: string, input: CameraInput): Promise<CameraView[]> {
  const { config, name, relayAgentId } = resolveInput(outletId, input);
  await assertAgent(outletId, relayAgentId);
  const multi = config.brand !== "custom" && CCTV_BRANDS[config.brand].channels ? int(input.channelCount ?? 1, 1, 32) ?? 1 : 1;
  const base = name || (config.brand === "custom" ? "CCTV" : `CCTV ${config.ip}`);
  const added = Array.from({ length: multi }, (_, i) => toStored(outletId, randomUUID(), multi > 1 ? `${base} ${config.channel + i}` : base, relayAgentId, { ...config, channel: config.channel + i }));
  return mutateCameras(outletId, (cameras) => {
    if (cameras.length + added.length > CCTV_MAX_CAMERAS) throw new CctvError(`Maksimal ${CCTV_MAX_CAMERAS} kamera per outlet.`);
    return { cameras: [...cameras, ...added], result: added.map((c) => toView(outletId, c)) };
  });
}

export async function updateCamera(outletId: string, id: string, input: CameraInput): Promise<CameraView> {
  if (input.relayAgentId !== undefined) await assertAgent(outletId, str(input.relayAgentId, 64));
  return mutateCameras(outletId, (cameras) => {
    const cur = cameras.find((c) => c.id === id);
    if (!cur) throw new CctvError("Kamera tidak ditemukan.");
    const { config, name, relayAgentId } = resolveInput(outletId, input, cur);
    const next = toStored(outletId, id, name || cur.name, relayAgentId, config);
    return { cameras: cameras.map((c) => (c.id === id ? next : c)), result: toView(outletId, next) };
  });
}

export async function deleteCamera(outletId: string, id: string): Promise<string> {
  return mutateCameras(outletId, (cameras) => {
    const cur = cameras.find((c) => c.id === id);
    if (!cur) throw new CctvError("Kamera tidak ditemukan.");
    return { cameras: cameras.filter((c) => c.id !== id), result: cur.name };
  });
}

/** Urutan tampil di layar split. Kamera yang tidak disebut (baru ditambah staf lain) tetap di belakang. */
export async function reorderCameras(outletId: string, ids: unknown): Promise<void> {
  const order = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  const rank = new Map(order.map((id, i) => [id, i]));
  await mutateCameras(outletId, (cameras) => ({ cameras: [...cameras].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6)), result: undefined }));
}

// ---------------------------------------------------------------- Perintah ke agent

async function toAgent(outletId: string, relayAgentId: string, action: CctvRelayAction, cctv: RelayCctvParams): Promise<RelayDispatchResponse> {
  const agent = (await agentsWithToken(outletId)).find((a) => a.id === relayAgentId);
  if (!agent) throw new CctvError("PC (NexbillAgent) untuk kamera ini sudah tidak ada — ubah kameranya dan pilih PC lain.");
  // Hub yang belum di-deploy ulang menolak aksi cctv* sebagai "tidak dikenal" — pesannya untuk pemilik, bukan teknisi.
  const res = await dispatchPcToHub({ relayAgentToken: agent.token, action, ip: "", port: 0, cctv });
  if (res.ok) return res;
  if (res.code === "UNKNOWN_ACTION") throw new CctvError("Server penghubung NEXBILL belum mendukung CCTV. Coba lagi nanti.");
  if (res.code === "TIMEOUT") throw new CctvError("Kamera atau NexbillAgent tidak menjawab. Pastikan kamera menyala dan satu jaringan dengan PC outlet.");
  const message = res.error || "Kamera tidak bisa dibuka.";
  throw new CctvError(message, agentErrorCode(message));
}

export async function offerStream(outletId: string, cameraId: string, quality: "main" | "sub", sdp: string): Promise<string> {
  const cam = (await readCameras(outletId)).find((c) => c.id === cameraId);
  if (!cam) throw new CctvError("Kamera tidak ditemukan.");
  const secret = readSecret(outletId, cam);
  if (!secret) throw new CctvError("Kata sandi kamera perlu diisi ulang.");
  const res = await toAgent(outletId, cam.relayAgentId, "cctvOffer", { source: buildCameraSource({ ...cam, ...secret }, quality), sdp });
  const answer = res.cctv?.sdp;
  if (typeof answer !== "string" || !answer.startsWith("v=0")) throw new CctvError("NexbillAgent membalas dengan data yang tidak lengkap. Coba lagi.");
  return answer;
}

/** Tes koneksi dari formulir (kamera baru, atau kamera tersimpan dengan isian yang sedang diubah). */
export async function testCamera(outletId: string, input: CameraInput, cameraId?: string): Promise<{ codecs: string[] }> {
  const existing = cameraId ? (await readCameras(outletId)).find((c) => c.id === cameraId) : undefined;
  const { config, relayAgentId } = resolveInput(outletId, input, existing);
  const res = await toAgent(outletId, relayAgentId, "cctvTest", { source: buildCameraSource(config, "main") });
  return { codecs: (res.cctv?.codecs ?? []).filter((c) => typeof c === "string").slice(0, 5) };
}

export async function scanCameras(outletId: string): Promise<{ found: (CctvFound & { relayAgentId: string })[]; errors: string[]; noAgent: boolean }> {
  const agents = (await agentsWithToken(outletId)).filter((a) => a.online && a.capable);
  const errors: string[] = [];
  const found = new Map<string, CctvFound & { relayAgentId: string }>();
  await Promise.all(
    agents.map(async (a) => {
      try {
        const res = await toAgent(outletId, a.id, "cctvScan", {});
        for (const f of res.cctv?.found ?? []) {
          if (isPrivateLanIPv4(f?.ip) && !found.has(f.ip)) found.set(f.ip, { ip: f.ip, port: int(f.port, 1, 65535) ?? 80, name: str(f.name, 80), relayAgentId: a.id });
        }
      } catch (err) {
        errors.push(`${a.name}: ${(err as Error).message}`);
      }
    })
  );
  return { found: [...found.values()].sort((a, b) => a.ip.localeCompare(b.ip, undefined, { numeric: true })), errors, noAgent: agents.length === 0 };
}

// ---------------------------------------------------------------- ICE

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

/**
 * STUN publik (sama dengan bawaan go2rtc) cukup untuk kebanyakan jaringan. Sebagian kecil jaringan
 * (NAT simetris, sebagian data seluler) butuh TURN — pemilik bisa menambahkannya lewat env
 * CCTV_ICE_SERVERS (JSON daftar RTCIceServer) tanpa mengubah kode.
 */
export function cctvIceServers(): IceServer[] {
  const base: IceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
  try {
    const extra: unknown = JSON.parse(process.env.CCTV_ICE_SERVERS || "[]");
    return Array.isArray(extra) ? [...base, ...(extra as IceServer[])] : base;
  } catch {
    return base;
  }
}

