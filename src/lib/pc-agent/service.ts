import { db } from "@/db/client";
import { devices, relayAgents, rentalUnits } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { parseStoredCapabilities } from "@/lib/relay/capabilities";
import { logAudit } from "@/lib/audit/log";
import type { DeviceRecord } from "@/lib/devices/types";
import { applyPcSessionState, dispatchPcToHub, parsePcDeviceConfig, sendPcCommand } from "@/lib/devices/adapters/pc-agent-relay";
import { PC_AGENT_PORT, PC_DEVICE_PROTOCOL, sanitizePcAgentInfo, sanitizePcMessage, validatePairCode, validatePcId, validatePcKey, validatePcPort, type PcAgentInfo } from "./protocol";
import { isPrivateLanIPv4 } from "@/lib/relay/capabilities";
import { maintenancePin, utcDay } from "./crypto";

/**
 * Layanan PC Gaming × NEXBILL PC Agent: cari PC di LAN outlet dan pasangkan ke seat. Dipanggil
 * /api/rental-pc/scan dan /api/rental-pc/pair. Semua perintah lewat Relay Hub → NexbillAgent 1.9+.
 */

export interface PcCapableAgent {
  id: string;
  name: string;
  token: string;
  online: boolean;
  capable: boolean;
  agentVersion: string | null;
}

/** Agent outlet beserta apakah sudah bisa mengontrol PC (kemampuan "pc_lock", NexbillAgent 1.9+). */
export async function listOutletAgentsForPc(outletId: string): Promise<PcCapableAgent[]> {
  const rows = await db
    .select({ id: relayAgents.id, name: relayAgents.name, token: relayAgents.token, status: relayAgents.status, agentVersion: relayAgents.agentVersion, capabilities: relayAgents.capabilities })
    .from(relayAgents)
    .where(eq(relayAgents.outletId, outletId));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    token: r.token,
    online: r.status === "online",
    capable: parseStoredCapabilities(r.capabilities).includes("pc_lock"),
    agentVersion: r.agentVersion,
  }));
}

export interface FoundPc extends PcAgentInfo {
  ip: string;
  relayAgentId: string;
  /** Seat yang sudah memakai PC ini di outlet ini, bila ada. */
  boundUnitId: string | null;
}

export interface PcScanResult {
  found: FoundPc[];
  /** Agent yang online tapi versinya belum mendukung PC — untuk pesan "perbarui NexbillAgent". */
  outdatedAgents: { id: string; name: string; agentVersion: string | null }[];
  /** Tidak ada agent online sama sekali. */
  noAgentOnline: boolean;
  errors: string[];
}

/** Seat PC (deviceId → unit) dan pcId tiap perangkat PC di outlet. */
async function pcBindings(outletId: string): Promise<{ unitByPcId: Map<string, string>; deviceByPcId: Map<string, typeof devices.$inferSelect> }> {
  const pcDevices = await db.select().from(devices).where(and(eq(devices.outletId, outletId), eq(devices.protocol, PC_DEVICE_PROTOCOL as never)));
  const units = await db.select({ id: rentalUnits.id, deviceId: rentalUnits.deviceId }).from(rentalUnits).where(eq(rentalUnits.outletId, outletId));
  const unitByDevice = new Map(units.filter((u) => u.deviceId).map((u) => [u.deviceId as string, u.id]));
  const unitByPcId = new Map<string, string>();
  const deviceByPcId = new Map<string, typeof devices.$inferSelect>();
  for (const d of pcDevices) {
    const pcId = validatePcId(parsePcDeviceConfig(d.config).pcId);
    if (!pcId) continue;
    deviceByPcId.set(pcId, d);
    const unitId = unitByDevice.get(d.id);
    if (unitId) unitByPcId.set(pcId, unitId);
  }
  return { unitByPcId, deviceByPcId };
}

/** Minta setiap agent online yang mampu menyiarkan pencarian PC di LAN-nya, lalu gabungkan hasilnya. */
export async function scanOutletPcs(outletId: string): Promise<PcScanResult> {
  const agents = await listOutletAgentsForPc(outletId);
  const online = agents.filter((a) => a.online);
  const result: PcScanResult = {
    found: [],
    outdatedAgents: online.filter((a) => !a.capable).map((a) => ({ id: a.id, name: a.name, agentVersion: a.agentVersion })),
    noAgentOnline: online.length === 0,
    errors: [],
  };
  const { unitByPcId } = await pcBindings(outletId);
  const seen = new Set<string>();
  for (const agent of online.filter((a) => a.capable)) {
    const res = await dispatchPcToHub({ relayAgentToken: agent.token, action: "pcScan", ip: "", port: PC_AGENT_PORT });
    if (!res.ok) {
      result.errors.push(`${agent.name}: ${res.error ?? res.code ?? "gagal"}`);
      continue;
    }
    for (const raw of res.pc?.found ?? []) {
      const info = sanitizePcAgentInfo(raw);
      const ip = (raw as { ip?: unknown }).ip;
      if (!info || !isPrivateLanIPv4(ip) || seen.has(info.pcId)) continue;
      seen.add(info.pcId);
      result.found.push({ ...info, ip: String(ip).trim(), relayAgentId: agent.id, boundUnitId: unitByPcId.get(info.pcId) ?? null });
    }
  }
  result.found.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return result;
}

export interface PairPcInput {
  outletId: string;
  staffUserId?: string;
  rentalUnitId: string;
  relayAgentId: string;
  ip: string;
  port?: number;
  code: string;
}

/**
 * Pasangkan PC (yang menampilkan kode 6 angka di layar kuncinya) ke satu seat PC. Satu PC = satu seat:
 * bila PC ini sebelumnya terpasang di seat lain, seat lama dilepas. Setelah tersimpan, PC langsung
 * disamakan dengan sesi seat-nya (terkunci bila kosong). Melempar Error berpesan jelas untuk kasir.
 */
export async function pairPcToUnit(input: PairPcInput): Promise<{ deviceId: string; pcId: string; name: string; version: string; warning: string | null }> {
  const code = validatePairCode(input.code);
  if (!code) throw new Error("Kode harus 6 angka — lihat layar kunci PC.");
  if (!isPrivateLanIPv4(input.ip)) throw new Error("IP PC harus alamat jaringan lokal.");
  const port = validatePcPort(input.port);
  if (port === null) throw new Error("Port PC Agent tidak valid.");

  const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, input.rentalUnitId)).limit(1);
  if (!unit || unit.outletId !== input.outletId) throw new Error("Seat PC tidak ditemukan.");
  if (unit.unitKind !== "pc") throw new Error("Unit ini bukan seat PC Gaming.");

  const agent = (await listOutletAgentsForPc(input.outletId)).find((a) => a.id === input.relayAgentId);
  if (!agent) throw new Error("NexbillAgent tidak ditemukan di outlet ini.");
  if (!agent.capable) throw new Error(`NexbillAgent "${agent.name}" (versi ${agent.agentVersion ?? "lama"}) belum bisa mengontrol PC Gaming. Perbarui ke versi 1.9 atau lebih baru.`);

  const res = await dispatchPcToHub({ relayAgentToken: agent.token, action: "pcPair", ip: input.ip.trim(), port, pc: { code } });
  if (!res.ok) throw new Error(res.error || "Pairing PC gagal.");
  const pair = res.pc?.pair;
  const pcId = validatePcId(pair?.pcId);
  const key = validatePcKey(pair?.key);
  if (!pair || !pcId || !key) throw new Error("NexbillAgent membalas pairing dengan data yang tidak lengkap. Coba lagi.");
  const pcName = typeof pair.name === "string" && pair.name.trim() ? pair.name.trim().slice(0, 60) : unit.name;

  const config = JSON.stringify({ relayAgentId: agent.id, pcId, ip: input.ip.trim(), port, key, name: pcName });
  const { deviceByPcId } = await pcBindings(input.outletId);
  let deviceId: string;
  const existingForPc = deviceByPcId.get(pcId);
  const [currentUnitDevice] = unit.deviceId ? await db.select().from(devices).where(eq(devices.id, unit.deviceId)).limit(1) : [];
  if (existingForPc) {
    deviceId = existingForPc.id;
    await db.update(devices).set({ config, name: `PC ${unit.name}` }).where(eq(devices.id, deviceId));
  } else if (currentUnitDevice && currentUnitDevice.protocol === (PC_DEVICE_PROTOCOL as never)) {
    deviceId = currentUnitDevice.id;
    await db.update(devices).set({ config, name: `PC ${unit.name}` }).where(eq(devices.id, deviceId));
  } else {
    const [row] = await db
      .insert(devices)
      .values({ outletId: input.outletId, name: `PC ${unit.name}`, protocol: PC_DEVICE_PROTOCOL as never, config, lastKnownState: "unknown" })
      .returning({ id: devices.id });
    deviceId = row.id;
  }
  // Satu PC = satu seat: lepas dari seat lain yang masih menunjuk perangkat ini.
  await db.update(rentalUnits).set({ deviceId: null }).where(and(eq(rentalUnits.outletId, input.outletId), eq(rentalUnits.deviceId, deviceId)));
  await db.update(rentalUnits).set({ deviceId }).where(eq(rentalUnits.id, unit.id));

  await logAudit({
    outletId: input.outletId,
    staffUserId: input.staffUserId,
    action: "pc_agent.pair",
    entityType: "rental_unit",
    entityId: unit.id,
    after: { pcId, pcName, ip: input.ip.trim(), relayAgentId: agent.id, version: pair.version },
  });

  // Langsung samakan dengan sesi seat (kosong → terkunci). Gagal di sini tidak membatalkan pairing.
  const [device] = await db.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
  const sync = await applyPcSessionState(device as unknown as DeviceRecord);
  return { deviceId, pcId, name: pcName, version: typeof pair.version === "string" ? pair.version : "", warning: sync.ok ? null : sync.error ?? null };
}

// ---------------------------------------------------------------------------------------------
// Papan PC Gaming: status pairing per seat + perintah kasir (kunci, pesan, restart, matikan).
// ---------------------------------------------------------------------------------------------

export interface PcSeatDevice {
  unitId: string;
  deviceId: string;
  pcName: string;
  ip: string;
  relayAgentId: string | null;
  agentName: string | null;
  agentOnline: boolean;
  agentCapable: boolean;
}

/** Seat PC yang sudah dipasangkan ke PC Agent, untuk lencana & tombol di papan. Tanpa kunci perangkat. */
export async function listPcSeatDevices(outletId: string): Promise<PcSeatDevice[]> {
  const units = await db
    .select({ id: rentalUnits.id, deviceId: rentalUnits.deviceId, unitKind: rentalUnits.unitKind })
    .from(rentalUnits)
    .where(eq(rentalUnits.outletId, outletId));
  const pcDevices = await db.select().from(devices).where(and(eq(devices.outletId, outletId), eq(devices.protocol, PC_DEVICE_PROTOCOL as never)));
  const deviceById = new Map(pcDevices.map((d) => [d.id, d]));
  const agents = new Map((await listOutletAgentsForPc(outletId)).map((a) => [a.id, a]));
  const out: PcSeatDevice[] = [];
  for (const u of units) {
    if (u.unitKind !== "pc" || !u.deviceId) continue;
    const d = deviceById.get(u.deviceId);
    if (!d) continue;
    const cfg = parsePcDeviceConfig(d.config);
    const agent = cfg.relayAgentId ? agents.get(cfg.relayAgentId) : undefined;
    out.push({
      unitId: u.id,
      deviceId: d.id,
      pcName: typeof cfg.name === "string" && cfg.name ? cfg.name : d.name,
      ip: typeof cfg.ip === "string" ? cfg.ip : "",
      relayAgentId: agent?.id ?? null,
      agentName: agent?.name ?? null,
      agentOnline: !!agent?.online,
      agentCapable: !!agent?.capable,
    });
  }
  return out;
}

export const PC_SEAT_ACTIONS = ["state", "sync", "lock", "message", "restart", "shutdown"] as const;
export type PcSeatAction = (typeof PC_SEAT_ACTIONS)[number];

export function isPcSeatAction(v: unknown): v is PcSeatAction {
  return typeof v === "string" && (PC_SEAT_ACTIONS as readonly string[]).includes(v);
}

/**
 * Perintah kasir untuk PC di satu seat. "sync" = samakan PC dengan sesi seat (buka ulang setelah dikunci
 * manual / PC baru menyala). "lock" = kunci sekarang (sesi TIDAK berhenti — tagihan tetap jalan sampai
 * kasir menjeda/menghentikannya). restart/shutdown selalu rapi (PC Agent memperingatkan pelanggan).
 * Semua kecuali "state" tercatat di Audit Log.
 */
export async function runPcSeatCommand(input: { outletId: string; staffUserId?: string; rentalUnitId: string; action: PcSeatAction; text?: unknown }) {
  const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, input.rentalUnitId)).limit(1);
  if (!unit || unit.outletId !== input.outletId || unit.unitKind !== "pc") throw new Error("Seat PC tidak ditemukan.");
  if (!unit.deviceId) throw new Error("Seat ini belum dipasangkan ke PC — tekan \"Cari PC\" lalu \"Pasangkan\".");
  const [device] = await db.select().from(devices).where(eq(devices.id, unit.deviceId)).limit(1);
  if (!device || (device.protocol as string) !== PC_DEVICE_PROTOCOL) throw new Error("Seat ini belum dipasangkan ke PC — tekan \"Cari PC\" lalu \"Pasangkan\".");
  const rec = device as unknown as DeviceRecord;

  let res;
  if (input.action === "state") res = await sendPcCommand(rec, "pcState");
  else if (input.action === "sync") res = await applyPcSessionState(rec);
  else if (input.action === "lock") res = await sendPcCommand(rec, "pcLock", { reason: "staff" });
  else if (input.action === "message") {
    const text = sanitizePcMessage(input.text);
    if (!text) throw new Error("Pesan kosong.");
    res = await sendPcCommand(rec, "pcMessage", { text });
  } else res = await sendPcCommand(rec, "pcPower", { power: input.action });

  if (input.action !== "state") {
    await logAudit({
      outletId: input.outletId,
      staffUserId: input.staffUserId,
      action: `pc_agent.${input.action}`,
      entityType: "rental_unit",
      entityId: unit.id,
      after: { ok: res.ok, ...(input.action === "message" ? { text: sanitizePcMessage(input.text) } : {}), ...(res.ok ? {} : { error: res.error }) },
    });
  }
  if (!res.ok) throw new Error(res.error || "PC tidak menjalankan perintah.");
  return { status: res.pc?.status ?? null };
}

/** PIN perawatan hari ini (UTC) untuk PC di satu seat — ditampilkan ke staf pengelola perangkat saja. */
export async function maintenancePinForSeat(outletId: string, rentalUnitId: string): Promise<{ pin: string; pcName: string }> {
  const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, rentalUnitId)).limit(1);
  if (!unit || unit.outletId !== outletId || unit.unitKind !== "pc" || !unit.deviceId) throw new Error("Seat ini belum dipasangkan ke PC.");
  const [device] = await db.select().from(devices).where(eq(devices.id, unit.deviceId)).limit(1);
  const cfg = parsePcDeviceConfig(device?.config);
  const key = validatePcKey(cfg.key);
  if (!device || (device.protocol as string) !== PC_DEVICE_PROTOCOL || !key) throw new Error("Seat ini belum dipasangkan ke PC.");
  return { pin: maintenancePin(key, utcDay(Date.now())), pcName: typeof cfg.name === "string" && cfg.name ? cfg.name : device.name };
}
