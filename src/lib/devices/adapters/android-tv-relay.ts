import { DeviceAdapter, DeviceRecord, DevicePowerState } from "../types";
import { db } from "@/db/client";
import { relayAgents } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  RELAY_HTTP_PORT,
  RELAY_HUB_DISPATCH_URL,
  RELAY_HUB_DISPATCH_SECRET,
  RelayAction,
  RelayDispatchRequest,
  RelayDispatchResponse,
} from "@/lib/relay/config";
import { normalizeMac, validateTvPlatform, type TvPlatform } from "@/lib/relay/capabilities";
import { COZYLIFE_PORT } from "@/lib/devices/cozylife";

/**
 * Android TV control via the Relay Agent — for when the Next.js app is NOT
 * on the same local network as the TV (e.g. cloud-hosted). Talks to the
 * relay hub (scripts/relay-hub.ts, a separate always-on process), which
 * forwards the command over an already-open WebSocket to the outlet's Relay
 * Agent (nexbill-agent-dist/index.js → NexbillAgent.exe), which runs the actual
 * `adb` command locally and reports back.
 *
 * Device config JSON (set via the Devices page):
 *   { "relayAgentId": "<id of a row in relay_agents>", "ip": "192.168.1.50", "port": 5555, "adbPath": "adb" }
 *
 * Contrast with adapters/android-tv.ts, which shells out to `adb` directly
 * on this server — the simpler option when self-hosted at the outlet.
 *
 * Where the hub is depends on where THIS app runs (see src/lib/relay/config.ts
 * for the full explanation):
 *  - Same server as the hub (default): dispatches to plain http://127.0.0.1.
 *  - Separate server (e.g. this app on Vercel, hub on its own VPS): set
 *    RELAY_HUB_DISPATCH_URL (the hub's public https URL, behind a reverse
 *    proxy) and RELAY_HUB_DISPATCH_SECRET (must match the hub's env) on this
 *    app's environment — dispatch() then uses those instead.
 *
 * AGENT v1.2 (2026-09-23): sendRelayCommand() di bawah bisa mengirim perintah baru
 * (openScreensaver, switchHdmi, getTvInfo) dan MENGEMBALIKAN balasan hub apa adanya — termasuk
 * `code` seperti UNSUPPORTED_ACTION — alih-alih melempar galat. Pemanggil otomatisasi
 * (lib/tv/automation.ts) butuh itu untuk memutuskan jatuh kembali ke perilaku lama. Tiga fungsi
 * adapter (turnOn/turnOff/getState) tetap melempar galat seperti sebelumnya, jadi perilaku
 * nyala/mati TV yang sudah ada tidak berubah.
 */

interface RelayDeviceConfig {
  relayAgentId?: string;
  ip?: string;
  port?: number;
  adbPath?: string;
  /**
   * v1.6: jenis TV. Kosong/"android" = ADB seperti biasa. "samsung"/"lg" = agent memakai API jaringan
   * lokal TV (Tizen/webOS): TV masuk standby, bukan diputus listriknya. Butuh NexbillAgent 1.6+.
   */
  platform?: string;
  /** v1.6: MAC TV untuk Wake-on-LAN (opsional; agent juga membacanya sendiri dari TV yang menyala). */
  mac?: string;
}

/** Jenis TV perangkat relay; nilai yang tidak dikenal diperlakukan sebagai Android (perilaku lama). */
export function relayTvPlatform(device: Pick<DeviceRecord, "config">): TvPlatform {
  return validateTvPlatform(parseRelayDeviceConfig(device).platform) ?? "android";
}

export function parseRelayDeviceConfig(device: Pick<DeviceRecord, "config">): RelayDeviceConfig {
  if (!device.config) return {};
  try {
    return JSON.parse(device.config);
  } catch {
    return {};
  }
}

export interface RelayCommandParams {
  hdmiPort?: number;
  browserPackage?: string;
}

/**
 * Mengirim satu perintah ke agent lewat hub, dan mengembalikan balasannya.
 *
 * MELEMPAR galat hanya untuk kesalahan konfigurasi perangkat (belum dipasangkan ke agent, IP
 * kosong, agent terhapus/milik outlet lain) — itu masalah pengaturan yang harus dibereskan
 * manusia. Kegagalan di jalan (hub tak terjangkau, agent offline, perintah tidak didukung, TV
 * tidak merespon) DIKEMBALIKAN sebagai { ok: false, code, error }, supaya pemanggil bisa memilih
 * jalan cadangan.
 */
export async function sendRelayCommand(device: DeviceRecord, action: RelayAction, params: RelayCommandParams = {}): Promise<RelayDispatchResponse> {
  const cfg = parseRelayDeviceConfig(device);
  // v1.7: smart plug CozyLife memakai jalur yang sama (hub → agent), dengan plugType "cozylife".
  const isCozylife = device.protocol === "cozylife_relay";
  if (!cfg.relayAgentId) throw new Error(`Device "${device.name}" belum dipasangkan ke Relay Agent.`);
  if (!cfg.ip) throw new Error(`Device "${device.name}" belum diisi alamat IP ${isCozylife ? "smart plug" : "TV"}.`);

  // Kolom dipilih EKSPLISIT. Ini jalur yang menyalakan dan mematikan TV setiap kali sesi dimulai
  // atau selesai. db.select() polos akan ikut menyebut kolom baru dari migrasi 0010
  // (agent_version, capabilities, update_channel), dan gagal total kalau Vercel men-deploy kode
  // ini sebelum migrasi itu dijalankan — semua TV di semua outlet berhenti bisa dikontrol. Empat
  // kolom lama ini sudah cukup untuk mengirim perintah.
  const [agent] = await db
    .select({ id: relayAgents.id, outletId: relayAgents.outletId, name: relayAgents.name, token: relayAgents.token })
    .from(relayAgents)
    .where(eq(relayAgents.id, cfg.relayAgentId))
    .limit(1);
  if (!agent) throw new Error(`Relay Agent untuk device "${device.name}" tidak ditemukan (mungkin sudah dihapus).`);
  if (agent.outletId !== device.outletId) {
    throw new Error(`Relay Agent untuk device "${device.name}" terdaftar di outlet lain.`);
  }

  const platform = isCozylife ? "android" : validateTvPlatform(cfg.platform) ?? "android";
  const mac = normalizeMac(cfg.mac);
  const body: RelayDispatchRequest = isCozylife
    ? { relayAgentToken: agent.token, action, ip: cfg.ip, port: COZYLIFE_PORT, plugType: "cozylife" }
    : {
    relayAgentToken: agent.token,
    action,
    ip: cfg.ip,
    port: cfg.port || 5555,
    adbPath: cfg.adbPath,
    // Hanya parameter milik perintahnya yang ikut — hub juga menyaring ulang.
    ...(action === "switchHdmi" && params.hdmiPort !== undefined ? { hdmiPort: params.hdmiPort } : {}),
    ...(action === "openScreensaver" && params.browserPackage && platform === "android" ? { browserPackage: params.browserPackage } : {}),
    ...(platform !== "android" ? { tvPlatform: platform, ...(mac ? { mac } : {}) } : {}),
  };

  const dispatchUrl = RELAY_HUB_DISPATCH_URL || `http://127.0.0.1:${RELAY_HTTP_PORT}/dispatch`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (RELAY_HUB_DISPATCH_SECRET) headers["Authorization"] = `Bearer ${RELAY_HUB_DISPATCH_SECRET}`;

  let res: Response;
  try {
    // Bounded to 8s (the hub -> WebSocket -> relay agent -> live `adb` command -> reply round-trip
    // legitimately takes longer than a plain HTTP call) so an unreachable hub/agent fails fast
    // instead of hanging the whole start/stop/transfer session request.
    res = await fetch(dispatchUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      // TV Samsung/LG yang dibangunkan dari standby penuh (Wake-on-LAN) butuh beberapa detik untuk
      // menyala, jadi batasnya 14 dtk — tetap di bawah batas tunggu hub (RELAY_COMMAND_TIMEOUT_MS 15 dtk).
      signal: AbortSignal.timeout(platform === "android" ? 8000 : 14000),
    });
  } catch (err) {
    // Batas waktu habis ≠ hub mati: hub terjangkau, tapi agent/TV belum menjawab (mis. TV Samsung yang
    // lambat). Dulu keduanya dilaporkan "Tidak bisa menghubungi Relay Hub", yang menyesatkan.
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return {
        ok: false,
        code: "TIMEOUT",
        error: `NexbillAgent atau TV "${device.name}" tidak menjawab dalam ${platform === "android" ? 8 : 14} detik. Pastikan TV menyala/terhubung ke WiFi yang sama dengan PC agent, lalu coba tombol Matikan di Kontrol Perangkat.`,
      };
    }
    return {
      ok: false,
      code: "HUB_UNREACHABLE",
      error: RELAY_HUB_DISPATCH_URL
        ? `Tidak bisa menghubungi Relay Hub di ${dispatchUrl}. Pastikan proses "npm run relay:hub" berjalan di server tersebut dan bisa diakses publik.`
        : `Tidak bisa menghubungi Relay Hub di server ini (port ${RELAY_HTTP_PORT}). Pastikan proses "npm run relay:hub" sedang berjalan. Kalau app ini dan Relay Hub berada di server yang berbeda (mis. app di Vercel), set env RELAY_HUB_DISPATCH_URL.`,
    };
  }
  if (res.status === 401) {
    return {
      ok: false,
      code: "HUB_REJECTED",
      error: "Relay Hub menolak permintaan (401) — RELAY_HUB_DISPATCH_SECRET di app ini tidak cocok dengan yang di server Relay Hub.",
    };
  }

  try {
    return (await res.json()) as RelayDispatchResponse;
  } catch {
    return { ok: false, code: "HUB_UNREACHABLE", error: `Relay Hub membalas dengan format yang tidak dikenali (HTTP ${res.status}).` };
  }
}

/** Perilaku lama untuk turnOn/turnOff/getState: ok:false dijadikan galat. */
async function dispatch(device: DeviceRecord, action: "turnOn" | "turnOff" | "getState"): Promise<RelayDispatchResponse> {
  const result = await sendRelayCommand(device, action);
  if (!result.ok) throw new Error(result.error || `Relay Agent gagal menjalankan perintah "${action}".`);
  return result;
}

export const androidTvRelayAdapter: DeviceAdapter = {
  async turnOn(device: DeviceRecord) {
    await dispatch(device, "turnOn");
  },

  async turnOff(device: DeviceRecord) {
    await dispatch(device, "turnOff");
  },

  async getState(device: DeviceRecord): Promise<DevicePowerState> {
    try {
      const result = await dispatch(device, "getState");
      return result.state || "unknown";
    } catch {
      return "unknown";
    }
  },
};
