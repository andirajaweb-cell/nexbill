import { isPrivateLanIPv4 } from "@/lib/relay/capabilities";

/**
 * Smart plug CozyLife lewat jaringan lokal — MURNI (tanpa db/jaringan), diuji di cozylife.test.ts.
 *
 * CozyLife tidak punya API cloud yang bisa dipakai NEXBILL, tapi plug-nya menerima perintah lokal di
 * TCP port 5555 (protokol yang dipakai integrasi Home Assistant resmi tim CozyLife,
 * github.com/cozylife/hass_cozylife_local_pull). Server NEXBILL di cloud tidak bisa menjangkau LAN
 * outlet, jadi perintahnya lewat NexbillAgent (1.7+): server → Relay Hub → agent → plug.
 *
 * Bentuk pesan: satu objek JSON per baris, diakhiri "\r\n".
 *   info  : {"pv":0,"cmd":0,"sn":"<ms>","msg":{}}                         → msg {did,pid,mac,ip,...}
 *   query : {"pv":0,"cmd":2,"sn":"<ms>","msg":{"attr":[0]}}               → msg {data:{"1":0|255,...}}
 *   set   : {"pv":0,"cmd":3,"sn":"<ms>","msg":{"attr":[1],"data":{"1":255}}} → balasan sn sama, res 0
 * DPID 1 = daya (0 mati, selain 0 menyala; aplikasi resmi mengirim 255 untuk menyalakan).
 *
 * NexbillAgent (index.js, JavaScript polos) memakai salinan fungsi yang sama; uji mandirinya
 * (tools/selftest.js) memakai contoh pesan yang sama dengan tes di sini.
 *
 * Konfigurasi perangkat (devices.config), protokol "cozylife_relay":
 *   { "relayAgentId": "<id relay_agents>", "ip": "192.168.1.60" }
 */

export const COZYLIFE_PORT = 5555;
export const COZYLIFE_CMD_INFO = 0;
export const COZYLIFE_CMD_QUERY = 2;
export const COZYLIFE_CMD_SET = 3;
export const COZYLIFE_ON_VALUE = 255;

export interface CozylifeConfig {
  relayAgentId?: string;
  ip?: string;
}

function parseJson(config: string | null | undefined): Record<string, unknown> {
  if (!config) return {};
  try {
    const v: unknown = JSON.parse(config);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function parseCozylifeConfig(config: string | null | undefined): CozylifeConfig {
  const v = parseJson(config);
  return {
    relayAgentId: typeof v.relayAgentId === "string" && v.relayAgentId.trim() ? v.relayAgentId.trim() : undefined,
    ip: typeof v.ip === "string" && v.ip.trim() ? v.ip.trim() : undefined,
  };
}

/** Pesan galat untuk merchant bila konfigurasi tidak bisa dipakai, atau null bila aman disimpan. */
export function invalidCozylifeConfig(config: string | null | undefined): string | null {
  const cfg = parseCozylifeConfig(config);
  if (!cfg.relayAgentId) return "Pilih NexbillAgent di outlet ini — smart plug CozyLife dikontrol lewat agent di jaringan lokal.";
  if (!cfg.ip) return "Isi alamat IP smart plug CozyLife (contoh 192.168.1.60).";
  if (!isPrivateLanIPv4(cfg.ip)) return "IP smart plug harus alamat jaringan lokal (192.168.x.x, 10.x.x.x, atau 172.16–31.x.x).";
  return null;
}

/** Satu bingkai pesan (JSON + CRLF). `sn` = nomor urut (biasanya waktu dalam milidetik). */
export function cozylifeFrame(cmd: number, sn: number, on?: boolean): string {
  let msg: Record<string, unknown>;
  if (cmd === COZYLIFE_CMD_SET) msg = { attr: [1], data: { "1": on ? COZYLIFE_ON_VALUE : 0 } };
  else if (cmd === COZYLIFE_CMD_QUERY) msg = { attr: [0] };
  else if (cmd === COZYLIFE_CMD_INFO) msg = {};
  else throw new Error(`Perintah CozyLife ${cmd} tidak dikenal.`);
  return `${JSON.stringify({ pv: 0, cmd, sn: String(sn), msg })}\r\n`;
}

export interface CozylifeReply {
  cmd: number;
  sn: string;
  res: number | null;
  data: Record<string, unknown> | null;
  info: { did?: string; pid?: string; mac?: string } | null;
}

/** Memecah buffer menjadi pesan lengkap (yang diakhiri CRLF) dan sisa yang belum lengkap. */
export function splitCozylifeFrames(buffer: string): { frames: CozylifeReply[]; rest: string } {
  const parts = buffer.split("\r\n");
  const rest = parts.pop() ?? "";
  const frames: CozylifeReply[] = [];
  for (const part of parts) {
    const reply = parseCozylifeReply(part);
    if (reply) frames.push(reply);
  }
  return { frames, rest };
}

export function parseCozylifeReply(line: string): CozylifeReply | null {
  let v: unknown;
  try {
    v = JSON.parse(line.trim());
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.cmd !== "number") return null;
  const msg = o.msg && typeof o.msg === "object" && !Array.isArray(o.msg) ? (o.msg as Record<string, unknown>) : {};
  const data = msg.data && typeof msg.data === "object" && !Array.isArray(msg.data) ? (msg.data as Record<string, unknown>) : null;
  const info =
    o.cmd === COZYLIFE_CMD_INFO
      ? {
          did: typeof msg.did === "string" ? msg.did : undefined,
          pid: typeof msg.pid === "string" ? msg.pid : undefined,
          mac: typeof msg.mac === "string" ? msg.mac : undefined,
        }
      : null;
  return { cmd: o.cmd, sn: o.sn === undefined || o.sn === null ? "" : String(o.sn), res: typeof o.res === "number" ? o.res : null, data, info };
}

/** Status daya dari data balasan (DPID 1). "unknown" bila tidak ada. */
export function cozylifePower(data: Record<string, unknown> | null | undefined): "on" | "off" | "unknown" {
  const v = data?.["1"];
  if (typeof v !== "number") return "unknown";
  return v !== 0 ? "on" : "off";
}
