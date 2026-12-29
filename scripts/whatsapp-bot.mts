/**
 * Bot WhatsApp NEXBILL — dua tugas:
 *  A. CRM platform-admin (/platform-admin/leads): antrean pesan ke lead + mencatat balasan lead.
 *  B. Support 24 jam untuk owner & kasir outlet NEXBILL (sejak 2026-11-01), sama dengan bot Telegram:
 *     FAQ → asisten AI → staf (tiket Customer Service), balasan tim diteruskan ke WhatsApp. Nomor dikenali
 *     dari tautan kode (dashboard › Customer Service › "Support 24 jam di WhatsApp") atau nomor HP di
 *     Profil Outlet. Logika di src/lib/whatsapp-support/.
 *  C. Marketing (sejak 2026-11-22): prospek yang chat duluan dijawab otomatis & dicatat sebagai lead.
 * (Tetap TIDAK membalas chat pelanggan outlet / mengirim notifikasi booking — keputusan 2026-09-29,
 *  lihat src/lib/notifications/outlet-whatsapp.ts. Lead CRM outbound tidak dibalas otomatis.)
 *
 * Tugas:
 *  1. Login via QR (seperti WhatsApp Web). Status, QR, dan heartbeat ditulis ke tabel
 *     platform_wa_bot_status supaya halaman /platform-admin/whatsapp-bot (di Vercel) bisa membacanya.
 *  2. Mengirim antrean platform_wa_outbox (pesan admin ke lead) dengan jeda acak antarpesan dan
 *     batas harian (env WA_BOT_DAILY_LIMIT, default 150), lalu mencatat aktivitas di lead.
 *  3. Pesan masuk: nomor staf outlet → support 24 jam (B). Nomor BARU (prospek, mis. dari tombol WhatsApp
 *     nexbill.id) → C. bot marketing (src/lib/leads/wa-marketing.ts): lead otomatis + jawaban harga/fitur/
 *     trial + kualifikasi, admin diberi tahu bila prospek panas (matikan: WA_MARKETING=off). Nomor lead
 *     Google Maps/manual → dicatat ke riwayat lead + tanda "balasan baru", TIDAK dibalas otomatis.
 *     Pesan yang admin ketik langsung di HP nomor bot → dicatat ke lead (bot marketing diam 24 jam).
 *     Chat grup diabaikan.
 *
 * Jalankan di server yang menyala 24 jam (BUKAN Vercel):  npm run bot:whatsapp
 * Butuh DATABASE_URL yang sama dengan web app (.env).
 *
 * Catatan .mts: Baileys v7 bergantung pada "whatsapp-rust-bridge" yang hanya ESM, jadi file ini
 * harus .mts (native ESM) — lihat riwayat di scripts/whatsapp-bot.ts (sudah tidak dipakai).
 *
 * Sesi login disimpan di ./data/wa-auth/ — backup, jangan di-commit (sudah di .gitignore).
 * Hapus folder itu untuk login ulang dengan nomor lain.
 */
import "dotenv/config";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import qrcode from "qrcode";
import fs from "fs";
import path from "path";
import {
  claimPending,
  countSentSince,
  markOutboxFailed,
  markOutboxSent,
  readBotNote,
  recordAdminPhoneReply,
  recordInbound,
  requeueStuckSending,
  writeBotStatus,
} from "../src/lib/leads/wa-bot";
import {
  BOT_COMMAND_POLL_MS,
  BOT_COMMAND_RESTART,
  BOT_HEARTBEAT_INTERVAL_MS,
  HARD_RESTART_NO_QR_MS,
  NO_QR_WATCHDOG_MS,
  RESET_UNLINKED_AFTER_FAILURES,
  VERSION_FETCH_TIMEOUT_MS,
  closeCodeName,
  closeNote,
  jidFromPhone,
  reconnectDelayMs,
  parseDailyLimit,
  phoneFromJids,
  sendDelayMs,
  startOfTodayWibIso,
} from "../src/lib/leads/wa-bot-rules";
import { handleWaSupportMessage, pollTeamReplies, replyNotLinkedIfDue, type WaSender } from "../src/lib/whatsapp-support/handler";
import { handleWaMarketingMessage, loadMarketingFacts, MARKETING_ON } from "../src/lib/leads/wa-marketing";
import { sweepLeadFollowUps } from "../src/lib/leads/follow-up";
import { N8N_URL } from "../src/lib/leads/n8n-bridge";

/** Support 24 jam lewat WhatsApp aktif? Matikan dengan env WA_SUPPORT=off (bot kembali khusus CRM). */
const SUPPORT_ON = (process.env.WA_SUPPORT ?? "on").toLowerCase() !== "off";
const TEAM_REPLY_POLL_MS = 8_000;
const AUTH_DIR = path.join(process.cwd(), "data", "wa-auth");
fs.mkdirSync(AUTH_DIR, { recursive: true });

const DAILY_LIMIT = parseDailyLimit(process.env.WA_BOT_DAILY_LIMIT);
const OUTBOX_POLL_MS = 10_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Id pesan yang dikirim proses bot ini. Pesan fromMe lain = diketik admin langsung di HP / WhatsApp Web
 * nomor bot → dicatat ke lead sebagai sentuhan admin (bot marketing lalu diam di lead itu).
 */
const botSentIds = new Set<string>();
async function sendText(sock: ReturnType<typeof makeWASocket>, jid: string, text: string): Promise<string | null> {
  const sent = await sock.sendMessage(jid, { text });
  const id = sent?.key?.id ?? null;
  if (id) {
    botSentIds.add(id);
    if (botSentIds.size > 5000) botSentIds.delete(botSentIds.values().next().value as string);
  }
  return id;
}

/** Pesan error singkat (tanpa stack + kode sumber yang membanjiri log pm2). */
function shortErr(err: unknown): string {
  const e = err as { message?: string; cause?: { message?: string; code?: string } } | null;
  const cause = e?.cause?.message ? ` — ${e.cause.message}${e.cause.code ? ` (${e.cause.code})` : ""}` : "";
  return `${(e?.message ?? String(err)).split("\n")[0].slice(0, 160)}${cause}`;
}

/**
 * Status ke DB tidak boleh mematikan bot kalau database sedang bermasalah sesaat. Dicoba ulang 3x
 * (DNS server sering EAI_AGAIN / statement timeout sesaat) — tanpa ini QR yang sudah jadi tidak pernah
 * sampai ke halaman Platform Admin.
 */
async function status(patch: Parameters<typeof writeBotStatus>[0]) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await writeBotStatus(patch);
      return;
    } catch (err) {
      console.error(`Gagal menulis status bot ke database (percobaan ${attempt}/3): ${shortErr(err)}`);
      if (attempt < 3) await sleep(1500 * attempt);
    }
  }
}

// Follow-up otomatis untuk prospek yang setuju dikabari lagi (maks. 2 pesan) — masuk antrean biasa.
if (MARKETING_ON) {
  const followUps = () =>
    sweepLeadFollowUps(loadMarketingFacts)
      .then((n) => n > 0 && console.log(`Follow-up otomatis diantrekan: ${n}.`))
      .catch((err) => console.error("Gagal menyiapkan follow-up otomatis:", err));
  setInterval(followUps, 30 * 60_000);
  setTimeout(followUps, 60_000);
}

let sending = false;

/** Kirim antrean CRM satu per satu dengan jeda acak; berhenti bila batas harian tercapai. */
async function drainOutbox(sock: ReturnType<typeof makeWASocket>) {
  if (sending) return;
  sending = true;
  try {
    const sentToday = await countSentSince(startOfTodayWibIso());
    const quota = DAILY_LIMIT - sentToday;
    if (quota <= 0) return; // sisanya tetap pending, dikirim besok
    const batch = await claimPending(Math.min(5, quota));
    for (let i = 0; i < batch.length; i++) {
      const row = batch[i];
      try {
        await sendText(sock, jidFromPhone(row.phone), row.body);
        await markOutboxSent(row);
        console.log(`Terkirim ke ${row.phone} (lead ${row.leadId}).`);
      } catch (err: any) {
        console.error(`Gagal kirim ke ${row.phone}:`, err);
        await markOutboxFailed(row.id, String(err?.message ?? err));
      }
      if (i < batch.length - 1) await sleep(sendDelayMs());
    }
  } catch (err) {
    console.error("Gagal memproses antrean WA CRM:", err);
  } finally {
    sending = false;
  }
}

/**
 * WhatsApp menolak pairing QR ("Couldn't link device") bila versi protokol yang diumumkan socket
 * sudah basi. Ambil versi langsung dari WhatsApp Web dulu; fallback ke default Baileys.
 * Hasilnya disimpan (cachedVersion) supaya sambung ulang tidak mengambil versi lagi; setiap fetch dibatasi
 * waktunya — fetch tanpa batas waktu bisa menggantung beberapa menit dan QR tidak pernah muncul.
 */
type WaVersion = [number, number, number];
let cachedVersion: WaVersion | null = null;

async function resolveWaVersion(force = false): Promise<WaVersion> {
  if (cachedVersion && !force) return cachedVersion;
  const fromWaWeb = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(VERSION_FETCH_TIMEOUT_MS) } as any);
  if (fromWaWeb.isLatest) {
    console.log(`Versi WhatsApp Web terdeteksi: ${fromWaWeb.version.join(".")}`);
    cachedVersion = fromWaWeb.version as WaVersion;
    return cachedVersion;
  }
  console.warn("Gagal ambil versi langsung dari WhatsApp Web, coba fallback ke default Baileys.", (fromWaWeb.error as any)?.message ?? fromWaWeb.error);
  const fromBaileys = await Promise.race([
    fetchLatestBaileysVersion(),
    sleep(VERSION_FETCH_TIMEOUT_MS).then(() => null),
  ]);
  if (!fromBaileys || !fromBaileys.isLatest) {
    console.warn('Pakai versi bawaan Baileys — kalau QR tidak muncul / "Couldn\'t link device", cek koneksi server ke web.whatsapp.com / GitHub dan perbarui @whiskeysockets/baileys.');
  }
  // Versi bawaan tidak di-cache: percobaan berikutnya mencoba WhatsApp Web lagi.
  return (fromBaileys?.version as WaVersion) ?? (fromWaWeb.version as WaVersion);
}

let heartbeat: NodeJS.Timeout | null = null;
let outboxPoller: NodeJS.Timeout | null = null;
let teamReplyPoller: NodeJS.Timeout | null = null;
let pollingTeam = false;
let watchdog: NodeJS.Timeout | null = null;
let lastConnected = false;
let lastQr: string | null = null;
let lastNumber: string | null = null;
/** Socket yang sedang aktif — event dari socket lama diabaikan supaya tidak memicu sambung ulang ganda. */
let generation = 0;
let failuresWithoutQr = 0;
let reconnectScheduled = false;
let linkedNow = false;
/** Terakhir kali bot "sehat" (QR tampil atau terhubung) — dipakai penjaga keras. */
let lastHealthyAt = Date.now();

/** Mulai ulang proses dari nol (pm2 menyalakannya lagi). Sesi belum-tertaut dibuang supaya QR benar-benar baru. */
async function restartProcess(note: string) {
  const linked = linkedNow;
  if (!linked) clearUnlinkedAuth();
  await status({ connected: false, qrDataUrl: null, number: null, lastError: `${note} Bot dimulai ulang — QR baru muncul ±15 dtk lagi.` });
  console.warn(`${note} Keluar supaya pm2 menyalakan ulang bot.`);
  process.exit(0);
}

// Perintah dari Platform Admin ("Minta QR baru") + penjaga keras bila lama tanpa QR/koneksi.
setInterval(async () => {
  if (lastConnected || lastQr) lastHealthyAt = Date.now();
  try {
    const note = await readBotNote();
    if (note === BOT_COMMAND_RESTART) await restartProcess("Perintah \"Minta QR baru\" dari Platform Admin diterima.");
  } catch {
    // database sesaat bermasalah — coba lagi di putaran berikutnya
  }
  if (!lastConnected && !lastQr && Date.now() - lastHealthyAt > HARD_RESTART_NO_QR_MS) {
    await restartProcess(`Tidak ada QR/koneksi selama ${HARD_RESTART_NO_QR_MS / 60_000} menit.`);
  }
}, BOT_COMMAND_POLL_MS);

function stopTimers() {
  if (outboxPoller) clearInterval(outboxPoller);
  outboxPoller = null;
  if (teamReplyPoller) clearInterval(teamReplyPoller);
  teamReplyPoller = null;
  if (watchdog) clearTimeout(watchdog);
  watchdog = null;
}

/** Hapus sesi login yang BELUM pernah ditautkan (aman — tidak ada nomor yang logout). */
function clearUnlinkedAuth() {
  try {
    for (const f of fs.readdirSync(AUTH_DIR)) fs.rmSync(path.join(AUTH_DIR, f), { recursive: true, force: true });
    console.warn("Sesi login sementara (belum tertaut) dihapus — memulai dari awal.");
  } catch (err) {
    console.error("Gagal menghapus data/wa-auth:", err);
  }
}

function scheduleReconnect(delayMs: number) {
  if (reconnectScheduled) return;
  reconnectScheduled = true;
  setTimeout(() => {
    reconnectScheduled = false;
    start().catch(async (err) => {
      // Sebelumnya error di sini tertelan: proses tetap hidup (heartbeat jalan) tapi tanpa socket → QR tidak pernah muncul.
      failuresWithoutQr++;
      const wait = reconnectDelayMs(failuresWithoutQr);
      console.error("Gagal menyambung ulang bot WhatsApp:", err);
      await status({ connected: false, qrDataUrl: null, number: null, lastError: `Gagal start ulang: ${String((err as Error)?.message ?? err)} — coba lagi dalam ${Math.round(wait / 1000)} dtk.` });
      scheduleReconnect(wait);
    });
  }, delayMs);
}

async function start() {
  const gen = ++generation;
  stopTimers();
  await requeueStuckSending().catch((err) => console.error("Gagal mengembalikan antrean 'sending':", err));

  // Sudah beberapa kali gagal tanpa QR & nomor belum tertaut → buang sesi sementara & ambil versi baru.
  const peek = await useMultiFileAuthState(AUTH_DIR);
  if (!peek.state.creds.me && failuresWithoutQr >= RESET_UNLINKED_AFTER_FAILURES) {
    clearUnlinkedAuth();
    cachedVersion = null;
  }
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  linkedNow = !!state.creds.me;
  await status({ connected: false, qrDataUrl: null, number: null, lastError: `Langkah 1/3: mengambil versi WhatsApp Web… (${new Date().toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" })} WIB)` });
  const version = await resolveWaVersion(failuresWithoutQr >= RESET_UNLINKED_AFTER_FAILURES);
  await status({
    lastError: `Langkah 2/3: membuka koneksi ke WhatsApp (versi ${version.join(".")})… ${linkedNow ? "Nomor sudah tertaut — menyambung tanpa QR." : "QR muncul setelah WhatsApp menjawab (biasanya < 15 dtk)."}`,
  });

  const sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    browser: Browsers.ubuntu("Chrome"),
    // Bot CRM tidak butuh riwayat chat lama — lebih ringan & lebih cepat terhubung.
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });
  let hadQr = false;

  sock.ev.on("creds.update", saveCreds);

  // Heartbeat: halaman platform-admin menganggap bot offline kalau heartbeat berhenti.
  if (!heartbeat) {
    heartbeat = setInterval(() => {
      void status({ connected: lastConnected, qrDataUrl: lastConnected ? null : lastQr, number: lastConnected ? lastNumber : null });
    }, BOT_HEARTBEAT_INTERVAL_MS);
  }

  // Penjaga: belum terhubung & belum ada QR terlalu lama → socket macet, tutup supaya dibuat ulang.
  watchdog = setTimeout(() => {
    if (gen !== generation || lastConnected || hadQr) return;
    console.warn(`Belum ada QR setelah ${NO_QR_WATCHDOG_MS / 1000} detik — membuat ulang koneksi.`);
    sock.end(new Boom("Tidak ada QR", { statusCode: DisconnectReason.timedOut }) as any);
  }, NO_QR_WATCHDOG_MS);

  sock.ev.on("connection.update", async (update) => {
    if (gen !== generation) return; // socket lama
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      hadQr = true;
      failuresWithoutQr = 0;
      // QR kecil & ringan (≈2–3 KB) supaya cepat tersimpan walau koneksi database lambat.
      lastQr = await qrcode.toDataURL(qr, { errorCorrectionLevel: "L", margin: 1, width: 280 });
      lastConnected = false;
      await status({ connected: false, qrDataUrl: lastQr, number: null, lastError: "Langkah 3/3: QR siap — scan sekarang (berganti otomatis tiap ±20 dtk)." });
      console.log("QR baru siap — scan dari WhatsApp di HP (Perangkat Tertaut), atau buka Platform Admin › WhatsApp Bot.");
    }

    if (connection === "open") {
      failuresWithoutQr = 0;
      lastConnected = true;
      lastQr = null;
      lastNumber = sock.user?.id ?? null;
      linkedNow = true;
      if (watchdog) clearTimeout(watchdog);
      watchdog = null;
      await status({ connected: true, qrDataUrl: null, number: lastNumber, lastError: null });
      console.log(`Bot WhatsApp terhubung sebagai ${lastNumber}. CRM: batas harian ${DAILY_LIMIT} pesan. Support 24 jam: ${SUPPORT_ON ? "aktif" : "mati (WA_SUPPORT=off)"}. Bot marketing: ${MARKETING_ON ? (N8N_URL ? "aktif (otak: n8n, cadangan bawaan)" : "aktif") : "mati (WA_MARKETING=off)"}.`);
      if (!outboxPoller) {
        outboxPoller = setInterval(() => void drainOutbox(sock), OUTBOX_POLL_MS);
        void drainOutbox(sock);
      }
      // Balasan tim Customer Service untuk tiket asal WhatsApp → kirim ke merchant.
      if (SUPPORT_ON && !teamReplyPoller) {
        teamReplyPoller = setInterval(async () => {
          if (pollingTeam) return;
          pollingTeam = true;
          try {
            const n = await pollTeamReplies(async (phone, text) => {
              return sendText(sock, jidFromPhone(phone), text);
            });
            if (n > 0) console.log(`Balasan tim support diteruskan ke WhatsApp: ${n}.`);
          } catch (err) {
            console.error("Gagal memproses balasan tim support:", shortErr(err));
          } finally {
            pollingTeam = false;
          }
        }, TEAM_REPLY_POLL_MS);
      }
    }

    if (connection === "close") {
      const wasConnected = lastConnected;
      lastConnected = false;
      lastQr = null; // QR lama sudah tidak berlaku — jangan dipublikasikan ulang oleh heartbeat
      stopTimers();
      const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      const linked = !!state.creds.me;
      const restart = statusCode === DisconnectReason.restartRequired;
      if (!hadQr && !wasConnected && !restart) failuresWithoutQr++;
      const retryInMs = restart ? 1000 : reconnectDelayMs(failuresWithoutQr);
      const catatan = closeNote({ statusCode, linked, hadQr, failuresWithoutQr, retryInMs });
      await status({ connected: false, qrDataUrl: null, number: null, lastError: catatan });
      console.log("Koneksi WhatsApp terputus.", { statusCode, reason: closeCodeName(statusCode), linked, hadQr, failuresWithoutQr, error: (lastDisconnect?.error as Error)?.message });
      if (restart) console.log('Normal setelah QR pertama kali di-scan — restart otomatis, tunggu "terhubung sebagai".');
      if (!loggedOut) scheduleReconnect(retryInMs);
      else console.warn("Sesi logout. Hapus folder data/wa-auth lalu jalankan ulang bot untuk login dengan QR baru.");
    }
  });

  // Pesan masuk: staf outlet → support 24 jam; nomor baru / lead WhatsApp → bot marketing;
  // lead Google Maps/manual → dicatat (dibalas admin); pesan admin dari HP → dicatat sebagai sentuhan admin.
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    for (const msg of messages) {
      if (!msg.message || !msg.key.fromMe || !msg.key.id || botSentIds.has(msg.key.id)) continue;
      if (msg.key.remoteJid?.endsWith("@g.us")) continue;
      // Hanya pesan baru (bukan riwayat yang disinkron ulang saat sambung ulang).
      const raw = msg.messageTimestamp as number | { toNumber(): number } | null | undefined;
      const ts = (typeof raw === "number" ? raw : raw?.toNumber?.() ?? 0) * 1000;
      if (!ts || Date.now() - ts > 120_000) continue;
      const k = msg.key as typeof msg.key & { remoteJidAlt?: string };
      const toPhone = phoneFromJids([k.remoteJid, k.remoteJidAlt]);
      const body = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
      if (!toPhone || !body.trim()) continue;
      try {
        const n = await recordAdminPhoneReply(toPhone, body);
        if (n > 0) console.log(`Balasan admin dari HP ke ${toPhone} dicatat ke ${n} lead.`);
      } catch (err) {
        console.error("Gagal mencatat balasan admin dari HP:", shortErr(err));
      }
    }
    if (type !== "notify") return;
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      const key = msg.key as typeof msg.key & { remoteJidAlt?: string; senderPn?: string; participantAlt?: string };
      if (key.remoteJid?.endsWith("@g.us")) continue; // abaikan grup
      const phone = phoneFromJids([key.remoteJid, key.remoteJidAlt, key.senderPn, key.participantAlt]);
      if (!phone) continue;
      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption ||
        (msg.message.imageMessage ? "[gambar]" : msg.message.audioMessage ? "[pesan suara]" : msg.message.documentMessage ? "[dokumen]" : "");
      const mediaOnly = !!(msg.message.imageMessage || msg.message.audioMessage || msg.message.documentMessage || msg.message.videoMessage) && !(msg.message.imageMessage?.caption || msg.message.videoMessage?.caption);
      const replyJid = key.remoteJid ?? jidFromPhone(phone);

      if (SUPPORT_ON) {
        const out: WaSender = {
          send: async (body) => {
            return sendText(sock, replyJid, body);
          },
          typing: async () => {
            await sock.sendPresenceUpdate("composing", replyJid).catch(() => undefined);
          },
        };
        try {
          const quotedId = msg.message.extendedTextMessage?.contextInfo?.stanzaId ?? null;
          const res = await handleWaSupportMessage({ phone, text: mediaOnly ? "" : text, msgId: msg.key.id ?? `${phone}:${Date.now()}`, quotedId, mediaOnly }, out);
          if (res === "handled") continue;
        } catch (err) {
          console.error(`Gagal memproses pesan support dari ${phone}:`, shortErr(err));
          continue;
        }
      }

      // Prospek: nomor baru → lead otomatis + jawaban harga/fitur/trial; lead sumber WhatsApp → dilanjutkan.
      if (MARKETING_ON) {
        try {
          const res = await handleWaMarketingMessage(
            { phone, text: mediaOnly ? "" : text, msgId: msg.key.id ?? `${phone}:${Date.now()}`, pushName: msg.pushName ?? null, mediaOnly },
            {
              send: (body) => sendText(sock, replyJid, body),
              typing: async () => {
                await sock.sendPresenceUpdate("composing", replyJid).catch(() => undefined);
              },
            }
          );
          if (res === "handled") continue;
        } catch (err) {
          console.error(`Gagal memproses pesan prospek dari ${phone}:`, shortErr(err));
          continue;
        }
      }

      if (!text.trim()) continue;
      try {
        const n = await recordInbound(phone, text);
        if (n > 0) console.log(`Balasan dari ${phone} dicatat ke ${n} lead.`);
        else if (SUPPORT_ON) {
          await replyNotLinkedIfDue(
            phone,
            {
              send: async (body) => {
                return sendText(sock, replyJid, body);
              },
            },
            text
          );
        }
      } catch (err) {
        console.error("Gagal mencatat balasan WhatsApp:", err);
      }
    }
  });
}

start().catch(async (err) => {
  console.error("Bot WhatsApp gagal start:", err);
  await status({ connected: false, qrDataUrl: null, lastError: `Gagal start: ${String((err as Error)?.message ?? err)}` });
  process.exit(1);
});
