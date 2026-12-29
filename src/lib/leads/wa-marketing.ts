/**
 * Chatbot WhatsApp Marketing (CRM) — dijalankan proses bot (scripts/whatsapp-bot.mts) untuk nomor yang
 * BUKAN staf outlet tertaut. Aturan siapa yang dibalas & teks tetap ada di ./wa-marketing-rules.ts.
 *
 * Alur satu pesan prospek:
 *  1. Nomor belum dikenal → lead baru (sumber "whatsapp", status Baru) dibuat otomatis; petugas jaga diberi tahu.
 *     Nomor milik lead Google Maps / manual → "skip" (pemanggil hanya mencatat, admin yang membalas).
 *  2. Pesan dicatat ke riwayat lead (tanda "balasan baru" di /platform-admin/leads).
 *  3. Bot diam bila admin sedang menangani (balas dari dashboard/HP dalam 24 jam), status sudah lanjut
 *     (demo/trial/closing/…), atau ada catatan #bot-off.
 *  4. Sapaan / pesan isi-otomatis situs → sambutan + menu angka (tanpa AI). Menu 1–3 → harga/fitur/trial
 *     dari harga live. 4 / "admin" → diteruskan ke admin. 5 → cara menautkan akun Support 24 jam.
 *  5. Pertanyaan bebas → Claude (fakta harga live + tabel "Bandingkan paket"), keluaran JSON: balasan +
 *     data kualifikasi (nama outlet, kota, jumlah unit, billing sekarang, nama kontak) yang mengisi kolom
 *     lead yang masih kosong + suhu (hot/warm/cold). Minat daftar/demo/minta orang → admin diberi tahu.
 *  6. STOP / "tidak tertarik" → status Tidak Tertarik, bot berhenti.
 * AI tidak tersedia / kuota harian habis / JSON rusak → menu tetap. Semua balasan bot dicatat di lead.
 * Bila N8N_WEBHOOK_URL diisi, langkah 4–5 diputuskan workflow n8n self-host (lib/leads/n8n-bridge*.ts,
 * deploy/n8n/); n8n gagal/lambat → otomatis kembali ke langkah 4–5 bawaan di atas.
 */
import { desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { platformLeadActivities, platformLeads } from "@/db/schema";
import { AI_CHATBOT_MODEL, aiConfigured, createMessage, textOf } from "@/lib/ai/models";
import { TRIAL_DAYS } from "@/lib/subscription/config";
import { listCatalogPlans } from "@/lib/subscription/plan-catalog";
import { ANNUAL_MONTHS_GRANTED, DEFAULT_PRICING, minUnitsOf, planTierOf } from "@/lib/subscription/pricing";
import { SITE_URL } from "@/lib/site-config";
import { DASHBOARD_URL, notifyOnCall, recordBotError } from "@/lib/telegram/support-service";
import { isAcknowledgement, isFollowUpNudge, toWhatsAppText } from "@/lib/whatsapp-support/rules";
import { waText } from "@/lib/whatsapp-support/text";
import { logAiMessage } from "./ai-conversations";
import { activeSalesAnswers } from "./answer-bank";
import { CONSENT_NO_TAG, CONSENT_YES_TAG, latestConsent } from "@/lib/nurture/rules";
import { askN8n, N8N_URL } from "./n8n-bridge";
import { buildN8nPayload } from "./n8n-bridge-rules";
import { addLeadActivity } from "./service";
import { leadsForPhone, recordInbound } from "./wa-bot";
import { startOfTodayWibIso } from "./wa-bot-rules";
import {
  advanceInstall,
  installActive,
  installLangOf,
  installReminder,
  isInstallRequest,
  latestInstallState,
  serializeInstallState,
  startInstall,
  type InstallMove,
  type InstallState,
} from "./wa-install-rules";
import {
  BOT_REPLY_PREFIX,
  botMayReply,
  botSwitchedOff,
  conversationTurns,
  countryOfPhone,
  guessLang,
  HANDOFF_NOTE,
  handoffNotice,
  handoffNotifyDue,
  isGreetingOrPrefill,
  isOptOut,
  lastBotOffersMenu,
  MENU_FRESH_MS,
  leadPatchFrom,
  localPhone,
  MARKETING_BOT_NAME,
  marketingSystemPrompt,
  menuReply,
  mkText,
  factVars,
  outletNameFromPrefill,
  parseMarketingAi,
  parseMenuChoice,
  parseOnOff,
  parsePositiveInt,
  placeholderLeadName,
  wantsHuman,
  type LeadActivityLite,
  type MarketingExtracted,
  type MarketingFacts,
  type MarketingIntent,
  type MarketingLang,
  type MenuChoice,
} from "./wa-marketing-rules";

export interface MarketingSender {
  send(text: string): Promise<string | null>;
  typing?(): Promise<void>;
}

export interface MarketingIncoming {
  phone: string;
  text: string;
  msgId: string;
  pushName: string | null;
  mediaOnly: boolean;
}

/** Env (dibaca saat modul dimuat oleh proses bot). */
export const MARKETING_ON = parseOnOff(process.env.WA_MARKETING, true);
// Admin membalas manual → bot diam untuk pesan bebas selama sekian jam (menu angka tetap dijawab).
// Dulu 24 jam: satu sapaan admin membuat prospek yang memilih "1"/"2" tidak dijawab seharian.
const TAKEOVER_HOURS = parsePositiveInt(process.env.WA_MARKETING_TAKEOVER_HOURS, 2, 24 * 30);
const AI_DAILY_LIMIT = parsePositiveInt(process.env.WA_MARKETING_AI_DAILY, 400);
const NOTIFY_NEW = parseOnOff(process.env.WA_MARKETING_NOTIFY_NEW, true);
const MARKETING_MODEL = process.env.WA_MARKETING_MODEL || AI_CHATBOT_MODEL;

const BOT_REF = { sub: null, name: MARKETING_BOT_NAME };
const LEADS_URL = `${DASHBOARD_URL}/platform-admin/leads`;
const SUPPORT_LINK_URL = `${DASHBOARD_URL}/dashboard/chat`;

/** Menu angka terakhir per nomor (memori proses) — supaya "5" sebagai jumlah unit tidak dibaca sebagai menu. */
const menuShownAt = new Map<string, number>();
/** Dedup pesan yang dikirim ulang WhatsApp. */
const seen = new Set<string>();
let aiDay = "";
let aiUsedToday = 0;

function markSeen(id: string): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  if (seen.size > 3000) seen.delete(seen.values().next().value as string);
  return true;
}

function takeAiQuota(): boolean {
  const day = startOfTodayWibIso();
  if (day !== aiDay) {
    aiDay = day;
    aiUsedToday = 0;
  }
  if (aiUsedToday >= AI_DAILY_LIMIT) return false;
  aiUsedToday++;
  return true;
}

/* ------------------------------------------------------------------ harga live ------------------------------------------------------------------ */

let factsCache: { at: number; facts: MarketingFacts } | null = null;

/** Harga live (cache 10 menit) + Answer Bank penjualan (cache 2 menit, supaya jawaban baru cepat terpakai). */
export async function loadMarketingFacts(): Promise<MarketingFacts> {
  const [facts, answers] = await Promise.all([loadPriceFacts(), activeSalesAnswers()]);
  return { ...facts, answers };
}

async function loadPriceFacts(): Promise<MarketingFacts> {
  if (factsCache && Date.now() - factsCache.at < 10 * 60_000) return factsCache.facts;
  const facts: MarketingFacts = {
    starterPerUnit: DEFAULT_PRICING.starterPerUnit,
    starterMinUnits: DEFAULT_PRICING.starterMinUnits,
    proFlat: DEFAULT_PRICING.proFlat,
    multiDiscountPct: DEFAULT_PRICING.multiOutletDiscountPct,
    annualMonthsCharged: DEFAULT_PRICING.annualMonthsCharged,
    annualMonthsGranted: ANNUAL_MONTHS_GRANTED,
    aiAddonMonthly: DEFAULT_PRICING.aiAddonMonthly,
    trialDays: TRIAL_DAYS,
    siteUrl: SITE_URL,
  };
  try {
    const plans = await listCatalogPlans();
    const starter = plans.find((p) => planTierOf(p) === "starter");
    const pro = plans.find((p) => planTierOf(p) === "pro");
    if (starter) {
      facts.starterPerUnit = starter.priceCurrent;
      facts.starterMinUnits = minUnitsOf(starter);
      if (starter.aiAddonPriceMonthly) facts.aiAddonMonthly = starter.aiAddonPriceMonthly;
      if (starter.annualMonthsCharged) facts.annualMonthsCharged = starter.annualMonthsCharged;
    }
    if (pro) {
      facts.proFlat = pro.priceCurrent;
      if (pro.multiOutletDiscountPct != null) facts.multiDiscountPct = pro.multiOutletDiscountPct;
    }
  } catch (err) {
    console.error("Bot marketing: gagal membaca harga paket, memakai harga bawaan:", err instanceof Error ? err.message : err);
  }
  factsCache = { at: Date.now(), facts };
  return facts;
}

/* ------------------------------------------------------------------ lead ------------------------------------------------------------------ */

type LeadRow = Awaited<ReturnType<typeof leadsForPhone>>[number];

async function recentActivities(leadId: string): Promise<LeadActivityLite[]> {
  const rows = await db
    .select({
      type: platformLeadActivities.type,
      content: platformLeadActivities.content,
      createdBy: platformLeadActivities.createdBy,
      createdByName: platformLeadActivities.createdByName,
      createdAt: platformLeadActivities.createdAt,
    })
    .from(platformLeadActivities)
    .where(eq(platformLeadActivities.leadId, leadId))
    .orderBy(desc(platformLeadActivities.createdAt))
    .limit(80);
  return rows.reverse();
}

async function createWhatsappLead(msg: MarketingIncoming): Promise<LeadRow> {
  const outletName = outletNameFromPrefill(msg.text);
  const now = new Date().toISOString();
  const [row] = await db
    .insert(platformLeads)
    .values({
      source: "whatsapp",
      name: outletName ?? placeholderLeadName(msg.pushName, msg.phone),
      contactName: msg.pushName?.trim().slice(0, 60) || null,
      phone: localPhone(msg.phone),
      waNumber: msg.phone,
      status: "baru",
      temperature: "warm",
      category: "Rental PS",
      notes: `Chat masuk sendiri ke WhatsApp NEXBILL (dibuat otomatis oleh bot marketing).${countryOfPhone(msg.phone).code === "ID" ? "" : ` Negara nomor: ${countryOfPhone(msg.phone).flag} ${countryOfPhone(msg.phone).name}.`}`,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await addLeadActivity(row.id, "status", "Lead baru dari chat WhatsApp masuk (bot marketing)", BOT_REF);
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    name: row.name,
    city: row.city,
    unitCount: row.unitCount,
    currentBilling: row.currentBilling,
    contactName: row.contactName,
    temperature: row.temperature,
    updatedAt: row.updatedAt,
  };
}

async function patchLead(id: string, patch: Partial<typeof platformLeads.$inferInsert>) {
  if (Object.keys(patch).length === 0) return;
  await db.update(platformLeads).set({ ...patch, updatedAt: new Date().toISOString() }).where(eq(platformLeads.id, id));
}

/* ------------------------------------------------------------------ kirim ------------------------------------------------------------------ */

async function reply(out: MarketingSender, lead: LeadRow, text: string, opts: { menu?: boolean; phone: string }) {
  const body = toWhatsAppText(text);
  await out.send(body);
  if (opts.menu) menuShownAt.set(opts.phone, Date.now());
  else menuShownAt.delete(opts.phone);
  await addLeadActivity(lead.id, "whatsapp", `${BOT_REPLY_PREFIX}${body}`, BOT_REF);
  await logAiMessage({ phone: opts.phone, leadId: lead.id, role: "assistant", content: body, agentName: "bot" });
  await patchLead(lead.id, { lastContactedAt: new Date().toISOString() });
}

async function handoff(lead: LeadRow, phone: string, reason: string, lastMessage: string, activities: LeadActivityLite[]) {
  await patchLead(lead.id, { temperature: "hot", nextAction: `Balas chat WhatsApp prospek — ${reason}`, inboundUnread: true });
  if (!handoffNotifyDue(activities, new Date())) return;
  await addLeadActivity(lead.id, "status", `${HANDOFF_NOTE}: ${reason}`, BOT_REF);
  await notifyOnCall(handoffNotice({ leadName: lead.name, phone628: phone, reason, lastMessage, adminUrl: LEADS_URL })).catch(() => 0);
}

async function optOut(out: MarketingSender, lead: LeadRow, phone: string, lang: MarketingLang) {
  await reply(out, lead, mkText(lang, "optOut"), { phone });
  await patchLead(lead.id, { status: "tidak_tertarik", temperature: "cold", nextAction: null });
  await addLeadActivity(lead.id, "status", `${lead.status === "baru" ? "Baru" : lead.status} → Tidak Tertarik (prospek minta berhenti dihubungi)`, BOT_REF);
}

async function customerNotice(out: MarketingSender, lead: LeadRow, phone: string, lang: MarketingLang) {
  await reply(out, lead, waText(lang, "notLinked", { url: SUPPORT_LINK_URL }), { phone });
  await addLeadActivity(lead.id, "catatan", "Mengaku sudah pelanggan NEXBILL — diberi cara menautkan WhatsApp ke Support 24 jam. Cek apakah lead ini perlu ditutup.", BOT_REF);
}

/* ------------------------------------------------------------------ AI ------------------------------------------------------------------ */

const HOT_REASON: Partial<Record<MarketingIntent, string>> = {
  subscribe: "berminat berlangganan",
  demo: "minta demo",
  human: "minta bicara dengan admin",
};

async function aiReply(out: MarketingSender, lead: LeadRow, msg: MarketingIncoming, lang: MarketingLang, activities: LeadActivityLite[], facts: MarketingFacts): Promise<boolean> {
  if (!aiConfigured() || !takeAiQuota()) return false;
  const turns = conversationTurns(activities);
  if (!turns.length) return false;
  void out.typing?.();
  let parsed: ReturnType<typeof parseMarketingAi> = null;
  try {
    const res = await createMessage({
      model: MARKETING_MODEL,
      max_tokens: 700,
      system: [
        { type: "text", text: marketingSystemPrompt(facts), cache_control: { type: "ephemeral" } },
        {
          type: "text",
          text: `Data lead saat ini: nama="${lead.name}", kota=${lead.city ?? "?"}, unit=${lead.unitCount ?? "?"}, billing sekarang=${lead.currentBilling ?? "?"}, kontak=${lead.contactName ?? "?"}. Negara nomor WhatsApp: ${countryOfPhone(msg.phone).name}. Bahasa pelanggan kemungkinan: ${lang} — balas dalam bahasa itu kecuali pelanggan jelas memakai bahasa lain.`,
        },
      ],
      messages: turns,
    });
    const raw = textOf(res);
    parsed = parseMarketingAi(raw);
    // Dulu balasan yang formatnya rusak gagal TANPA jejak — sekarang tercatat supaya penyebabnya terlihat.
    if (!parsed) await recordBotError("bot marketing WhatsApp · balasan AI tidak terbaca", new Error(`${res.stop_reason}: ${raw.slice(0, 300)}`)).catch(() => undefined);
  } catch (err) {
    await recordBotError("bot marketing WhatsApp", err).catch(() => undefined);
    return false;
  }
  if (!parsed) return false;
  await applyBrainResult(out, lead, msg, lang, activities, { ...parsed, menu: false });
  return true;
}

/** Terapkan keputusan "otak" (AI bawaan atau workflow n8n): isi lead, aksi intent, balas, kabari admin. */
async function applyBrainResult(
  out: MarketingSender,
  lead: LeadRow,
  msg: MarketingIncoming,
  lang: MarketingLang,
  activities: LeadActivityLite[],
  r: { reply: string | null; intent: MarketingIntent; handoff: boolean; menu: boolean; extracted: MarketingExtracted; unknownQuestion?: string | null; followUpConsent?: boolean | null }
) {
  const patch = leadPatchFrom(lead, r.extracted, r.intent);
  await patchLead(lead.id, patch);
  Object.assign(lead, patch);

  // Izin dikabari lagi: disimpan beserta kalimat prospeknya sebagai bukti, sekali per perubahan jawaban.
  if (typeof r.followUpConsent === "boolean" && latestConsent(activities)?.ok !== r.followUpConsent) {
    const quote = msg.text.replace(/\s+/g, " ").trim().slice(0, 200);
    const note = r.followUpConsent ? `${CONSENT_YES_TAG} — Prospek setuju dikabari lagi lewat WhatsApp. Pesannya: "${quote}"` : `${CONSENT_NO_TAG} — Prospek tidak mau dikabari lagi. Pesannya: "${quote}"`;
    await addLeadActivity(lead.id, "catatan", note, BOT_REF).catch(() => undefined);
  }

  // Knowledge Gap Collector: pertanyaan yang tak bisa dijawab bot dari fakta resmi dicatat ke lead
  // (tag #knowledge-gap) supaya admin bisa melengkapi jawaban & memperkaya knowledge base — bukan
  // dibiarkan hilang. Bot sudah handoff=true untuk kasus ini, jadi admin tetap membalas prospeknya.
  if (r.unknownQuestion) {
    await addLeadActivity(lead.id, "catatan", `#knowledge-gap — Pertanyaan belum terjawab bot: "${r.unknownQuestion}"`, BOT_REF).catch(() => undefined);
  }

  if (r.intent === "stop") {
    await optOut(out, lead, msg.phone, lang);
    return;
  }
  if (r.intent === "support") {
    await customerNotice(out, lead, msg.phone, lang);
    return;
  }
  if (r.reply) await reply(out, lead, r.reply, { phone: msg.phone, menu: r.menu });
  const reason = HOT_REASON[r.intent] ?? (r.handoff ? "pertanyaan perlu dijawab admin" : null);
  if (reason) await handoff(lead, msg.phone, reason, msg.text, activities);
}

/**
 * Otak n8n (bila N8N_WEBHOOK_URL diisi). true = n8n sudah memutuskan (termasuk memilih diam);
 * false = n8n tidak dipakai / gagal → pemanggil lanjut dengan otak bawaan.
 */
async function n8nReply(
  out: MarketingSender,
  lead: LeadRow,
  msg: MarketingIncoming,
  ctx: { lang: MarketingLang; isNew: boolean; activities: LeadActivityLite[]; facts: MarketingFacts; menuChoice: MenuChoice | null }
): Promise<boolean> {
  if (!N8N_URL) return false;
  // Sapaan ulang setelah menu baru saja ditampilkan: workflow n8n selalu membalas sambutan penuh, jadi
  // diserahkan ke otak bawaan yang menanyakan kebutuhannya (obrolan tidak balik ke awal).
  if (isGreetingOrPrefill(msg.text) && lastBotOffersMenu(ctx.activities, new Date())) return false;
  void out.typing?.();
  const payload = buildN8nPayload({
    msg: { id: msg.msgId, text: msg.text.trim(), mediaOnly: msg.mediaOnly, phone: msg.phone, pushName: msg.pushName },
    lang: ctx.lang,
    isGreeting: isGreetingOrPrefill(msg.text),
    menuChoice: ctx.menuChoice,
    lead: {
      id: lead.id,
      isNew: ctx.isNew,
      name: lead.name,
      status: lead.status,
      temperature: lead.temperature,
      city: lead.city,
      unitCount: lead.unitCount,
      currentBilling: lead.currentBilling,
      contactName: lead.contactName,
    },
    history: conversationTurns(ctx.activities),
    facts: ctx.facts,
    adminUrl: LEADS_URL,
    model: MARKETING_MODEL,
    now: new Date(),
  });
  const r = await askN8n(payload);
  if (!r) return false;
  if (ctx.menuChoice === "trial") await patchLead(lead.id, { temperature: "hot", nextAction: "Cek apakah prospek sudah daftar trial" });
  await applyBrainResult(out, lead, msg, ctx.lang, ctx.activities, r);
  return true;
}

/* ------------------------------------------------------------------ panduan instalasi ------------------------------------------------------------------ */

/** Batas balasan panduan per jam (lebih longgar dari menu: satu langkah = satu pesan). */
const INSTALL_MAX_REPLIES_PER_HOUR = 40;

/**
 * Panduan boleh berjalan di status apa pun selain "tidak tertarik"/"tutup" — justru dipakai prospek
 * yang sudah daftar trial — dan tidak boleh bila bot dimatikan untuk lead ini atau chat dibanjiri.
 */
function installMayReply(lead: LeadRow, activities: LeadActivityLite[], now: Date): boolean {
  if (lead.source !== "whatsapp" || lead.status === "tidak_tertarik" || lead.status === "tutup") return false;
  if (botSwitchedOff(activities)) return false;
  const hour = now.getTime() - 3600_000;
  return activities.filter((a) => a.createdByName === MARKETING_BOT_NAME && a.type === "whatsapp" && Date.parse(a.createdAt) >= hour).length < INSTALL_MAX_REPLIES_PER_HOUR;
}

async function applyInstallMove(out: MarketingSender, lead: LeadRow, msg: MarketingIncoming, move: InstallMove, installLang: "id" | "en") {
  for (const m of move.messages) await reply(out, lead, m, { phone: msg.phone });
  if (move.state) await saveInstallState(lead, move.state, installLang);
  if (move.handoff) {
    await patchLead(lead.id, { temperature: "hot", nextAction: `Bantu panduan instalasi — ${move.handoff}`, inboundUnread: true });
    await addLeadActivity(lead.id, "status", `${HANDOFF_NOTE}: ${move.handoff}`, BOT_REF);
    await notifyOnCall(handoffNotice({ leadName: lead.name, phone628: msg.phone, reason: move.handoff, lastMessage: msg.text, adminUrl: LEADS_URL })).catch(() => 0);
  }
  if (move.finished) {
    await patchLead(lead.id, { temperature: "hot", nextAction: "Prospek menyelesaikan panduan instalasi — follow up berlangganan" });
    await notifyOnCall(`✅ Prospek menyelesaikan panduan instalasi — ${lead.name} (${localPhone(msg.phone)})\n${LEADS_URL}`).catch(() => 0);
  }
}

async function saveInstallState(lead: LeadRow, state: InstallState, installLang: "id" | "en") {
  await addLeadActivity(lead.id, "catatan", serializeInstallState(state, installLang), BOT_REF);
  if (state.stage === "step") await patchLead(lead.id, { temperature: "hot", nextAction: `Panduan instalasi: langkah ${state.step + 1} — pantau, bantu bila macet` });
}

/**
 * Panduan instalasi bertahap (wa-install-rules.ts). Dijalankan SEBELUM menu angka & AI: selama
 * panduan berjalan, "1"/"2"/"3"/"0" adalah jawaban panduan, bukan pilihan menu harga/fitur.
 * Mengembalikan "handled" bila pesan sudah dijawab panduan; "reminder" berisi pengingat untuk
 * ditempel setelah jawaban AI bila pelanggan bertanya hal lain di tengah langkah.
 */
async function handleInstallGuide(
  out: MarketingSender,
  lead: LeadRow,
  msg: MarketingIncoming,
  ctx: { text: string; lang: MarketingLang; activities: LeadActivityLite[]; now: Date; menuChoice: MenuChoice | null; trialDays: number }
): Promise<{ handled: boolean; reminder: string | null }> {
  const state = latestInstallState(ctx.activities);
  const active = installActive(state, ctx.now);
  const wantsGuide = ctx.menuChoice === "install" || isInstallRequest(ctx.text);
  if (!active && !wantsGuide) return { handled: false, reminder: null };
  if (!installMayReply(lead, ctx.activities, ctx.now)) return { handled: active, reminder: null };
  const il = installLangOf(ctx.lang);

  let move: InstallMove | null = null;
  if (active && state) {
    move = advanceInstall(state, ctx.text, il, ctx.now, ctx.trialDays);
    // Minta panduan lagi saat sedang berjalan → kirim ulang langkah sekarang / lanjutkan yang dijeda.
    if (!move && wantsGuide) move = advanceInstall(state, state.stage === "paused" ? "lanjut" : "ulang", il, ctx.now, ctx.trialDays) ?? startInstall(il, ctx.now);
  } else if (wantsGuide) {
    move = startInstall(il, ctx.now);
  }
  if (!move) return { handled: false, reminder: active && state ? installReminder(state, il) : null };
  await applyInstallMove(out, lead, msg, move, il);
  return { handled: true, reminder: null };
}

/* ------------------------------------------------------------------ pintu masuk ------------------------------------------------------------------ */

/**
 * Proses satu pesan dari nomor yang bukan staf outlet tertaut.
 * "skip" = bukan urusan bot marketing (nomor lead outbound) — pemanggil mencatat seperti biasa.
 */
export async function handleWaMarketingMessage(msg: MarketingIncoming, out: MarketingSender): Promise<"handled" | "skip"> {
  if (!MARKETING_ON) return "skip";
  const text = msg.text.trim();
  if (!text && !msg.mediaOnly) return "handled";
  if (!markSeen(msg.msgId)) return "handled";

  const known = await leadsForPhone(msg.phone);
  if (known.length && !known.some((l) => l.source === "whatsapp")) return "skip";

  let lead = known.filter((l) => l.source === "whatsapp").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const isNew = !lead;
  if (!lead) lead = await createWhatsappLead(msg);
  await recordInbound(msg.phone, text || "[media]");
  await logAiMessage({ phone: msg.phone, leadId: lead.id, role: "user", content: text || "[media]" });
  if (isNew && NOTIFY_NEW) {
    const country = countryOfPhone(msg.phone);
    const from = country.code === "ID" ? "" : ` ${country.flag} ${country.name}`;
    await notifyOnCall(`🆕 Prospek baru chat WhatsApp${from} — ${lead.name} (${localPhone(msg.phone)})\n${text.slice(0, 200)}\n${LEADS_URL}`).catch(() => 0);
  }

  const activities = await recentActivities(lead.id);
  // Menu angka: berlaku bila balasan bot terakhir (riwayat lead) menawarkan menu — tahan restart proses
  // bot — atau menu ditampilkan proses ini dalam 1 jam terakhir.
  const now = new Date();
  const menuFresh = lastBotOffersMenu(activities, now) || now.getTime() - (menuShownAt.get(msg.phone) ?? 0) < MENU_FRESH_MS;
  const choice = menuFresh ? parseMenuChoice(text) : null;

  // Panduan instalasi bertahap: didahulukan dari menu & AI (lihat handleInstallGuide).
  const userTextEarly = activities.filter((a) => a.type === "whatsapp" && a.content.startsWith("↩")).map((a) => a.content).join(" ");
  const langEarly = guessLang(text, guessLang(userTextEarly, countryOfPhone(msg.phone).lang));
  let installNudge: string | null = null;
  if (!msg.mediaOnly && !isOptOut(text)) {
    try {
      const g = await handleInstallGuide(out, lead, msg, { text, lang: langEarly, activities, now, menuChoice: choice, trialDays: TRIAL_DAYS });
      if (g.handled) return "handled";
      installNudge = g.reminder;
    } catch (err) {
      await recordBotError("panduan instalasi WhatsApp", err).catch(() => undefined);
    }
  }
  // Menu angka & "mau bicara dengan admin" selalu ditanggapi, walau admin sempat membalas manual.
  const may = botMayReply({ source: lead.source, status: lead.status, activities, now, takeoverHours: TAKEOVER_HOURS, menuChoice: !!choice || wantsHuman(text) });
  if (!may.ok) return "handled";

  const userText = activities.filter((a) => a.type === "whatsapp" && a.content.startsWith("↩")).map((a) => a.content).join(" ");
  // Bahasa: pesan ini → riwayat chat → negara nomor WhatsApp (+65 Singapura → English, +60 → Melayu, …).
  // Dulu jatuh ke Bahasa Indonesia, jadi calon pelanggan luar negeri yang membalas "1" dijawab Bahasa Indonesia.
  const lang = guessLang(text, guessLang(userText, countryOfPhone(msg.phone).lang));
  const facts = await loadMarketingFacts();

  try {
    if (isOptOut(text)) {
      await optOut(out, lead, msg.phone, lang);
      return "handled";
    }
    // Workflow n8n (self-host) memutuskan balasan bila dipasang; gagal → lanjut otak bawaan di bawah.
    if (await n8nReply(out, lead, msg, { lang, isNew, activities, facts, menuChoice: choice })) return "handled";
    if (msg.mediaOnly) {
      await reply(out, lead, mkText(lang, "mediaOnly"), { phone: msg.phone, menu: true });
      return "handled";
    }
    if (choice === "human" || wantsHuman(text)) {
      await reply(out, lead, mkText(lang, "handoff"), { phone: msg.phone });
      await handoff(lead, msg.phone, "minta bicara dengan admin", text, activities);
      return "handled";
    }
    if (choice === "customer") {
      await customerNotice(out, lead, msg.phone, lang);
      return "handled";
    }
    if (choice && choice !== "install") {
      await reply(out, lead, menuReply(choice, lang, facts), { phone: msg.phone, menu: true });
      if (choice === "trial") await patchLead(lead.id, { temperature: "hot", nextAction: "Cek apakah prospek sudah daftar trial" });
      return "handled";
    }
    if (isGreetingOrPrefill(text)) {
      // Sudah disambut dalam 1 jam terakhir → jangan kirim menu yang sama lagi; tanya kebutuhannya.
      const key = lastBotOffersMenu(activities, now) ? "clarify" : "welcome";
      await reply(out, lead, mkText(lang, key, factVars(facts, lang)), { phone: msg.phone, menu: key === "welcome" });
      return "handled";
    }
    // "ok", "siap", "sudah daftar/login" — dijawab hangat tanpa AI; yang sudah daftar langsung dipandu setup.
    if (isAcknowledgement(text)) {
      const registered = /\b(daftar|register|registered|registrasi|terdaftar|login|logged|masuk|akun|account|signed)\b/i.test(text);
      await reply(out, lead, mkText(lang, registered ? "ackRegistered" : "ack", factVars(facts, lang)), { phone: msg.phone, menu: !registered });
      if (registered) await patchLead(lead.id, { temperature: "hot", nextAction: "Prospek bilang sudah daftar — cek akun trial & bantu setup" });
      return "handled";
    }
    if (await aiReply(out, lead, msg, lang, activities, facts)) {
      // Bertanya hal lain di tengah panduan → ingatkan posisi langkahnya.
      if (installNudge) await reply(out, lead, installNudge, { phone: msg.phone });
      return "handled";
    }
    // Cadangan saat AI tidak tersedia/gagal. JANGAN mengulang SAMBUTAN di tengah percakapan — itu
    // membuat obrolan terasa "terputus"/balik ke awal (laporan pemilik 2026-12-29: prospek sudah
    // menjawab kota lalu minta estimasi, tapi bot malah mengirim menu sambutan lagi). Sambutan + menu
    // hanya untuk KONTAK PERTAMA; setelah itu percakapan harus terus mengalir.
    if (isNew) {
      const fallback = isFollowUpNudge(text) || lastBotOffersMenu(activities, now) ? "clarify" : "welcome";
      await reply(out, lead, mkText(lang, fallback, factVars(facts, lang)), { phone: msg.phone, menu: fallback === "welcome" });
    } else {
      // Percakapan sudah berjalan: pertanyaan nyata yang tak sempat dijawab AI diteruskan ke admin
      // (tanpa dead-end) agar prospek tetap dapat jawaban; selain itu ajak lanjut cerita kebutuhannya.
      const realQuestion = /\?/.test(text) || text.trim().split(/\s+/).length >= 3;
      if (realQuestion) {
        await reply(out, lead, mkText(lang, "handoff"), { phone: msg.phone });
        await handoff(lead, msg.phone, "pertanyaan perlu dijawab admin (AI sedang tidak tersedia)", text, activities);
      } else {
        await reply(out, lead, mkText(lang, "clarify", factVars(facts, lang)), { phone: msg.phone });
      }
    }
  } catch (err) {
    await recordBotError("bot marketing WhatsApp", err).catch(() => undefined);
  }
  return "handled";
}
