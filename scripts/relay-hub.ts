/**
 * Relay Hub — standalone long-running process, same pattern as
 * scripts/whatsapp-bot.mts and scripts/booking-scheduler.ts (Next.js runs
 * single-process via `next start` with no room for a WebSocket upgrade
 * handler, so anything that needs a persistent socket lives here instead).
 *
 * Two responsibilities:
 *  1. WebSocket server (RELAY_WS_PORT) — outlet Relay Agents connect here
 *     (outbound from their side, so no inbound port forwarding needed on the
 *     outlet's router) and authenticate with a per-agent token.
 *  2. Internal HTTP server (RELAY_HTTP_PORT, bound to 127.0.0.1 only) — the
 *     Next.js app's android-tv-relay device adapter POSTs commands here and
 *     gets the agent's response relayed back synchronously. Not exposed
 *     publicly and has no auth of its own — it trusts anything already
 *     running on the same server, same trust boundary as the Next.js
 *     process itself.
 *
 * Run with: npm run relay:hub
 * Deploy alongside the Next.js app (same server). RELAY_WS_PORT itself is
 * bound to RELAY_WS_BIND_HOST (127.0.0.1 by default — see
 * src/lib/relay/config.ts) and is never meant to be reachable directly from
 * the internet: put a Cloudflare Tunnel (or any reverse proxy) in front of
 * it and point outlets at that public hostname (RELAY_HUB_PUBLIC_URL)
 * instead. This also sidesteps the Vercel-can't-hold-a-socket problem for
 * the WS side specifically — only the HTTP /dispatch side needs the
 * separate-VPS topology described in relay/config.ts if the Next.js app
 * itself ever moves off this machine.
 */
import "dotenv/config";
import { createServer } from "http";
import { randomUUID } from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import { db } from "../src/db/client";
import { relayAgents, relayAgentLocalInfo, outlets } from "../src/db/schema";
import { eq } from "drizzle-orm";
import { describeError } from "../src/lib/api/error";
import {
  normalizeHandshake,
  isRelayAction,
  checkActionAllowed,
  checkPlatformAllowed,
  checkPlugAllowed,
  validatePlugType,
  normalizeMac,
  validateTvPlatform,
  validateHdmiPort,
  validateAndroidPackage,
  isPrivateLanIPv4,
  type RelayCapability,
  type TvPlatform,
} from "../src/lib/relay/capabilities";
import {
  RELAY_WS_PORT,
  RELAY_WS_BIND_HOST,
  RELAY_HTTP_PORT,
  RELAY_HTTP_BIND_HOST,
  RELAY_HUB_DISPATCH_SECRET,
  RELAY_COMMAND_TIMEOUT_MS,
  RELAY_HEARTBEAT_TIMEOUT_MS,
  RELAY_SWEEP_INTERVAL_MS,
  RelayAgentToHubMessage,
  RelayHubToAgentMessage,
  RelayDispatchRequest,
  RelayDispatchResponse,
} from "../src/lib/relay/config";
import { parseLocalInfo } from "../src/lib/relay/local-control";
import { isPcRelayAction, validatePcDispatch, type RelayPcParams } from "../src/lib/pc-agent/protocol";
import { isCctvRelayAction, validateCctvDispatch, type RelayCctvParams } from "../src/lib/cctv/protocol";
import { mergeLocalInfoJson, sanitizeTvReport } from "../src/lib/relay/tv-discovery";
import { buildLocalConfigForAgent } from "../src/lib/relay/local-config-service";
import { describeClose, formatDuration, heartbeatExpired } from "../src/lib/relay/connection-diagnostics";

interface ConnectedAgent {
  ws: WebSocket;
  token: string;
  outletId: string;
  relayAgentId: string;
  lastPingAt: number;
  /**
   * Dilaporkan agent saat auth (v1.2+), atau "1.1" + ["power"] untuk agent lama. Disimpan DI MEMORI
   * dan menjadi dasar keputusan izin /dispatch — bukan dibaca dari database — karena yang
   * menentukan apa yang bisa dijalankan adalah program yang SEDANG terhubung saat ini, bukan
   * yang terakhir tercatat. Outlet yang baru turun kembali ke v1.1 harus langsung dibatasi lagi.
   */
  agentVersion: string;
  capabilities: RelayCapability[];
  /** Kapan local_config terakhir dikirim — permintaan lebih rapat dari LOCAL_CONFIG_MIN_INTERVAL_MS diabaikan. */
  lastLocalConfigAt: number;
  /** Laporan TV terakhir yang belum ditulis (ditulis paling sering sekali per 2 detik, yang terbaru menang). */
  pendingTvReport: { raw: unknown; timer: ReturnType<typeof setTimeout> | null } | null;
  /** Nama agent (untuk log yang bisa dibaca). */
  name: string;
  /** Sudah diproses sebagai terputus (close + error + sweep tidak boleh memproses dua kali). */
  closed: boolean;
  /** v2: kapan koneksi ini lolos auth — untuk mencatat lama koneksi saat putus. */
  connectedAt: number;
  /** v2: perintah /dispatch yang sedang menunggu jawaban agent ini — dibatalkan seketika bila agent putus. */
  pendingIds: Set<string>;
}

/** Agent v1.4 meminta local_config tiap 30 detik; batas bawah ini melindungi database dari agent yang rusak. */
const LOCAL_CONFIG_MIN_INTERVAL_MS = 10_000;

interface PendingCommand {
  resolve: (res: RelayDispatchResponse) => void;
  timer: NodeJS.Timeout;
  /** Agent tujuan — supaya jawaban yang datang dari koneksi lain tidak tertukar. */
  agent: ConnectedAgent;
}

const connectedByToken = new Map<string, ConnectedAgent>();
const pendingByCommandId = new Map<string, PendingCommand>();

function send(ws: WebSocket, msg: RelayHubToAgentMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

// Retries a few times with backoff before giving up — covers the transient case seen in
// production where the VPS's DNS resolver briefly fails to resolve the Supabase pooler
// hostname (EAI_AGAIN, "try again"), which would otherwise silently drop a single
// online/offline transition instead of just being a passing blip. Not persisted or queued
// across restarts — if the hub process itself dies mid-retry, the next connect/disconnect
// naturally re-syncs status anyway, so this only needs to smooth over sub-second-to-few-second
// DNS/network hiccups, not survive a real outage.
async function markStatus(relayAgentId: string, status: "online" | "offline") {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await db
        .update(relayAgents)
        .set({ status, lastSeenAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
        .where(eq(relayAgents.id, relayAgentId));
      return;
    } catch (err) {
      if (attempt < maxAttempts) {
        const delayMs = attempt * 1000;
        console.warn(`[relay-hub] Gagal update status agent di DB (percobaan ${attempt}/${maxAttempts}), coba lagi dalam ${delayMs}ms: ${describeError(err)}`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      } else {
        console.error(`[relay-hub] Gagal update status agent di DB setelah ${maxAttempts} percobaan: ${describeError(err)}`);
      }
    }
  }
}

/**
 * Satu koneksi agent selesai. Idempoten (close, error, dan sweep bisa memanggil berkali-kali).
 * PENTING: bila agent yang sama sudah tersambung lagi lewat koneksi BARU (agent menyambung ulang
 * sebelum koneksi lamanya benar-benar tertutup — sering terjadi lewat Cloudflare Tunnel), status di
 * database TIDAK diubah jadi offline. Dulu baris ini selalu menulis "offline" sehingga agent yang
 * sebenarnya terhubung tampil offline di dashboard dan perintah TV ditolak.
 */
async function handleDisconnect(agent: ConnectedAgent, reason = "terputus") {
  if (agent.closed) return;
  agent.closed = true;
  if (connectedByToken.get(agent.token) === agent) connectedByToken.delete(agent.token);
  failPendingCommands(agent, reason);
  const stillConnected = [...connectedByToken.values()].some((a) => a.relayAgentId === agent.relayAgentId && !a.closed);
  if (stillConnected) {
    console.log(`[relay-hub] Agent "${agent.name}" (outlet ${agent.outletId}): koneksi lama ditutup, koneksi baru tetap aktif (${reason}).`);
    return;
  }
  await markStatus(agent.relayAgentId, "offline");
  console.log(`[relay-hub] Agent "${agent.name}" (outlet ${agent.outletId}) ${reason}.`);
}

/**
 * v2: perintah yang sedang menunggu jawaban agent ini langsung dibalas AGENT_DISCONNECTED. Dulu
 * pemanggil (kasir, scheduler auto-stop) menunggu penuh 15 detik lalu mendapat TIMEOUT — lambat,
 * dan menyesatkan: perintahnya belum tentu sampai ke agent.
 */
function failPendingCommands(agent: ConnectedAgent, reason: string) {
  for (const id of agent.pendingIds) {
    const pending = pendingByCommandId.get(id);
    if (!pending) continue;
    clearTimeout(pending.timer);
    pendingByCommandId.delete(id);
    pending.resolve({ ok: false, code: "AGENT_DISCONNECTED", error: `Relay agent terputus sebelum perintah selesai (${reason}). Agent akan menyambung ulang sendiri.` });
  }
  agent.pendingIds.clear();
}

/** Cari agent berdasarkan token — dicoba ulang singkat bila DNS/database tersendat (EAI_AGAIN). */
async function findAgentByToken(token: string) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const [row] = await db
        .select({ id: relayAgents.id, outletId: relayAgents.outletId, name: relayAgents.name })
        .from(relayAgents)
        .where(eq(relayAgents.token, token))
        .limit(1);
      return { row: row ?? null, failed: false };
    } catch (err) {
      console.warn(`[relay-hub] Gagal membaca token agent (percobaan ${attempt}/3): ${describeError(err)}`);
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  return { row: null, failed: true };
}

/**
 * Menyimpan versi + kemampuan agent ke database, untuk ditampilkan di dashboard dan dibaca app.
 *
 * TERPISAH dari markStatus dengan sengaja, dan kegagalannya hanya dicatat di log. Kolom-kolom ini
 * datang dari migrasi 0010; kalau hub baru ini di-restart sebelum migrasi dijalankan, UPDATE ini
 * gagal. Seandainya ia digabung dengan UPDATE status, agent akan tercatat "offline" selamanya di
 * dashboard padahal tersambung dan bisa dipakai. Status online jauh lebih penting daripada nomor
 * versi, jadi yang satu tidak boleh menjatuhkan yang lain.
 */
async function recordHandshake(relayAgentId: string, agentVersion: string, capabilities: RelayCapability[]) {
  try {
    await db
      .update(relayAgents)
      .set({ agentVersion, capabilities: JSON.stringify(capabilities), updatedAt: new Date().toISOString() })
      .where(eq(relayAgents.id, relayAgentId));
  } catch (err) {
    console.warn(
      `[relay-hub] Versi agent tidak tersimpan (${describeError(err)}). Kalau pesannya "column ... does not exist", jalankan supabase/migrations/0010_relay_agent_v1_2.sql. Kontrol TV TIDAK terpengaruh.`
    );
  }
}

/**
 * Kolom tambahan untuk auth_ok: bahasa outlet dan jalur update.
 *
 * Dua query terpisah, masing-masing dengan try/catch sendiri, dan hasilnya selalu objek (paling
 * buruk kosong): auth_ok HARUS tetap terkirim apa pun yang terjadi di sini. Agent yang tidak
 * menerima auth_ok tidak akan pernah mulai menerima perintah — satu query tambahan yang gagal
 * tidak boleh mematikan kontrol TV seluruh outlet. update_channel juga baru ada setelah migrasi
 * 0010, jadi query-nya memang diperkirakan bisa gagal di masa peralihan.
 */
async function authOkExtras(relayAgentId: string, outletId: string): Promise<{ lang?: string; updateChannel?: "stable" | "beta" }> {
  const extras: { lang?: string; updateChannel?: "stable" | "beta" } = {};
  try {
    const [outlet] = await db.select({ lang: outlets.preferredLang }).from(outlets).where(eq(outlets.id, outletId)).limit(1);
    if (outlet?.lang) extras.lang = outlet.lang;
  } catch {
    /* bahasa hanya untuk teks di jendela agent — tanpa ini agent memakai bahasa bawaannya */
  }
  try {
    const [row] = await db.select({ channel: relayAgents.updateChannel }).from(relayAgents).where(eq(relayAgents.id, relayAgentId)).limit(1);
    if (row?.channel === "beta" || row?.channel === "stable") extras.updateChannel = row.channel;
  } catch {
    /* kolom belum ada (migrasi 0010 belum jalan) — agent memakai jalur "stable" sebagai bawaan */
  }
  return extras;
}

/**
 * Alamat LAN halaman Kontrol Lokal yang dilaporkan agent v1.4+ (lib/relay/local-control.ts). Tabel
 * dari migrasi 0033 — kegagalan hanya dicatat, kontrol TV lewat hub tidak terpengaruh.
 */
async function recordLocalInfo(relayAgentId: string, raw: unknown) {
  const info = parseLocalInfo(raw ? JSON.stringify(raw) : null);
  if (!info) return;
  try {
    // Digabung dengan yang tersimpan: kolom yang sama juga menyimpan laporan TV agent v1.5 (tvs/tvsAt).
    const [existing] = await db
      .select({ localInfo: relayAgentLocalInfo.localInfo })
      .from(relayAgentLocalInfo)
      .where(eq(relayAgentLocalInfo.relayAgentId, relayAgentId))
      .limit(1);
    const row = { relayAgentId, localInfo: mergeLocalInfoJson(existing?.localInfo, { ...info }), updatedAt: new Date().toISOString() };
    await db
      .insert(relayAgentLocalInfo)
      .values(row)
      .onConflictDoUpdate({ target: relayAgentLocalInfo.relayAgentId, set: { localInfo: row.localInfo, updatedAt: row.updatedAt } });
  } catch (err) {
    console.warn(`[relay-hub] Alamat LAN agent tidak tersimpan (${describeError(err)}). Jalankan supabase/migrations/0033_relay_agent_local_control.sql.`);
  }
}

/**
 * Laporan TV dari layar Hubungkan TV agent v1.5 (lib/relay/tv-discovery.ts). Disimpan di
 * relay_agent_local_info.local_info (kunci tvs/tvsAt) supaya Kontrol Perangkat bisa menawarkan
 * "Tambahkan" tanpa merchant mengetik IP. Kegagalan hanya dicatat — kontrol TV tidak terpengaruh.
 */
async function recordTvReport(relayAgentId: string, raw: unknown) {
  const tvs = sanitizeTvReport(raw);
  try {
    const [existing] = await db
      .select({ localInfo: relayAgentLocalInfo.localInfo })
      .from(relayAgentLocalInfo)
      .where(eq(relayAgentLocalInfo.relayAgentId, relayAgentId))
      .limit(1);
    const row = { relayAgentId, localInfo: mergeLocalInfoJson(existing?.localInfo, { tvs, tvsAt: new Date().toISOString() }), updatedAt: new Date().toISOString() };
    await db
      .insert(relayAgentLocalInfo)
      .values(row)
      .onConflictDoUpdate({ target: relayAgentLocalInfo.relayAgentId, set: { localInfo: row.localInfo, updatedAt: row.updatedAt } });
  } catch (err) {
    console.warn(`[relay-hub] Laporan TV agent tidak tersimpan (${describeError(err)}). Jalankan supabase/migrations/0033_relay_agent_local_control.sql.`);
  }
}

/** Kirim daftar unit + sesi server untuk Kontrol Lokal saat internet putus (lib/relay/local-config-service.ts). */
async function sendLocalConfig(agent: ConnectedAgent) {
  if (!agent.capabilities.includes("local_control")) return;
  const now = Date.now();
  if (now - agent.lastLocalConfigAt < LOCAL_CONFIG_MIN_INTERVAL_MS) return;
  agent.lastLocalConfigAt = now;
  try {
    const { message } = await buildLocalConfigForAgent(agent.relayAgentId, agent.outletId);
    send(agent.ws, message);
  } catch (err) {
    console.warn(`[relay-hub] local_config gagal dibuat untuk agent ${agent.relayAgentId}: ${describeError(err)}`);
  }
}

// Jaring pengaman: satu error async yang lolos tidak boleh mematikan hub (semua outlet ikut terputus).
process.on("unhandledRejection", (err) => {
  console.error(`[relay-hub] Unhandled rejection (hub tetap jalan): ${describeError(err)}`);
});

// ---- WebSocket server: agents connect here ----
// Bound to RELAY_WS_BIND_HOST (127.0.0.1 by default) — a Cloudflare Tunnel
// or reverse proxy running on this same machine connects in over loopback;
// the port itself is never exposed to the LAN/internet directly.
const wss = new WebSocketServer({ port: RELAY_WS_PORT, host: RELAY_WS_BIND_HOST });
console.log(
  RELAY_WS_BIND_HOST === "127.0.0.1"
    ? `[relay-hub] WS server di 127.0.0.1:${RELAY_WS_PORT} (localhost saja) — pastikan ada Cloudflare Tunnel/reverse proxy publik di depannya kalau outlet perlu konek dari luar.`
    : `[relay-hub] PERINGATAN: RELAY_WS_BIND_HOST="${RELAY_WS_BIND_HOST}" (bukan localhost) — port ${RELAY_WS_PORT} akan langsung terbuka ke jaringan itu. Disarankan tetap 127.0.0.1 dan pakai tunnel/reverse proxy publik.`
);

wss.on("connection", (ws) => {
  let agent: ConnectedAgent | null = null;

  ws.on("message", (raw) => {
    // Error di sini dulu tidak tertangkap (unhandled rejection) → proses hub mati & pm2 restart,
    // memutus SEMUA agent di semua outlet. Sekarang hanya dicatat.
    handleMessage(raw).catch((err) => console.error(`[relay-hub] Gagal memproses pesan agent: ${describeError(err)}`));
  });

  const handleMessage = async (raw: WebSocket.RawData) => {
    let msg: RelayAgentToHubMessage;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === "auth") {
      // Kolom dipilih EKSPLISIT, bukan db.select() polos. select() polos menyebut semua kolom
      // skema — termasuk agent_version/capabilities/update_channel dari migrasi 0010 — dan akan
      // GAGAL kalau hub ini di-restart sebelum migrasi itu jalan. Akibatnya bukan sekadar versi
      // tidak tercatat: SEMUA agent di semua outlet ditolak masuk, dan tidak ada TV yang bisa
      // dikontrol. Autentikasi hanya butuh tiga kolom lama ini.
      const found = await findAgentByToken(msg.token);
      if (found.failed) {
        // Database tidak terjangkau sesaat — tutup dengan kode "coba lagi"; agent menyambung ulang sendiri.
        ws.close(1013, "Database sementara tidak terjangkau");
        return;
      }
      const row = found.row;
      if (!row) {
        send(ws, { type: "auth_error", message: "Token relay agent tidak dikenali. Cek ulang di halaman Devices." });
        ws.close();
        return;
      }

      const handshake = normalizeHandshake(msg);
      agent = {
        ws,
        token: msg.token,
        outletId: row.outletId,
        relayAgentId: row.id,
        lastPingAt: Date.now(),
        agentVersion: handshake.agentVersion,
        capabilities: handshake.capabilities,
        lastLocalConfigAt: 0,
        pendingTvReport: null,
        name: row.name,
        closed: false,
        connectedAt: Date.now(),
        pendingIds: new Set(),
      };
      // Agent yang sama menyambung ulang sementara koneksi lamanya masih terbuka → koneksi lama diganti.
      const previous = connectedByToken.get(msg.token);
      connectedByToken.set(msg.token, agent);
      if (previous && previous.ws !== ws) {
        previous.closed = true;
        failPendingCommands(previous, "digantikan koneksi baru");
        previous.ws.terminate();
        // v2: penggantian koneksi dicatat — agent yang sering "menyambung ulang di atas koneksi
        // lama" menandakan koneksi lama mati diam-diam di sisi agent.
        console.log(`[relay-hub] Agent "${row.name}" (outlet ${row.outletId}): koneksi lama digantikan koneksi baru (${describeClose({ code: null, reason: "replaced", connectedAt: previous.connectedAt, lastPingAt: previous.lastPingAt, now: Date.now() })}).`);
      }
      // Dibatasi 2 detik: auth_ok dulu dikirim seketika setelah token cocok. Kolom tambahannya
      // tidak boleh membuat agent menunggu lama — database yang tersendat (pernah terjadi: DNS
      // pooler Supabase gagal sesaat, lihat markStatus) cukup membuat auth_ok terkirim tanpa itu.
      const extras = await Promise.race([
        authOkExtras(row.id, row.outletId),
        new Promise<Awaited<ReturnType<typeof authOkExtras>>>((resolve) => setTimeout(() => resolve({}), 2000)),
      ]);
      send(ws, { type: "auth_ok", ...extras });
      await markStatus(row.id, "online");
      await recordHandshake(row.id, handshake.agentVersion, handshake.capabilities);
      if (handshake.capabilities.includes("local_control")) {
        await recordLocalInfo(row.id, msg.local);
        await sendLocalConfig(agent);
      }
      console.log(
        `[relay-hub] Agent "${row.name}" (outlet ${row.outletId}) terhubung — versi ${handshake.agentVersion}${
          handshake.reported ? "" : " (tidak melapor, dianggap v1.1)"
        }, kemampuan: ${handshake.capabilities.join(", ")}.`
      );
      return;
    }

    if (!agent) return; // ignore anything before auth

    if (msg.type === "ping") {
      agent.lastPingAt = Date.now();
      send(ws, { type: "pong" });
      return;
    }

    if (msg.type === "local_config_request") {
      await sendLocalConfig(agent);
      return;
    }

    if (msg.type === "tv_report") {
      // Agent hanya melapor saat ada perubahan, tapi agent rusak tidak boleh membanjiri database:
      // laporan dikumpulkan maksimal 2 detik dan hanya yang TERBARU ditulis.
      const current = agent;
      if (current.pendingTvReport) {
        current.pendingTvReport.raw = msg.tvs;
        return;
      }
      current.pendingTvReport = { raw: msg.tvs, timer: null };
      current.pendingTvReport.timer = setTimeout(() => {
        const pending = current.pendingTvReport;
        current.pendingTvReport = null;
        if (pending) void recordTvReport(current.relayAgentId, pending.raw);
      }, 2000);
      return;
    }

    if (msg.type === "result") {
      const pending = pendingByCommandId.get(msg.id);
      if (pending && pending.agent === agent) {
        clearTimeout(pending.timer);
        pendingByCommandId.delete(msg.id);
        agent.pendingIds.delete(msg.id);
        pending.resolve({ ok: msg.ok, state: msg.state, error: msg.error, info: msg.info, ...(msg.pc ? { pc: msg.pc } : {}), ...(msg.cctv ? { cctv: msg.cctv } : {}) });
      }
      return;
    }
  };

  // v2: kode + alasan close, lama koneksi, dan jeda sejak ping terakhir dicatat — supaya putus normal,
  // jaringan putus (1006), restart, dan pemutusan heartbeat bisa dibedakan dari log pm2.
  ws.on("close", (code, reasonBuf) => {
    if (agent) void handleDisconnect(agent, `terputus — ${describeClose({ code, reason: reasonBuf?.toString(), connectedAt: agent.connectedAt, lastPingAt: agent.lastPingAt, now: Date.now() })}`);
  });
  ws.on("error", (err: Error & { code?: string }) => {
    if (agent) void handleDisconnect(agent, `error koneksi ${err.code ?? ""} ${err.message} — tersambung ${formatDuration(Date.now() - agent.connectedAt)}, ping terakhir ${formatDuration(Date.now() - agent.lastPingAt)} lalu`.replace(/\s+/g, " "));
  });
});

// Sweep for agents that stopped heartbeating without a clean close (e.g. PC
// lost power / network dropped mid-session). v2: batasnya tetap RELAY_HEARTBEAT_TIMEOUT_MS (45 detik),
// tapi diperiksa tiap RELAY_SWEEP_INTERVAL_MS (5 detik) — agent mati ketahuan dalam 45–50 detik,
// bukan 45–90 detik. handleDisconnect dipanggil SEBELUM terminate supaya alasan yang tercatat adalah
// heartbeat, bukan close 1006 yang menyusul.
setInterval(() => {
  const now = Date.now();
  for (const agent of [...connectedByToken.values()]) {
    if (heartbeatExpired(agent.lastPingAt, now, RELAY_HEARTBEAT_TIMEOUT_MS)) {
      void handleDisconnect(agent, `terputus (tidak ada ping ${formatDuration(now - agent.lastPingAt)}, batas ${RELAY_HEARTBEAT_TIMEOUT_MS / 1000}d; tersambung ${formatDuration(now - agent.connectedAt)})`);
      agent.ws.terminate();
    }
  }
}, RELAY_SWEEP_INTERVAL_MS);

// ---- Internal HTTP server: Next.js app dispatches commands here ----
const httpServer = createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/dispatch") {
    res.writeHead(404).end();
    return;
  }
  // Topology B (hub on a separate machine from the Next.js app, e.g. app on
  // Vercel): the port is reachable from the internet, so require the shared
  // secret. Topology A (same server, default): RELAY_HUB_DISPATCH_SECRET is
  // unset and the bind host stays 127.0.0.1, so this check is skipped —
  // nothing outside the machine can reach this port anyway.
  if (RELAY_HUB_DISPATCH_SECRET) {
    const authHeader = req.headers["authorization"];
    if (authHeader !== `Bearer ${RELAY_HUB_DISPATCH_SECRET}`) {
      res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: false, error: "Unauthorized." }));
      return;
    }
  }
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", async () => {
    let payload: RelayDispatchRequest;
    try {
      payload = JSON.parse(body);
    } catch {
      res.writeHead(400).end(JSON.stringify({ ok: false, error: "Body tidak valid." }));
      return;
    }

    // Semua penolakan di bawah dibalas HTTP 200 + { ok: false, code, error } — bentuk yang sama
    // dengan "agent tidak terhubung" yang sudah ada — supaya adapter android-tv-relay.ts yang
    // sekarang (yang membaca result.ok dan melempar result.error) tetap menampilkannya dengan
    // benar tanpa perlu diubah lebih dulu.
    const reply = (result: RelayDispatchResponse) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));

    // 1. Perintah harus dikenal. Sebelumnya hub meneruskan `payload.action` APA ADANYA (`as any`)
    //    ke agent — dan agent v1.1 membalas "berhasil" untuk perintah yang tidak ia kenal.
    if (!isRelayAction(payload.action)) {
      reply({ ok: false, code: "UNKNOWN_ACTION", error: `Perintah "${String(payload.action)}" tidak dikenal Relay Hub.` });
      return;
    }

    const agent = connectedByToken.get(payload.relayAgentToken);
    // v2: koneksi yang sedang menutup (readyState bukan OPEN) diperlakukan offline — dulu perintah
    // dikirim ke socket yang tidak bisa menulis lalu menunggu 15 detik sampai TIMEOUT.
    if (!agent || agent.closed || agent.ws.readyState !== WebSocket.OPEN) {
      reply({ ok: false, code: "AGENT_OFFLINE", error: "Relay agent tidak terhubung. Pastikan program agent berjalan di outlet." });
      return;
    }

    // 2. Agent yang sedang terhubung harus MAMPU menjalankannya. Inilah satu-satunya pelindung
    //    untuk agent v1.1 yang sudah terpasang di outlet — kodenya tidak bisa diperbaiki dari
    //    jauh, jadi hub yang menolak sebelum perintah sampai ke sana.
    const allowed = checkActionAllowed(agent.capabilities, payload.action, agent.agentVersion);
    if (!allowed.ok) {
      reply({ ok: false, code: "UNSUPPORTED_ACTION", error: allowed.error });
      return;
    }

    // 2a. v1.9: NEXBILL PC Agent (seat PC gaming). Parameternya divalidasi lib/pc-agent/protocol.ts dan
    //     HANYA milik aksinya yang diteruskan; perintah PC tidak pernah membawa jenis TV/plug/ADB.
    let pcFields: { pc?: RelayPcParams } = {};
    if (isPcRelayAction(payload.action)) {
      const pcCheck = validatePcDispatch(payload.action, payload.ip, payload.port, payload.pc, isPrivateLanIPv4);
      if (!pcCheck.ok) {
        reply({ ok: false, code: "INVALID_PARAMS", error: pcCheck.error });
        return;
      }
      pcFields = { pc: pcCheck.pc };
      payload = { relayAgentToken: payload.relayAgentToken, action: payload.action, ip: pcCheck.ip, port: pcCheck.port };
    }

    // 2a'. v1.10: CCTV. Alamat kamera divalidasi ketat (skema kamera + IP LAN) — go2rtc di PC outlet juga
    //      mengenal sumber yang menjalankan program, jadi alamat bebas tidak pernah diteruskan.
    let cctvFields: { cctv?: RelayCctvParams } = {};
    if (isCctvRelayAction(payload.action)) {
      const check = validateCctvDispatch(payload.action, payload.cctv);
      if (!check.ok) {
        reply({ ok: false, code: "INVALID_PARAMS", error: check.error });
        return;
      }
      cctvFields = { cctv: check.cctv };
      payload = { relayAgentToken: payload.relayAgentToken, action: payload.action, ip: "", port: 0 };
    }

    // 2b. v1.6: TV Samsung/LG (tvPlatform) hanya untuk agent yang melaporkan "smart_tv_lan". Agent
    //     lama yang menerima tvPlatform akan mengabaikannya dan mencoba ADB ke TV Samsung/LG — gagal
    //     dengan pesan yang membingungkan — jadi hub menolaknya lebih dulu dengan pesan yang jelas.
    const platform = validateTvPlatform(payload.tvPlatform);
    if (platform === null) {
      reply({ ok: false, code: "INVALID_PARAMS", error: `Jenis TV "${String(payload.tvPlatform)}" tidak dikenal.` });
      return;
    }
    const platformAllowed = checkPlatformAllowed(agent.capabilities, platform, agent.agentVersion);
    if (!platformAllowed.ok) {
      reply({ ok: false, code: "UNSUPPORTED_ACTION", error: platformAllowed.error });
      return;
    }
    // 2c. v1.7: smart plug CozyLife (plugType) hanya untuk agent "cozylife_lan", dan hanya perintah daya.
    const plugType = validatePlugType(payload.plugType);
    if (plugType === null) {
      reply({ ok: false, code: "INVALID_PARAMS", error: `Jenis smart plug "${String(payload.plugType)}" tidak dikenal.` });
      return;
    }
    if (plugType) {
      if (platform !== "android") {
        reply({ ok: false, code: "INVALID_PARAMS", error: "Perintah smart plug tidak boleh membawa jenis TV." });
        return;
      }
      const plugAllowed = checkPlugAllowed(agent.capabilities, plugType, payload.action, agent.agentVersion);
      if (!plugAllowed.ok) {
        reply({ ok: false, code: "UNSUPPORTED_ACTION", error: plugAllowed.error });
        return;
      }
      if (!isPrivateLanIPv4(payload.ip)) {
        reply({ ok: false, code: "INVALID_PARAMS", error: "IP smart plug harus alamat jaringan lokal." });
        return;
      }
    }

    const smartTv: { tvPlatform?: Exclude<TvPlatform, "android">; mac?: string } = {};
    if (platform !== "android") {
      smartTv.tvPlatform = platform;
      const mac = normalizeMac(payload.mac);
      if (mac) smartTv.mac = mac;
    }

    // 3. Parameter khusus per perintah divalidasi di sini DAN divalidasi ulang oleh agent v1.2.
    //    Hanya parameter milik perintah itu yang ikut dikirim — perintah lain tidak pernah
    //    membawa hdmiPort/browserPackage, meski pemanggil menyertakannya.
    const extra: { hdmiPort?: number; browserPackage?: string } = {};
    if (payload.action === "switchHdmi") {
      const port = validateHdmiPort(payload.hdmiPort);
      if (port === null) {
        reply({ ok: false, code: "INVALID_PARAMS", error: "Port HDMI harus angka 1 sampai 4." });
        return;
      }
      extra.hdmiPort = port;
    }
    // `unknown`, bukan tipe dari RelayDispatchRequest: body datang dari JSON, jadi null tetap
    // mungkin meski tipenya bilang string|undefined — null diperlakukan sama dengan "tidak diisi".
    const rawBrowserPackage: unknown = payload.browserPackage;
    if (payload.action === "openScreensaver" && rawBrowserPackage !== undefined && rawBrowserPackage !== null) {
      const pkg = validateAndroidPackage(rawBrowserPackage);
      if (!pkg) {
        reply({ ok: false, code: "INVALID_PARAMS", error: "Nama paket browser tidak valid." });
        return;
      }
      extra.browserPackage = pkg;
    }

    // IP di luar jaringan lokal hanya DICATAT di tahap ini, tidak ditolak. Agent v1.2 yang akan
    // menolaknya. Menolak di hub sekarang bisa memutus outlet yang setup-nya berjalan dengan IP
    // tak lazim, padahal tahap 1 dijanjikan tidak mengubah perilaku apa pun di outlet.
    if (!pcFields.pc && !cctvFields.cctv && !isPrivateLanIPv4(payload.ip)) {
      console.warn(`[relay-hub] PERHATIAN: perintah "${payload.action}" untuk IP ${payload.ip} (outlet ${agent.outletId}) — bukan IP jaringan lokal. Agent v1.2 akan menolak ini.`);
    }

    const commandId = randomUUID();
    const result = await new Promise<RelayDispatchResponse>((resolve) => {
      const timer = setTimeout(() => {
        pendingByCommandId.delete(commandId);
        agent.pendingIds.delete(commandId);
        resolve({ ok: false, code: "TIMEOUT", error: "Agent tidak merespon dalam waktu yang ditentukan (timeout)." });
      }, RELAY_COMMAND_TIMEOUT_MS);
      pendingByCommandId.set(commandId, { resolve, timer, agent });
      agent.pendingIds.add(commandId);
      send(agent.ws, {
        type: "command",
        id: commandId,
        action: payload.action,
        ip: payload.ip,
        port: payload.port,
        adbPath: payload.adbPath,
        ...extra,
        ...smartTv,
        ...(plugType ? { plugType } : {}),
        ...pcFields,
        ...cctvFields,
      });
    });

    reply(result);
  });
});

if (RELAY_HTTP_BIND_HOST !== "127.0.0.1" && !RELAY_HUB_DISPATCH_SECRET) {
  console.warn(
    `[relay-hub] PERINGATAN: RELAY_HTTP_BIND_HOST="${RELAY_HTTP_BIND_HOST}" (bukan localhost) tapi RELAY_HUB_DISPATCH_SECRET belum diisi — endpoint /dispatch akan terbuka tanpa autentikasi ke siapa pun yang bisa mengakses port ${RELAY_HTTP_PORT}. Set RELAY_HUB_DISPATCH_SECRET sebelum deploy ke publik.`
  );
}

httpServer.listen(RELAY_HTTP_PORT, RELAY_HTTP_BIND_HOST, () => {
  const scope = RELAY_HTTP_BIND_HOST === "127.0.0.1" ? "internal, localhost saja" : `publik (${RELAY_HTTP_BIND_HOST}) — pastikan di belakang reverse proxy TLS dan RELAY_HUB_DISPATCH_SECRET sudah diisi`;
  console.log(`[relay-hub] HTTP dispatch (${scope}) di port ${RELAY_HTTP_PORT}`);
});

console.log(`[relay-hub] Siap. Jalankan relay agent di outlet dengan token masing-masing (lihat halaman Devices).`);
