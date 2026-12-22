import { DeviceAdapter, DeviceRecord, DevicePowerState } from "../types";
import { db } from "@/db/client";
import { devices, outlets, relayAgents, rentalSessions, rentalUnits } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { RELAY_HTTP_PORT, RELAY_HUB_DISPATCH_SECRET, RELAY_HUB_DISPATCH_URL, RelayDispatchRequest, RelayDispatchResponse } from "@/lib/relay/config";
import { PC_AGENT_PORT, desiredPcState, toPcLang, type PcLang, type PcRelayAction, type RelayPcParams } from "@/lib/pc-agent/protocol";

/**
 * NEXBILL PC Agent (seat PC gaming/warnet) lewat NexbillAgent 1.9+ di LAN outlet — protokol perangkat
 * "pc_agent_relay". Jalurnya sama dengan TV LAN: app → Relay Hub → NexbillAgent (WSS) → PC Agent
 * (HTTP di LAN, perintah bertanda tangan). Rancangan: PC-AGENT-DESIGN.md; protokol: lib/pc-agent/protocol.ts.
 *
 * Arti "nyala/mati" untuk PC (supaya seluruh alur sesi yang sudah ada — mulai, selesai, auto-stop
 * scheduler, sinkron Mode Offline, antrean ulang device-retry — langsung berlaku tanpa diubah):
 *   turnOn  = samakan PC dengan sesi unitnya: berjalan → BUKA + sisa waktu; dijeda → kunci "DIJEDA";
 *             tanpa sesi (tombol manual staf di Kontrol Perangkat) → buka tanpa batas waktu.
 *   turnOff = KUNCI ("Hubungi kasir").
 *   getState= terbuka → "on", terkunci → "off".
 *
 * devices.config (JSON, dibuat oleh POST /api/rental-pc/pair — tidak diketik merchant):
 *   { relayAgentId, pcId, ip, port, key, name }
 * `key` adalah kunci perangkat hasil pairing ECDH; ia hanya meninggalkan server lewat dispatch hub yang
 * terautentikasi dan local_config (WSS) ke agent yang memasangkannya — tidak pernah ke browser.
 */

export interface PcDeviceConfig {
  relayAgentId?: string;
  pcId?: string;
  ip?: string;
  port?: number;
  key?: string;
  name?: string;
}

export function parsePcDeviceConfig(config: string | null | undefined): PcDeviceConfig {
  if (!config) return {};
  try {
    const v: unknown = JSON.parse(config);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as PcDeviceConfig) : {};
  } catch {
    return {};
  }
}

/** Dipakai perintah PC (bukan TV): hub → agent → PC biasanya < 2 dtk; pcScan menunggu balasan siaran ~3 dtk. */
const PC_DISPATCH_TIMEOUT_MS = 12_000;

/** POST ke /dispatch hub. Kegagalan jaringan dikembalikan sebagai { ok:false, code }, tidak dilempar. */
export async function dispatchPcToHub(body: RelayDispatchRequest): Promise<RelayDispatchResponse> {
  const dispatchUrl = RELAY_HUB_DISPATCH_URL || `http://127.0.0.1:${RELAY_HTTP_PORT}/dispatch`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (RELAY_HUB_DISPATCH_SECRET) headers["Authorization"] = `Bearer ${RELAY_HUB_DISPATCH_SECRET}`;
  let res: Response;
  try {
    res = await fetch(dispatchUrl, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(PC_DISPATCH_TIMEOUT_MS) });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return { ok: false, code: "TIMEOUT", error: `NexbillAgent atau PC tidak menjawab dalam ${PC_DISPATCH_TIMEOUT_MS / 1000} detik. Pastikan PC menyala dan satu WiFi/LAN dengan PC kasir.` };
    }
    return { ok: false, code: "HUB_UNREACHABLE", error: "Tidak bisa menghubungi Relay Hub. Pastikan proses relay hub berjalan." };
  }
  if (res.status === 401) return { ok: false, code: "HUB_REJECTED", error: "Relay Hub menolak permintaan (401) — RELAY_HUB_DISPATCH_SECRET tidak cocok." };
  try {
    return (await res.json()) as RelayDispatchResponse;
  } catch {
    return { ok: false, code: "HUB_UNREACHABLE", error: `Relay Hub membalas dengan format yang tidak dikenali (HTTP ${res.status}).` };
  }
}

/** Token agent milik outlet yang sama, atau galat konfigurasi yang jelas. */
export async function relayAgentTokenFor(outletId: string, relayAgentId: string | undefined, label: string): Promise<string> {
  if (!relayAgentId) throw new Error(`${label} belum dipasangkan lewat NexbillAgent.`);
  // Kolom dipilih eksplisit (pola android-tv-relay.ts): tetap jalan walau migrasi kolom agent belum dijalankan.
  const [agent] = await db
    .select({ outletId: relayAgents.outletId, token: relayAgents.token })
    .from(relayAgents)
    .where(eq(relayAgents.id, relayAgentId))
    .limit(1);
  if (!agent || agent.outletId !== outletId) throw new Error(`NexbillAgent untuk ${label} tidak ditemukan di outlet ini — pasangkan ulang PC-nya.`);
  return agent.token;
}

/** Bahasa outlet (Pengaturan › negara outlet) untuk layar kunci PC; galat/kolom kosong → tanpa bahasa (PC memakai yang terakhir). */
async function outletPcLang(outletId: string): Promise<PcLang | undefined> {
  try {
    const [o] = await db.select({ lang: outlets.preferredLang }).from(outlets).where(eq(outlets.id, outletId)).limit(1);
    return toPcLang(o?.lang);
  } catch {
    return undefined;
  }
}

/**
 * Satu perintah ke PC Agent milik perangkat ini. MELEMPAR hanya untuk konfigurasi yang rusak
 * (belum dipasangkan); kegagalan di jalan dikembalikan sebagai { ok:false } supaya pemanggil memilih.
 */
export async function sendPcCommand(device: DeviceRecord, action: Exclude<PcRelayAction, "pcScan" | "pcPair">, pc: Omit<RelayPcParams, "id" | "key" | "code"> = {}): Promise<RelayDispatchResponse> {
  const cfg = parsePcDeviceConfig(device.config);
  if (!cfg.pcId || !cfg.key || !cfg.ip) throw new Error(`PC "${device.name}" belum dipasangkan — pasangkan dari halaman PC Gaming.`);
  const token = await relayAgentTokenFor(device.outletId, cfg.relayAgentId, `PC "${device.name}"`);
  const lang = pc.lang ?? (await outletPcLang(device.outletId));
  return dispatchPcToHub({ relayAgentToken: token, action, ip: cfg.ip, port: cfg.port || PC_AGENT_PORT, pc: { ...pc, ...(lang ? { lang } : {}), id: cfg.pcId, key: cfg.key } });
}

/** Sesi aktif (berjalan/dijeda) di seat yang memakai perangkat ini, atau null. */
async function activeSessionForDevice(device: DeviceRecord) {
  const units = await db
    .select({ id: rentalUnits.id })
    .from(rentalUnits)
    .where(and(eq(rentalUnits.deviceId, device.id), eq(rentalUnits.outletId, device.outletId)));
  if (units.length === 0) return null;
  const [session] = await db
    .select()
    .from(rentalSessions)
    .where(and(inArray(rentalSessions.rentalUnitId, units.map((u) => u.id)), inArray(rentalSessions.status, ["running", "paused"] as const)))
    .limit(1);
  return session ?? null;
}

/** Menyamakan PC dengan sesi seat-nya (lihat turnOn di atas). Mengembalikan balasan hub apa adanya. */
export async function applyPcSessionState(device: DeviceRecord, opts: { noSessionMeansUnlock?: boolean } = {}): Promise<RelayDispatchResponse> {
  const session = await activeSessionForDevice(device);
  if (!session && opts.noSessionMeansUnlock) return sendPcCommand(device, "pcUnlock", { remainingMs: null });
  const want = desiredPcState(session, Date.now());
  return want.cmd === "unlock" ? sendPcCommand(device, "pcUnlock", { remainingMs: want.remainingMs }) : sendPcCommand(device, "pcLock", { reason: want.reason });
}

function orThrow(result: RelayDispatchResponse, device: DeviceRecord): RelayDispatchResponse {
  if (!result.ok) throw new Error(result.error || `NexbillAgent gagal mengontrol PC "${device.name}".`);
  return result;
}

export const pcAgentRelayAdapter: DeviceAdapter = {
  async turnOn(device) {
    orThrow(await applyPcSessionState(device, { noSessionMeansUnlock: true }), device);
  },
  async turnOff(device) {
    orThrow(await sendPcCommand(device, "pcLock", { reason: "idle" }), device);
  },
  async getState(device): Promise<DevicePowerState> {
    try {
      const status = orThrow(await sendPcCommand(device, "pcState"), device).pc?.status;
      if (!status) return "unknown";
      return status.locked ? "off" : "on";
    } catch {
      return "unknown";
    }
  },
};

/**
 * Jeda / lanjut / tambah waktu tidak menyalakan-mematikan perangkat lain (TV tetap menyala saat jeda),
 * tapi PC Agent menegakkan timernya SENDIRI — jadi PC harus diberi tahu: dijeda → kunci, dilanjutkan →
 * buka, diperpanjang → sisa waktu baru (tanpa itu PC terkunci pada waktu lama). Tidak pernah melempar:
 * kegagalan hanya dicatat; scheduler & sinkron berikutnya tetap merapikan keadaannya.
 */
export async function syncPcLockForUnit(rentalUnitId: string): Promise<void> {
  try {
    const [unit] = await db.select({ deviceId: rentalUnits.deviceId }).from(rentalUnits).where(eq(rentalUnits.id, rentalUnitId)).limit(1);
    if (!unit?.deviceId) return;
    const [device] = await db.select().from(devices).where(eq(devices.id, unit.deviceId)).limit(1);
    if (!device || device.protocol !== ("pc_agent_relay" as string)) return;
    const result = await applyPcSessionState(device as unknown as DeviceRecord);
    if (!result.ok) console.warn(`[pc-agent] Status PC "${device.name}" belum ikut berubah: ${result.error ?? result.code}`);
  } catch (err) {
    console.warn(`[pc-agent] Gagal menyamakan PC untuk unit ${rentalUnitId}:`, err);
  }
}
