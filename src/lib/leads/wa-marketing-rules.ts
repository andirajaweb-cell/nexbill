/**
 * Chatbot WhatsApp Marketing (CRM) — aturan murni (tanpa DB/AI), diuji di wa-marketing-rules.test.ts.
 * Dipakai src/lib/leads/wa-marketing.ts yang dijalankan proses bot (scripts/whatsapp-bot.mts).
 *
 * Siapa yang dibalas bot marketing (2026-11-22):
 *  - Nomor BARU yang chat ke WhatsApp NEXBILL (mis. dari tombol "Chat Admin" di nexbill.id) → lead
 *    baru sumber "whatsapp" dibuat otomatis, bot menjawab harga/fitur/trial & menggali kualifikasi.
 *  - Lead sumber "whatsapp" selama statusnya baru / dihubungi / follow_up, TIDAK sedang ditangani admin
 *    (ada sentuhan admin dalam WA_MARKETING_TAKEOVER_HOURS jam), dan tidak dimatikan dengan catatan #bot-off.
 *  - Lead hasil Google Maps / input manual TETAP tidak dibalas otomatis (keputusan lama: lead CRM outbound
 *    ditangani manusia) — balasannya hanya dicatat.
 *  - Staf outlet yang nomornya tertaut tetap ke Support 24 jam (lib/whatsapp-support), tidak lewat sini.
 */
import { FOLLOW_UP_NAME } from "@/lib/nurture/rules";
import { salesAnswerLines, type SalesAnswer } from "./answer-bank-rules";
import { resolvePlanMatrix } from "@/lib/subscription/plan-matrix";

export const MARKETING_BOT_NAME = "Bot Marketing WA";
/** Pesan yang diketik admin langsung dari HP/WhatsApp Web nomor bot (fromMe, bukan kiriman bot). */
export const ADMIN_PHONE_NAME = "Admin (HP WhatsApp)";
export const INBOUND_PREFIX = "↩ Balasan WhatsApp: ";
export const BOT_REPLY_PREFIX = "🤖 Bot marketing: ";
export const ADMIN_PHONE_PREFIX = "✍ Dibalas admin dari HP: ";
export const HANDOFF_NOTE = "🔔 Diteruskan ke admin";
export const PLACEHOLDER_NAME_PREFIX = "Prospek WA";
export const BOT_OFF_TAG = "#bot-off";
export const BOT_ON_TAG = "#bot-on";

export const BOT_REPLY_STATUSES = ["baru", "dihubungi", "follow_up"] as const;
export const MAX_BOT_REPLIES_PER_HOUR = 12;
export const MAX_INBOUND_PER_10_MIN = 10;
export const HANDOFF_NOTIFY_COOLDOWN_HOURS = 6;
export const HISTORY_TURNS = 14;

export type MarketingLang = "id" | "en" | "ms" | "th" | "vi" | "fil";
export const MARKETING_LANGS: MarketingLang[] = ["id", "en", "ms", "th", "vi", "fil"];

export type MarketingIntent = "subscribe" | "demo" | "question" | "human" | "support" | "stop" | "other";
const INTENTS: MarketingIntent[] = ["subscribe", "demo", "question", "human", "support", "stop", "other"];

export interface LeadActivityLite {
  type: string;
  content: string;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
}

/* ------------------------------------------------------------------ env ------------------------------------------------------------------ */

export function parseOnOff(v: string | undefined, fallback: boolean): boolean {
  const s = (v ?? "").trim().toLowerCase();
  if (!s) return fallback;
  return !["off", "0", "false", "no", "mati"].includes(s);
}

export function parsePositiveInt(v: string | undefined, fallback: number, max = 100_000): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
}

/* ------------------------------------------------------------------ bahasa & teks masuk ------------------------------------------------------------------ */

/*
 * Deteksi bahasa berbasis skor (2026-12): dulu satu kata Indonesia saja ("bisa", "kak") atau tidak adanya
 * kata Inggris yang dikenal ("Can you tell me about the features?") membuat calon pelanggan luar negeri
 * dibalas dalam Bahasa Indonesia. Sekarang tiap bahasa diberi skor: penanda khas bobot 3, kata umum bobot 1.
 * Thai & Vietnam dikenali dari hurufnya. Hasil ragu → bahasa riwayat chat → bahasa negara nomor WhatsApp.
 */
const LANG_WORDS: Record<"id" | "ms" | "fil" | "en", { strong: string[]; weak: string[] }> = {
  id: {
    strong: "gimana nggak ngga gak enggak kak kakak dong banget aja udah sih kok mas mbak bang gan min rupiah ribu berlangganan kayak pengen pingin gmn bgmn".split(" "),
    weak: "saya ingin mau harga halo bagaimana berapa bisa tidak apa ada untuk dengan yang dan ini itu sudah belum aku kami kita boleh tolong ya nya kah jualan rental usaha".split(" "),
  },
  ms: {
    strong: "mahu melanggan sembang helo nak tak awak kedai ringgit macam bila-bila kenapa percuma pakej cawangan".split(" "),
    weak: "saya ingin harga berapa boleh tidak apa ada untuk dengan yang dan ini itu sudah belum kami kita terima kasih".split(" "),
  },
  fil: {
    strong: "gusto po ako ng salamat magkano paano kayo namin natin pwede puwede ba opo hindi talaga mag-subscribe".split(" "),
    weak: "sa mga ang na lang naman".split(" "),
  },
  en: {
    strong: "hello hey would subscribe pricing price prices cost features feature interested information details please thanks thank looking english".split(" "),
    weak: "hi want like how much what can could do does is are trial free demo info plan plans system software my our shop store business we i'm i have has need for available support the and you your with about which when where".split(" "),
  },
};

export interface LangDetection {
  lang: MarketingLang;
  /** true = cukup yakin (skor tertinggi jelas di atas yang lain). */
  confident: boolean;
}

/** Skor bahasa dari teks. Pesan tanpa penanda (angka, emoji, "ok") → confident=false. */
export function detectLang(text: string): LangDetection {
  if (/[\u0E00-\u0E7F]/.test(text)) return { lang: "th", confident: true };
  const s = text.toLowerCase();
  if (/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/.test(s)) return { lang: "vi", confident: true };
  const words = s.replace(/[^\p{L}\p{N}'\s-]/gu, " ").split(/\s+/).filter(Boolean);
  const scores = (Object.keys(LANG_WORDS) as (keyof typeof LANG_WORDS)[]).map((l) => {
    const { strong, weak } = LANG_WORDS[l];
    let score = 0;
    for (const w of words) {
      if (strong.includes(w)) score += 3;
      else if (weak.includes(w)) score += 1;
    }
    if (l === "fil" && /\bmag-\w+/.test(s)) score += 2;
    if (l === "ms" && /\b(macam mana|boleh tak|terima kasih)\b/.test(s)) score += 2;
    if (l === "en" && /\b(how much|would like|free trial|tell me|do you)\b/.test(s)) score += 2;
    return { l, score };
  });
  // Seri antara Indonesia & Melayu (kata yang sama) → Indonesia (pasar utama).
  scores.sort((a, b) => b.score - a.score || (a.l === "id" ? -1 : b.l === "id" ? 1 : 0));
  const [best, second] = scores;
  if (best.score === 0) return { lang: "id", confident: false };
  return { lang: best.l, confident: best.score >= 2 && best.score > second.score };
}

/** Tebakan bahasa dari teks prospek; ragu → `fallback` (bahasa riwayat chat / negara nomor). */
export function guessLang(text: string, fallback: MarketingLang = "id"): MarketingLang {
  const d = detectLang(text);
  return d.confident ? d.lang : fallback;
}

export interface PhoneCountry {
  code: string;
  name: string;
  flag: string;
  lang: MarketingLang;
}

const COUNTRIES: [prefix: string, c: PhoneCountry][] = [
  ["62", { code: "ID", name: "Indonesia", flag: "🇮🇩", lang: "id" }],
  ["60", { code: "MY", name: "Malaysia", flag: "🇲🇾", lang: "ms" }],
  ["673", { code: "BN", name: "Brunei", flag: "🇧🇳", lang: "ms" }],
  ["65", { code: "SG", name: "Singapore", flag: "🇸🇬", lang: "en" }],
  ["66", { code: "TH", name: "Thailand", flag: "🇹🇭", lang: "th" }],
  ["84", { code: "VN", name: "Vietnam", flag: "🇻🇳", lang: "vi" }],
  ["63", { code: "PH", name: "Philippines", flag: "🇵🇭", lang: "en" }],
  ["670", { code: "TL", name: "Timor-Leste", flag: "🇹🇱", lang: "en" }],
  ["855", { code: "KH", name: "Cambodia", flag: "🇰🇭", lang: "en" }],
  ["856", { code: "LA", name: "Laos", flag: "🇱🇦", lang: "en" }],
  ["95", { code: "MM", name: "Myanmar", flag: "🇲🇲", lang: "en" }],
  ["91", { code: "IN", name: "India", flag: "🇮🇳", lang: "en" }],
  ["61", { code: "AU", name: "Australia", flag: "🇦🇺", lang: "en" }],
  ["44", { code: "GB", name: "United Kingdom", flag: "🇬🇧", lang: "en" }],
  ["1", { code: "US", name: "USA/Canada", flag: "🇺🇸", lang: "en" }],
];

/** Negara dari nomor WhatsApp (format 62…/65…). Nomor tak dikenal → negara lain, bahasa Inggris. */
export function countryOfPhone(phone: string): PhoneCountry {
  const digits = phone.replace(/\D/g, "");
  const hit = [...COUNTRIES].sort((a, b) => b[0].length - a[0].length).find(([p]) => digits.startsWith(p));
  return hit ? hit[1] : { code: "XX", name: "luar negeri", flag: "🌏", lang: "en" };
}

/** "… Nama outlet: Arena PS Jaya" (pesan isi-otomatis tombol WhatsApp di nexbill.id) → "Arena PS Jaya". */
export function outletNameFromPrefill(text: string): string | null {
  const m = text.match(/(?:nama outlet|outlet name|pangalan ng outlet|tên cửa hàng|ชื่อร้าน)\s*:\s*([^\n]+)/i);
  const name = m?.[1]?.trim().replace(/[.\s…]+$/, "") ?? "";
  if (name.length < 2 || /^\.+$/.test(name)) return null;
  return clamp(name, 80);
}

/**
 * Sapaan pembuka atau pesan isi-otomatis tombol WhatsApp situs (tanpa pertanyaan nyata) → cukup dibalas
 * sambutan + menu tetap (cepat, tanpa AI). Pesan yang berisi pertanyaan dijawab AI.
 */
export function isGreetingOrPrefill(text: string): boolean {
  const s = text.trim().toLowerCase();
  if (!s) return true;
  if (/(nama outlet|outlet name|pangalan ng outlet|tên cửa hàng|ชื่อร้าน)\s*:/i.test(s) && !/\?/.test(s.split(/:\s*/)[0])) return true;
  if (s.length > 40 || /\?/.test(s)) return false;
  return /^(halo+|hal+o|hai+|hi+|hello|helo|hey|p|pagi|siang|sore|malam|selamat (pagi|siang|sore|malam)|assalamu.?alaikum|permisi|min|admin|kak|gan|sawasdee|สวัสดี\S*|xin chào|kumusta|good (morning|afternoon|evening|day)|hiya|greetings|hello there|hi there)([ ,.!]+(admin|min|kak|nexbill|gan|sis|bro|ka|po|team|there|sir|madam))*[ ,.!🙏👋]*$/u.test(s);
}

export function isOptOut(text: string): boolean {
  const s = text.trim().toLowerCase();
  return /^(stop|berhenti|unsubscribe|unsub|hentikan|jangan (hubungi|kirim|chat)( saya)?( lagi)?|tidak tertarik|ga tertarik|gak tertarik|nggak tertarik|not interested)[.!\s]*$/.test(s);
}

/** Minta bicara dengan manusia. "Halo Admin NEXBILL" (pesan isi-otomatis) BUKAN permintaan manusia. */
export function wantsHuman(text: string): boolean {
  const s = text.trim().toLowerCase();
  if (/^(admin|tim|team|cs|human|manusia|sales|operator)[.!?\s]*$/.test(s)) return true;
  return /(bicara|ngobrol|chat|bicaranya|sambung(kan)?|hubungkan|minta)\s+(dengan|sama|ke)?\s*(admin|orang|manusia|cs|sales|tim)\b|telepon saya|telpon saya|hubungi saya|call me|(talk|speak|chat) (to|with) (a |an |the |your )?(real )?(human|person|admin|agent|someone|sales|team|staff|representative)|real person|customer service|contact (sales|admin|support)|not a bot|bukan bot/.test(s);
}

export type MenuChoice = "price" | "features" | "trial" | "human" | "customer" | "install";
const MENU_ORDER: MenuChoice[] = ["price", "features", "trial", "human", "customer", "install"];

export function parseMenuChoice(text: string): MenuChoice | null {
  const m = text.trim().match(/^([1-6])[.)]?$/);
  return m ? MENU_ORDER[Number(m[1]) - 1] : null;
}

/** Berapa lama menu angka bot masih berlaku untuk balasan "1"–"5". */
export const MENU_FRESH_MS = 60 * 60_000;

/**
 * Balasan bot TERAKHIR (dari riwayat lead, bukan memori proses) menawarkan menu angka? Menu sambutan
 * (daftar 1–5), jawaban harga/fitur/trial (💰/🎮/🚀), atau pesan "balas 4". Dibaca dari riwayat supaya
 * "1" tetap dijawab walau proses bot baru restart, dan walau admin sempat menyapa di antaranya
 * (dulu menu yang dipilih diam saja). Balasan bebas AI yang bertanya ("berapa unit?") TIDAK
 * dihitung, jadi "5" sebagai jumlah unit tidak terbaca sebagai menu.
 */
export function lastBotOffersMenu(activities: LeadActivityLite[], now: Date, freshMs = MENU_FRESH_MS): boolean {
  const bots = activities.filter((a) => a.type === "whatsapp" && a.content.startsWith(BOT_REPLY_PREFIX)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const last = bots[bots.length - 1];
  if (!last || now.getTime() - Date.parse(last.createdAt) > freshMs) return false;
  const body = last.content.slice(BOT_REPLY_PREFIX.length);
  const numbered = (body.match(/^\s*[1-6][ .)]/gm) ?? []).length;
  return numbered >= 3 || /^\s*(💰|🎮|🚀)/u.test(body) || /\b(balas|reply|i-reply|ตอบ|trả lời)\s+(angka\s+|nombor\s+|ang\s+)?[1-6]\b/i.test(body);
}

/* ------------------------------------------------------------------ siapa boleh dibalas ------------------------------------------------------------------ */

/** Sentuhan manusia (admin) — bukan bot, bukan balasan lead. */
export function isHumanTouch(a: LeadActivityLite): boolean {
  if (!["whatsapp", "telepon", "kunjungan", "demo"].includes(a.type)) return false;
  if (a.createdByName === ADMIN_PHONE_NAME) return true;
  return !!a.createdBy;
}

/** Catatan terakhir yang berisi #bot-off / #bot-on menentukan saklar manual per lead (tanpa migrasi). */
export function botSwitchedOff(activities: LeadActivityLite[]): boolean {
  const notes = activities
    .filter((a) => a.type === "catatan" && (a.content.toLowerCase().includes(BOT_OFF_TAG) || a.content.toLowerCase().includes(BOT_ON_TAG)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const last = notes[notes.length - 1];
  if (!last) return false;
  const c = last.content.toLowerCase();
  return c.lastIndexOf(BOT_OFF_TAG) > c.lastIndexOf(BOT_ON_TAG);
}

export type BotSkipReason = "not_whatsapp_lead" | "status" | "switched_off" | "human_active" | "rate_limited" | "flood";

export function botMayReply(input: {
  source: string;
  status: string;
  activities: LeadActivityLite[];
  now: Date;
  takeoverHours: number;
  /** Prospek memilih menu angka bot ("1"–"5") — tetap dijawab walau admin sempat menyapa di chat ini. */
  menuChoice?: boolean;
}): { ok: true } | { ok: false; reason: BotSkipReason } {
  if (input.source !== "whatsapp") return { ok: false, reason: "not_whatsapp_lead" };
  if (!(BOT_REPLY_STATUSES as readonly string[]).includes(input.status)) return { ok: false, reason: "status" };
  if (botSwitchedOff(input.activities)) return { ok: false, reason: "switched_off" };
  const since = input.now.getTime() - input.takeoverHours * 3600_000;
  if (!input.menuChoice && input.activities.some((a) => isHumanTouch(a) && Date.parse(a.createdAt) >= since)) return { ok: false, reason: "human_active" };
  const tenMin = input.now.getTime() - 10 * 60_000;
  const inbound = input.activities.filter((a) => a.type === "whatsapp" && a.content.startsWith(INBOUND_PREFIX) && Date.parse(a.createdAt) >= tenMin).length;
  if (inbound > MAX_INBOUND_PER_10_MIN) return { ok: false, reason: "flood" };
  const hour = input.now.getTime() - 3600_000;
  const replies = input.activities.filter((a) => a.createdByName === MARKETING_BOT_NAME && a.type === "whatsapp" && Date.parse(a.createdAt) >= hour).length;
  if (replies >= MAX_BOT_REPLIES_PER_HOUR) return { ok: false, reason: "rate_limited" };
  return { ok: true };
}

/** Admin perlu diberi tahu lagi? (sekali per HANDOFF_NOTIFY_COOLDOWN_HOURS per lead). */
export function handoffNotifyDue(activities: LeadActivityLite[], now: Date): boolean {
  const since = now.getTime() - HANDOFF_NOTIFY_COOLDOWN_HOURS * 3600_000;
  return !activities.some((a) => a.type === "status" && a.content.startsWith(HANDOFF_NOTE) && Date.parse(a.createdAt) >= since);
}

/* ------------------------------------------------------------------ riwayat → percakapan AI ------------------------------------------------------------------ */

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** Aktivitas WhatsApp lead (urut lama → baru) → giliran percakapan untuk Claude, selalu diawali & diakhiri "user". */
export function conversationTurns(activities: LeadActivityLite[], maxTurns = HISTORY_TURNS): ChatTurn[] {
  const sorted = [...activities].filter((a) => a.type === "whatsapp").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const turns: ChatTurn[] = [];
  for (const a of sorted) {
    let t: ChatTurn | null = null;
    if (a.content.startsWith(INBOUND_PREFIX)) t = { role: "user", content: a.content.slice(INBOUND_PREFIX.length) };
    else if (a.content.startsWith(BOT_REPLY_PREFIX)) t = { role: "assistant", content: a.content.slice(BOT_REPLY_PREFIX.length) };
    else if (a.content.startsWith(ADMIN_PHONE_PREFIX)) t = { role: "assistant", content: `(admin) ${a.content.slice(ADMIN_PHONE_PREFIX.length)}` };
    else if (a.createdByName === FOLLOW_UP_NAME) t = { role: "assistant", content: a.content };
    else if (a.createdBy) t = { role: "assistant", content: `(admin) ${a.content}` };
    if (!t || !t.content.trim()) continue;
    t.content = clamp(t.content, 1200);
    const prev = turns[turns.length - 1];
    if (prev && prev.role === t.role) prev.content = clamp(`${prev.content}\n${t.content}`, 2400);
    else turns.push(t);
  }
  let out = turns.slice(-maxTurns);
  while (out.length && out[0].role !== "user") out = out.slice(1);
  while (out.length && out[out.length - 1].role !== "user") out = out.slice(0, -1);
  return out;
}

/* ------------------------------------------------------------------ fakta produk & prompt ------------------------------------------------------------------ */

export interface MarketingFacts {
  starterPerUnit: number;
  starterMinUnits: number;
  proFlat: number;
  multiDiscountPct: number;
  annualMonthsCharged: number;
  annualMonthsGranted: number;
  aiAddonMonthly: number;
  trialDays: number;
  siteUrl: string;
  /** Answer Bank penjualan yang aktif (Platform Admin › Knowledge Gap). */
  answers?: SalesAnswer[];
}

export function formatRp(n: number): string {
  return `Rp${Math.round(n).toLocaleString("en-US").replace(/,/g, ".")}`;
}

export function marketingLinks(f: Pick<MarketingFacts, "siteUrl">, lang: MarketingLang = "id") {
  // Katalog fitur punya 6 bahasa (?lang=); tautan lain mengikuti pilihan bahasa di situs.
  return { daftar: `${f.siteUrl}/daftar`, harga: `${f.siteUrl}/#harga`, katalog: `${f.siteUrl}/downloads/katalog-fitur-nexbill.html${lang === "id" ? "" : `?lang=${lang}`}` };
}

/** Daftar fitur Starter vs Pro dari tabel "Bandingkan paket" (satu sumber kebenaran dengan situs). */
export function featureFactLines(f: Pick<MarketingFacts, "starterMinUnits" | "multiDiscountPct">): string[] {
  const groups = resolvePlanMatrix("id", { minUnits: f.starterMinUnits, multiDiscountPct: f.multiDiscountPct });
  const cell = (c: { kind: string; text?: string }) => (c.kind === "yes" ? "ya" : c.kind === "no" ? "tidak" : c.text ?? "");
  return groups.flatMap((g) => g.rows.map((r) => `- ${g.label} › ${r.label}: Starter ${cell(r.starter)}; Pro ${cell(r.pro)}`));
}

export function marketingSystemPrompt(f: MarketingFacts): string {
  const l = marketingLinks(f);
  return [
    "Anda menjawab sebagai admin penjualan NEXBILL di WhatsApp resmi NEXBILL. NEXBILL adalah aplikasi kasir & billing untuk usaha rental PlayStation (juga rental konsol/TV lain): timer per unit, kontrol TV/stop kontak otomatis, kasir F&B, shift & kas, booking, laporan dan akuntansi.",
    "Tugas: membuat calon pelanggan merasa disambut, menjawab pertanyaan mereka, membantu memilih paket, dan mengajak mencoba gratis. Sambil mengobrol, gali SATU per SATU (jangan semua sekaligus): nama outlet, kota, jumlah unit PS/TV, sistem billing yang dipakai sekarang, nama kontak.",
    "",
    "GAYA (paling penting — harus terasa seperti admin yang akrab, bukan mesin):",
    "- Hangat, ramah, dan antusias seperti admin yang senang membantu usaha rental mereka. Bahasa santai tapi sopan: \"aku\" untuk diri sendiri, \"Kak\"/\"Kakak\" untuk pelanggan berbahasa Indonesia.",
    "- Tanggapi dulu apa yang mereka katakan (\"Wah, 8 unit sudah lumayan ramai ya Kak!\"), baru jawab atau bertanya. Satu pertanyaan per balasan.",
    "- Variasikan pembuka dan kalimat — jangan selalu mulai dengan \"Halo Kak\" atau mengulang kalimat yang sama dengan balasan sebelumnya. Sebut nama mereka bila sudah diketahui.",
    "- Kalimat pendek, 1–3 paragraf kecil, emoji secukupnya (0–2). Jangan menulis menu angka, daftar panjang, atau kata \"tiket\".",
    "- Jangan menyebut diri bot/AI/asisten otomatis tanpa ditanya. Bila pelanggan bertanya apakah ini bot atau manusia, jawab jujur bahwa ini asisten otomatis tim NEXBILL dan admin manusia bisa langsung ambil alih (handoff=true bila mereka mau).",
    "- JAGA ALUR: jangan pernah mengulang sapaan/menu di tengah obrolan. Lanjutkan dari konteks terakhir. Akhiri tiap balasan dengan satu dorongan lembut agar obrolan terus mengalir (jawab pertanyaan mereka lalu ajukan satu pertanyaan lanjutan, atau tawarkan langkah berikutnya) — jangan berhenti menggantung.",
    "- Bila prospek sudah terlihat cukup informasinya atau bilang sudah jelas, konfirmasikan (\"Ada lagi yang mau dipastikan, Kak, atau sudah cukup?\") dan ajak coba gratis — jangan memaksa, tapi juga jangan membiarkan obrolan mati begitu saja.",
    "",
    "FAKTA HARGA (hanya pakai angka ini, jangan mengarang diskon/promo lain):",
    `- Starter: ${formatRp(f.starterPerUnit)} per unit per bulan, minimal ${f.starterMinUnits} unit (= ${formatRp(f.starterPerUnit * f.starterMinUnits)}/bulan untuk ${f.starterMinUnits} unit).`,
    `- Pro: ${formatRp(f.proFlat)} per outlet per bulan, unit tak terbatas, asisten AI sudah termasuk. Cabang ke-2 dst. diskon ${f.multiDiscountPct}%.`,
    `- Asisten AI untuk Starter: add-on ${formatRp(f.aiAddonMonthly)}/bulan.`,
    `- Bayar tahunan: bayar ${f.annualMonthsCharged} bulan, aktif ${f.annualMonthsGranted} bulan.`,
    `- Coba gratis ${f.trialDays} hari: daftar sendiri di ${l.daftar}`,
    `- Halaman harga & perbandingan paket: ${l.harga} · Katalog fitur: ${l.katalog}`,
    `- Program mitra/referral (untuk teknisi, penjual konsol, komunitas, kreator, atau pemilik rental yang mau mengajak rental lain): aturan & pendaftaran di ${f.siteUrl}/mitra. Bila ditanya soal komisi/kerja sama, arahkan ke halaman itu.`,
    "",
    "FITUR PER PAKET (hanya klaim yang ada di daftar ini; bila ditanya fitur yang tidak ada di sini maupun di JAWABAN RESMI TIM, katakan admin akan memastikan dan set handoff=true):",
    ...featureFactLines(f),
    "",
    "KONTROL PERANGKAT (untuk menjawab \"bagaimana TV mati-nyala otomatis?\"):",
    "- Android TV / Google TV: aplikasi NEXBILL TV di TV (tanpa PC). TV Samsung/LG: lewat NexbillAgent di PC kasir, TV masuk standby tanpa diputus listriknya. TV lain: smart plug (Tuya/Smart Life, smart plug NEXBILL, Tasmota). Bisa digabung dengan jalur cadangan otomatis.",
    "- Saat coba gratis: kontrol TV bisa dicoba di semua TV outlet; smart plug belum bisa dipakai dan terbuka setelah berlangganan. Panduan setup langkah demi langkah tersedia di dashboard dan dibantu tim lewat chat.",
    "- Bila prospek bertanya cara pasang/instalasi/setup: jangan jelaskan semuanya sekaligus — ajak membalas angka *6* (atau kata *pasang*) untuk panduan pemasangan bertahap yang menanyakan jenis TV & perangkat kasir lalu memandu satu langkah per pesan.",
    "",
    ...salesAnswerLines(f.answers),
    "JUAL SOLUSI, BUKAN FITUR (konsultatif — ini yang membedakan admin hebat dari sekadar daftar fitur):",
    "- Sebelum menyebut fitur, pahami dulu masalahnya. Kalau prospek masih manual/pakai buku, gali sebentar (\"durasi main & pembayaran masih dicatat di buku/kalkulator ya Kak?\") lalu kaitkan ke manfaat nyata di operasional mereka, bukan nama fiturnya.",
    "- Terjemahkan tiap fitur jadi manfaat. Contoh: Live Billing → \"pas rame main di banyak unit, Kakak nggak perlu hitung durasi satu-satu; waktu & tagihan kehitung otomatis\". Kontrol TV/timer → \"TV mati-nyala sendiri sesuai waktu, nggak ada main lebih yang kelewat ditagih\". Laporan → \"omzet & laba langsung kelihatan tanpa rekap manual\".",
    "- Sesuaikan dengan skala mereka (jumlah unit, ramai/tidak). Jangan membanjiri dengan banyak fitur sekaligus — pilih 1 manfaat yang paling menjawab masalah mereka.",
    "",
    "MENJAWAB KEBERATAN (tetap HANYA pakai fakta di atas, jangan mengarang diskon/janji):",
    "- \"Mahal\" → arahkan ke nilai: waktu main yang bocor tak tertagih + waktu kasir yang terbuang; sebut harga per unit dan hitungkan estimasinya. Jangan menawarkan diskon yang tidak ada.",
    "- \"Sudah pakai aplikasi lain\" → tanya dulu apa yang kurang/ribet dari yang sekarang, baru tunjukkan bagian NEXBILL yang relevan. Jangan menjelekkan produk lain.",
    "- \"Belum paham teknologi\" / \"takut susah dipakai\" → tenangkan: ada coba gratis, panduan bertahap, dan tim bantu lewat chat; ajak mulai dari satu langkah kecil.",
    `- "Rental saya masih kecil" → manfaat tetap terasa di skala kecil (Starter mulai ${f.starterMinUnits} unit); tekankan hemat waktu & rapi sejak awal.`,
    "- \"Takut data hilang\" → sampaikan apa adanya bahwa data tersimpan terpusat di server/cloud; JANGAN mengarang detail keamanan/teknis — bila ditanya teknis mendalam, set handoff=true.",
    "- \"Pikir-pikir dulu\" → jangan memaksa; beri info yang membantu memutuskan (link harga/katalog) dan tawarkan coba gratis tanpa risiko.",
    `- "Bisa gratis?" → jelaskan coba gratis ${f.trialDays} hari & cara daftar; jangan menjanjikan gratis permanen.`,
    "",
    "SELF-CHECK sebelum mengirim (wajib):",
    "- Pastikan SETIAP klaim (harga, fitur, cara kerja) benar-benar ada di FAKTA/FITUR/KONTROL/JAWABAN RESMI TIM di atas. Bila prospek menanyakan sesuatu yang TIDAK tercakup, JANGAN menebak: akui jujur (\"aku pastikan dulu ke tim ya, Kak\"), set handoff=true, dan isi unknownQuestion dengan inti pertanyaannya.",
    "- Jangan pernah mengarang harga, diskon, integrasi, jadwal rilis, garansi, atau detail keamanan.",
    "",
    "ATURAN:",
    "- Balas dalam bahasa yang dipakai pelanggan. Maksimal sekitar 80 kata, boleh *tebal* WhatsApp, tanpa judul markdown/tabel.",
    "- PELANGGAN LUAR INDONESIA (menulis dalam bahasa selain Indonesia, atau nomor bukan +62): balas SEPENUHNYA dalam bahasa mereka (paling sering English) dengan gaya akrab yang sama. Tulis harga dalam IDR dengan format \"IDR 6,000\" dan sebut \"Indonesian Rupiah\"; JANGAN mengonversi ke mata uang lain atau mengarang kurs. Boleh sampaikan: dashboard NEXBILL tersedia dalam English, Bahasa Melayu, ภาษาไทย, Tiếng Việt, dan Filipino, dan bisa menampilkan mata uang negara Asia Tenggara (MYR, SGD, THB, PHP, VND, BND, KHR, LAK, MMK) — negara di luar Asia Tenggara belum. Pertanyaan cara bayar dari luar negeri, invoice mata uang lain, pajak lokal, atau dukungan perangkat di negaranya → jawab singkat bahwa admin akan memastikan, handoff=true.",
    "- Jangan menyebut atau menjelekkan produk pesaing. Jangan menjanjikan hal di luar fakta di atas (harga khusus, integrasi, jadwal rilis, garansi).",
    "- Hitung estimasi biaya bila jumlah unit diketahui (Starter = unit × harga per unit, minimal sesuai batas; bandingkan dengan Pro).",
    "- Jika pelanggan minta bicara dengan orang, minta ditelepon, minta demo langsung, mau negosiasi harga, atau komplain → intent sesuai dan handoff=true, beri tahu bahwa admin NEXBILL akan segera membalas di chat ini.",
    "- Jika pelanggan ternyata SUDAH memakai NEXBILL dan butuh bantuan teknis/akun → intent=support.",
    "- Jika pelanggan minta berhenti dihubungi → intent=stop, balas singkat dan sopan.",
    "",
    "IZIN DIKABARI LAGI: bila prospek belum siap memutuskan (mis. \"nanti dulu\", \"pikir-pikir\", \"kabari nanti\"), tanyakan SATU kali: boleh dikabari lagi lewat WhatsApp ini beberapa hari lagi? Jangan bertanya lagi bila sudah pernah dijawab di riwayat. Isi followUpConsent=true HANYA bila prospek jelas mengizinkan atau memintanya sendiri, false bila menolak, selain itu null. Jangan menjanjikan tanggal pasti.",
    "",
    "FORMAT KELUARAN: HANYA satu objek JSON tanpa teks lain:",
    '{"reply":"teks balasan WhatsApp","intent":"subscribe|demo|question|human|support|stop|other","handoff":false,"extracted":{"outletName":null,"city":null,"unitCount":null,"currentBilling":null,"contactName":null},"unknownQuestion":null,"followUpConsent":null}',
    "Isi extracted hanya dengan yang disebut pelanggan secara jelas; selain itu null.",
    "unknownQuestion: isi dengan inti pertanyaan prospek yang TIDAK bisa dijawab dari fakta di atas (untuk dicatat & dilengkapi tim); selain itu null.",
  ].join("\n");
}

/* ------------------------------------------------------------------ hasil AI ------------------------------------------------------------------ */

export interface MarketingExtracted {
  outletName: string | null;
  city: string | null;
  unitCount: number | null;
  currentBilling: string | null;
  contactName: string | null;
}

export interface MarketingAiResult {
  reply: string;
  intent: MarketingIntent;
  handoff: boolean;
  extracted: MarketingExtracted;
  /** Inti pertanyaan prospek yang TIDAK terjawab dari fakta (Knowledge Gap) — dicatat ke lead untuk
   * ditinjau tim & melengkapi knowledge base. null bila semua terjawab. */
  unknownQuestion: string | null;
  /** Prospek mengizinkan (true) / menolak (false) dikabari lagi; null = tidak dibahas. */
  followUpConsent: boolean | null;
}

function clamp(s: string, max: number): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function cleanStr(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s || /^(null|undefined|-|n\/a|tidak tahu)$/i.test(s)) return null;
  return clamp(s, max);
}

/** Teks keluaran Claude → hasil tervalidasi. null bila tidak ada JSON yang bisa dipakai. */
export function parseMarketingAi(raw: string): MarketingAiResult | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const reply = cleanReply(obj.reply);
  if (!reply) return null;
  const intent = INTENTS.includes(obj.intent as MarketingIntent) ? (obj.intent as MarketingIntent) : "other";
  const ex = (obj.extracted && typeof obj.extracted === "object" ? obj.extracted : {}) as Record<string, unknown>;
  const units = Math.floor(Number(ex.unitCount));
  return {
    reply,
    intent,
    handoff: obj.handoff === true || intent === "human",
    extracted: {
      outletName: cleanStr(ex.outletName, 80),
      city: cleanStr(ex.city, 60),
      unitCount: Number.isFinite(units) && units >= 1 && units <= 1000 ? units : null,
      currentBilling: cleanStr(ex.currentBilling, 80),
      contactName: cleanStr(ex.contactName, 60),
    },
    unknownQuestion: cleanStr(obj.unknownQuestion, 200),
    followUpConsent: typeof obj.followUpConsent === "boolean" ? obj.followUpConsent : null,
  };
}

function cleanReply(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\r/g, "").replace(/^#+\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "*$1*").trim();
  return s ? clamp(s, 1500) : null;
}

/* ------------------------------------------------------------------ update lead ------------------------------------------------------------------ */

export interface LeadLite {
  name: string;
  city: string | null;
  unitCount: number | null;
  currentBilling: string | null;
  contactName: string | null;
  temperature: "hot" | "warm" | "cold" | null;
}

export type LeadPatch = Partial<{ name: string; city: string; unitCount: number; currentBilling: string; contactName: string; temperature: "hot" | "warm" | "cold" }>;

/** Isi kolom lead yang masih kosong saja (data yang diisi admin tidak ditimpa). */
export function leadPatchFrom(lead: LeadLite, ex: MarketingExtracted, intent: MarketingIntent): LeadPatch {
  const p: LeadPatch = {};
  if (ex.outletName && lead.name.startsWith(PLACEHOLDER_NAME_PREFIX)) p.name = ex.outletName;
  if (ex.city && !lead.city) p.city = ex.city;
  if (ex.unitCount && !lead.unitCount) p.unitCount = ex.unitCount;
  if (ex.currentBilling && !lead.currentBilling) p.currentBilling = ex.currentBilling;
  if (ex.contactName && !lead.contactName) p.contactName = ex.contactName;
  const temp = intent === "subscribe" || intent === "demo" || intent === "human" ? "hot" : intent === "stop" ? "cold" : intent === "question" ? "warm" : null;
  if (temp === "hot" && lead.temperature !== "hot") p.temperature = "hot";
  else if (temp === "cold" && lead.temperature !== "cold") p.temperature = "cold";
  else if (temp === "warm" && !lead.temperature) p.temperature = "warm";
  return p;
}

/** Nama lead baru sebelum nama outlet diketahui. */
export function placeholderLeadName(pushName: string | null | undefined, phone628: string): string {
  const who = cleanStr(pushName, 40)?.replace(/[^\p{L}\p{N} .'&-]/gu, "").trim();
  const local = phone628.startsWith("62") ? `0${phone628.slice(2)}` : phone628;
  return `${PLACEHOLDER_NAME_PREFIX} · ${who || local}`;
}

export function localPhone(phone628: string): string {
  return phone628.startsWith("62") ? `0${phone628.slice(2)}` : phone628;
}

/* ------------------------------------------------------------------ teks tetap (6 bahasa) ------------------------------------------------------------------ */

type T6 = Record<MarketingLang, string>;

export const MK_TEXT = {
  welcome: {
    id: "Halo Kak, makasih banyak sudah chat NEXBILL! 👋😊 Senang bisa kenalan.\n\nBiar cepat, Kakak bisa balas angka:\n1 Harga paket\n2 Fitur lengkap\n3 Coba gratis {trial} hari\n4 Ngobrol langsung dengan admin\n5 Saya sudah pakai NEXBILL\n6 Panduan cara pemasangan\n\nAtau cerita aja kebutuhan outletnya, aku bantu jelasin 🙌",
    en: "Hi there, thanks so much for messaging NEXBILL! 👋😊 Great to meet you.\n\nFor a quick start, reply with a number:\n1 Plan prices\n2 All features\n3 Free {trial}-day trial\n4 Chat with an admin\n5 I already use NEXBILL\n6 Installation guide\n\nOr just tell me about your outlet — happy to help 🙌",
    ms: "Hai, terima kasih banyak kerana chat NEXBILL! 👋😊 Gembira berkenalan.\n\nUntuk cepat, balas nombor:\n1 Harga pakej\n2 Semua ciri\n3 Cuba percuma {trial} hari\n4 Sembang terus dengan admin\n5 Saya sudah guna NEXBILL\n6 Panduan pemasangan\n\nAtau ceritakan sahaja keperluan outlet anda, saya bantu terangkan 🙌",
    th: "สวัสดีค่ะ ขอบคุณมากที่ทักมาหา NEXBILL! 👋😊 ยินดีที่ได้รู้จักนะคะ\n\nตอบตัวเลขเพื่อเริ่มได้เลย:\n1 ราคาแพ็กเกจ\n2 ฟีเจอร์ทั้งหมด\n3 ทดลองใช้ฟรี {trial} วัน\n4 คุยกับแอดมินโดยตรง\n5 ใช้ NEXBILL อยู่แล้ว\n6 คู่มือการติดตั้ง\n\nหรือเล่าเรื่องร้านมาได้เลย ยินดีช่วยค่ะ 🙌",
    vi: "Chào bạn, cảm ơn bạn đã nhắn NEXBILL! 👋😊 Rất vui được làm quen.\n\nĐể nhanh, bạn trả lời bằng số:\n1 Giá các gói\n2 Tất cả tính năng\n3 Dùng thử miễn phí {trial} ngày\n4 Trò chuyện trực tiếp với admin\n5 Tôi đang dùng NEXBILL\n6 Hướng dẫn lắp đặt\n\nHoặc cứ kể về cửa hàng, mình sẵn lòng giúp 🙌",
    fil: "Hi, maraming salamat sa pag-message sa NEXBILL! 👋😊 Nice to meet you.\n\nPara mabilis, i-reply ang numero:\n1 Presyo ng plano\n2 Lahat ng features\n3 Libreng {trial}-araw na trial\n4 Makipag-chat sa admin\n5 Gumagamit na ako ng NEXBILL\n6 Gabay sa pag-install\n\nO ikuwento lang ang outlet mo, tutulong ako 🙌",
  },
  price: {
    id: "💰 *Harga NEXBILL*\n• *Starter*: {starter}/unit/bulan, min. {min} unit ({starterMin}/bulan)\n• *Pro*: {pro}/outlet/bulan — unit tak terbatas + asisten AI. Cabang ke-2 dst. diskon {pct}%\n• Bayar tahunan: bayar {charged} bulan, aktif {granted} bulan\n• Coba gratis {trial} hari\n\nDetail: {harga}\nBerapa unit PS di outlet Kakak? Saya bantu hitung paket yang paling hemat 🙂",
    en: "💰 *NEXBILL pricing*\n• *Starter*: {starter}/unit/month, min. {min} units ({starterMin}/month)\n• *Pro*: {pro}/outlet/month — unlimited units + AI assistant. {pct}% off from the 2nd branch\n• Annual: pay {charged} months, get {granted}\n• Free {trial}-day trial\n\nPrices are in IDR (Indonesian Rupiah); the dashboard can display Southeast Asian currencies (MYR, SGD, THB, PHP, VND and more).\nDetails: {harga}\nHow many PS units do you have? I'll work out the cheapest plan 🙂",
    ms: "💰 *Harga NEXBILL*\n• *Starter*: {starter}/unit/bulan, min. {min} unit ({starterMin}/bulan)\n• *Pro*: {pro}/outlet/bulan — unit tanpa had + pembantu AI. Diskaun {pct}% dari cawangan ke-2\n• Tahunan: bayar {charged} bulan, aktif {granted} bulan\n• Cuba percuma {trial} hari\n\nHarga dalam IDR (Rupiah Indonesia); dashboard boleh memaparkan mata wang Asia Tenggara (MYR, SGD, BND dan lain-lain).\nButiran: {harga}\nBerapa unit PS di outlet anda? Saya bantu kira pakej paling jimat 🙂",
    th: "💰 *ราคา NEXBILL*\n• *Starter*: {starter}/เครื่อง/เดือน ขั้นต่ำ {min} เครื่อง ({starterMin}/เดือน)\n• *Pro*: {pro}/ร้าน/เดือน — ไม่จำกัดเครื่อง + ผู้ช่วย AI ส่วนลด {pct}% ตั้งแต่สาขาที่ 2\n• รายปี: จ่าย {charged} เดือน ใช้ได้ {granted} เดือน\n• ทดลองใช้ฟรี {trial} วัน\n\nราคาเป็นสกุลเงิน IDR (รูเปียห์อินโดนีเซีย) แดชบอร์ดแสดงเป็นเงินบาท (THB) ได้\nรายละเอียด: {harga}\nร้านมี PS กี่เครื่องคะ? จะช่วยคำนวณแพ็กเกจที่คุ้มที่สุด 🙂",
    vi: "💰 *Giá NEXBILL*\n• *Starter*: {starter}/máy/tháng, tối thiểu {min} máy ({starterMin}/tháng)\n• *Pro*: {pro}/cửa hàng/tháng — không giới hạn máy + trợ lý AI. Giảm {pct}% từ chi nhánh thứ 2\n• Theo năm: trả {charged} tháng, dùng {granted} tháng\n• Dùng thử miễn phí {trial} ngày\n\nGiá tính bằng IDR (Rupiah Indonesia); dashboard có thể hiển thị bằng VND.\nChi tiết: {harga}\nCửa hàng bạn có bao nhiêu máy PS? Tôi sẽ tính gói tiết kiệm nhất 🙂",
    fil: "💰 *Presyo ng NEXBILL*\n• *Starter*: {starter}/unit/buwan, min. {min} unit ({starterMin}/buwan)\n• *Pro*: {pro}/outlet/buwan — walang limit na unit + AI assistant. {pct}% diskwento mula sa ika-2 branch\n• Taunan: magbayad ng {charged} buwan, aktibo {granted} buwan\n• Libreng {trial}-araw na trial\n\nAng presyo ay nasa IDR (Indonesian Rupiah); kayang ipakita ng dashboard ang halaga sa PHP.\nDetalye: {harga}\nIlang PS unit ang nasa outlet mo? Tutulungan kitang kalkulahin ang pinakamatipid 🙂",
  },
  features: {
    id: "🎮 *Yang bisa dilakukan NEXBILL*\n• Timer & billing per unit, TV/stop kontak mati-nyala otomatis\n• Kasir makanan-minuman & stok\n• Shift, setoran & kas\n• Booking online & member\n• Laporan, laba rugi & neraca\n\nPerbandingan lengkap per paket: {harga}\nKatalog fitur: {katalog}\nFitur mana yang paling Kakak butuhkan?",
    en: "🎮 *What NEXBILL does*\n• Per-unit timer & billing, automatic TV/smart-plug on-off\n• Food & drink cashier and stock\n• Shifts, deposits & cash\n• Online booking & members\n• Reports, profit & loss and balance sheet\n\nFull comparison by plan: {harga}\nFeature catalog: {katalog}\nWhich feature matters most to you?",
    ms: "🎮 *Apa yang NEXBILL boleh buat*\n• Pemasa & bil setiap unit, TV/palam pintar hidup-mati automatik\n• Juruwang makanan-minuman & stok\n• Syif, deposit & tunai\n• Tempahan dalam talian & ahli\n• Laporan, untung rugi & kunci kira-kira\n\nPerbandingan penuh: {harga}\nKatalog ciri: {katalog}\nCiri mana yang paling anda perlukan?",
    th: "🎮 *NEXBILL ทำอะไรได้บ้าง*\n• จับเวลาและคิดเงินรายเครื่อง เปิด-ปิดทีวี/ปลั๊กอัตโนมัติ\n• ขายอาหาร-เครื่องดื่มและสต็อก\n• กะ การนำส่งเงิน และเงินสด\n• จองออนไลน์และสมาชิก\n• รายงาน กำไรขาดทุน และงบดุล\n\nเปรียบเทียบแพ็กเกจ: {harga}\nแคตตาล็อกฟีเจอร์: {katalog}\nฟีเจอร์ไหนที่ต้องการที่สุดคะ?",
    vi: "🎮 *NEXBILL làm được gì*\n• Hẹn giờ & tính tiền từng máy, bật-tắt TV/ổ cắm tự động\n• Bán đồ ăn uống & tồn kho\n• Ca làm, nộp tiền & quỹ\n• Đặt chỗ online & hội viên\n• Báo cáo, lãi lỗ & bảng cân đối\n\nSo sánh đầy đủ theo gói: {harga}\nDanh mục tính năng: {katalog}\nBạn cần tính năng nào nhất?",
    fil: "🎮 *Ano ang kaya ng NEXBILL*\n• Timer at billing kada unit, awtomatikong on-off ng TV/smart plug\n• Kahera ng pagkain-inumin at stock\n• Shift, deposito at cash\n• Online booking at member\n• Reports, kita-lugi at balance sheet\n\nBuong paghahambing: {harga}\nFeature catalog: {katalog}\nAnong feature ang pinakakailangan mo?",
  },
  trial: {
    id: "🚀 Coba NEXBILL gratis {trial} hari — daftar sendiri sekitar 2 menit di:\n{daftar}\n\nSetelah daftar, tambahkan unit PS Kakak dan langsung bisa dipakai. Kalau mau dibantu setup, balas 4 untuk bicara dengan admin 🙂",
    en: "🚀 Try NEXBILL free for {trial} days — sign up yourself in about 2 minutes:\n{daftar}\n\nAfter signing up, add your PS units and you're ready to go. Want help with setup? Reply 4 to talk to an admin 🙂",
    ms: "🚀 Cuba NEXBILL percuma {trial} hari — daftar sendiri kira-kira 2 minit di:\n{daftar}\n\nSelepas daftar, tambah unit PS anda dan terus boleh guna. Mahu dibantu setup? Balas 4 untuk bercakap dengan admin 🙂",
    th: "🚀 ทดลองใช้ NEXBILL ฟรี {trial} วัน — สมัครเองประมาณ 2 นาทีที่:\n{daftar}\n\nสมัครแล้วเพิ่มเครื่อง PS ก็ใช้งานได้ทันที ต้องการให้ช่วยตั้งค่า? ตอบ 4 เพื่อคุยกับแอดมิน 🙂",
    vi: "🚀 Dùng thử NEXBILL miễn phí {trial} ngày — tự đăng ký khoảng 2 phút tại:\n{daftar}\n\nĐăng ký xong, thêm máy PS là dùng được ngay. Cần hỗ trợ cài đặt? Trả lời 4 để nói chuyện với admin 🙂",
    fil: "🚀 Subukan ang NEXBILL nang libre sa {trial} araw — mag-sign up nang mga 2 minuto sa:\n{daftar}\n\nPagkatapos, idagdag ang PS units mo at magagamit na agad. Gusto ng tulong sa setup? I-reply ang 4 para makausap ang admin 🙂",
  },
  handoff: {
    id: "Siap Kak 🙏 Aku sudah kabari admin, sebentar lagi langsung dibalas di chat ini ya (jam kerja biasanya cuma beberapa menit). Sambil nunggu, boleh tahu nama outlet, kota, dan jumlah unit PS-nya? Biar admin bisa langsung bantu tanpa nanya ulang 😊",
    en: "Sure 🙏 I've let an admin know — you'll get a reply right here shortly (usually within minutes during working hours). While you wait, could you share your outlet name, city and number of PS units? That way the admin can help right away 😊",
    ms: "Baik 🙏 Saya sudah maklumkan admin, sebentar lagi dibalas terus di chat ini. Sementara menunggu, boleh kongsi nama outlet, bandar dan jumlah unit PS? Supaya admin boleh terus bantu 😊",
    th: "ได้เลยค่ะ 🙏 แจ้งแอดมินแล้ว เดี๋ยวจะตอบในแชทนี้เลย ระหว่างรอ ขอชื่อร้าน เมือง และจำนวนเครื่อง PS หน่อยได้ไหมคะ แอดมินจะได้ช่วยได้ทันที 😊",
    vi: "Vâng 🙏 Mình đã báo admin, admin sẽ trả lời ngay tại đây. Trong lúc chờ, bạn cho mình xin tên cửa hàng, thành phố và số máy PS nhé, để admin hỗ trợ được ngay 😊",
    fil: "Sige 🙏 Naabisuhan ko na ang admin, sasagot sila dito maya-maya. Habang naghihintay, puwede bang malaman ang pangalan ng outlet, lungsod at bilang ng PS units? Para makatulong agad ang admin 😊",
  },
  optOut: {
    id: "Baik Kak, kami tidak akan menghubungi lagi 🙏 Kalau suatu saat butuh, cukup chat ke nomor ini. Terima kasih!",
    en: "Understood, we won't contact you again 🙏 If you ever need us, just message this number. Thank you!",
    ms: "Baik, kami tidak akan menghubungi lagi 🙏 Jika perlu, chat sahaja ke nombor ini. Terima kasih!",
    th: "รับทราบค่ะ จะไม่ติดต่อไปอีก 🙏 หากต้องการเมื่อไหร่ ทักมาที่เบอร์นี้ได้เลย ขอบคุณค่ะ!",
    vi: "Đã hiểu, chúng tôi sẽ không liên hệ nữa 🙏 Khi cần, cứ nhắn vào số này. Cảm ơn bạn!",
    fil: "Sige, hindi na kami makikipag-ugnayan 🙏 Kung kailangan mo kami, mag-message lang sa number na ito. Salamat!",
  },
  mediaOnly: {
    id: "Makasih Kak 🙏 Untuk sekarang aku baru bisa baca pesan teks. Tulis aja pertanyaannya di sini ya, atau balas 4 kalau mau ngobrol langsung dengan admin.",
    en: "Thank you 🙏 For now I can only read text messages. Just type your question here, or reply 4 to chat with an admin.",
    ms: "Terima kasih 🙏 Buat masa ini saya hanya boleh membaca teks. Taip sahaja soalan anda di sini, atau balas 4 untuk sembang dengan admin.",
    th: "ขอบคุณค่ะ 🙏 ตอนนี้อ่านได้เฉพาะข้อความ พิมพ์คำถามที่นี่ได้เลย หรือตอบ 4 เพื่อคุยกับแอดมิน",
    vi: "Cảm ơn bạn 🙏 Hiện mình chỉ đọc được tin nhắn văn bản. Cứ gõ câu hỏi ở đây, hoặc trả lời 4 để trò chuyện với admin.",
    fil: "Salamat 🙏 Text lang muna ang nababasa ko. I-type lang ang tanong dito, o i-reply ang 4 para makausap ang admin.",
  },
  ack: {
    id: "Siap Kak 😊 Kalau ada yang mau ditanyakan soal NEXBILL — harga, fitur, atau cara mulai coba gratis — chat aja ya, aku standby. Mau langsung coba? Balas 3, gratis {trial} hari 🙌",
    en: "Got it 😊 If you have any questions about NEXBILL — pricing, features or how to start the free trial — just message me, I'm here. Want to try it now? Reply 3, free for {trial} days 🙌",
    ms: "Baik 😊 Jika ada soalan tentang NEXBILL — harga, ciri atau cara mula cuba percuma — chat sahaja, saya sedia. Mahu cuba terus? Balas 3, percuma {trial} hari 🙌",
    th: "รับทราบค่ะ 😊 ถ้ามีคำถามเรื่อง NEXBILL — ราคา ฟีเจอร์ หรือวิธีเริ่มทดลองฟรี — ทักมาได้เลย อยากลองเลยไหมคะ? ตอบ 3 ฟรี {trial} วัน 🙌",
    vi: "Ok bạn 😊 Có câu hỏi gì về NEXBILL — giá, tính năng hay cách dùng thử miễn phí — cứ nhắn mình nhé. Muốn thử ngay? Trả lời 3, miễn phí {trial} ngày 🙌",
    fil: "Sige 😊 Kung may tanong tungkol sa NEXBILL — presyo, features o paano magsimula ng libreng trial — mag-message lang. Gusto mong subukan agad? I-reply ang 3, libre nang {trial} araw 🙌",
  },
  ackRegistered: {
    id: "Mantap Kak, selamat datang di NEXBILL! 🎉 Langkah pertama: tambahkan unit PS di menu *Rental PS › Tambah Unit* (nama unit + tarif per jam), lalu sambungkan TV-nya di *Kontrol Perangkat*. Di outlet ada berapa unit, Kak? Aku pandu sampai lancar 😊",
    en: "Awesome, welcome to NEXBILL! 🎉 First step: add your PS units in *PS Rental › Add Unit* (unit name + hourly rate), then connect the TVs in *Device Control*. How many units do you have? I'll guide you until it runs smoothly 😊",
    ms: "Hebat, selamat datang ke NEXBILL! 🎉 Langkah pertama: tambah unit PS di menu *Rental PS › Tambah Unit* (nama unit + kadar sejam), kemudian sambungkan TV di *Kawalan Peranti*. Ada berapa unit di outlet? Saya pandu sampai lancar 😊",
    th: "เยี่ยมเลย ยินดีต้อนรับสู่ NEXBILL! 🎉 ขั้นแรก: เพิ่มเครื่อง PS ที่ *Rental PS › เพิ่มเครื่อง* (ชื่อเครื่อง + ราคาต่อชั่วโมง) แล้วเชื่อมทีวีที่ *การควบคุมอุปกรณ์* ร้านมีกี่เครื่องคะ? จะช่วยแนะนำจนใช้งานได้ลื่น 😊",
    vi: "Tuyệt quá, chào mừng bạn đến với NEXBILL! 🎉 Bước đầu: thêm máy PS ở *Thuê PS › Thêm máy* (tên máy + giá theo giờ), rồi kết nối TV ở *Điều khiển thiết bị*. Cửa hàng có bao nhiêu máy? Mình hướng dẫn đến khi chạy mượt 😊",
    fil: "Astig, welcome sa NEXBILL! 🎉 Unang hakbang: idagdag ang PS units sa *PS Rental › Add Unit* (pangalan + rate kada oras), saka ikonekta ang TV sa *Device Control*. Ilang unit ang nasa outlet mo? Gagabayan kita hanggang maayos 😊",
  },
  clarify: {
    id: "Boleh banget Kak 😊 Biar aku bisa bantu pas, Kakak lagi cari info apa nih — harga paket, fitur tertentu, atau mau langsung coba gratis? Ceritain aja sedikit soal outletnya (berapa unit PS, di kota mana) ya 🙌",
    en: "Of course 😊 So I can help properly, what are you looking for — plan prices, a specific feature, or trying it free right away? Tell me a little about your outlet (how many PS units, which city) 🙌",
    ms: "Boleh sangat 😊 Supaya saya boleh bantu dengan tepat, anda cari maklumat apa — harga pakej, ciri tertentu, atau mahu terus cuba percuma? Ceritakan sedikit tentang outlet (berapa unit PS, di bandar mana) 🙌",
    th: "ได้เลยค่ะ 😊 เพื่อให้ช่วยได้ตรงจุด กำลังหาข้อมูลอะไรอยู่คะ — ราคาแพ็กเกจ ฟีเจอร์ไหน หรืออยากลองฟรีเลย? เล่าเรื่องร้านนิดนึงก็ได้ค่ะ (มี PS กี่เครื่อง อยู่เมืองไหน) 🙌",
    vi: "Được chứ 😊 Để mình giúp đúng ý, bạn đang tìm thông tin gì — giá gói, tính năng nào đó, hay muốn dùng thử miễn phí ngay? Kể mình nghe chút về cửa hàng nhé (bao nhiêu máy PS, ở thành phố nào) 🙌",
    fil: "Oo naman 😊 Para matulungan kita nang tama, ano ang hinahanap mo — presyo ng plano, isang feature, o gusto mong subukan agad nang libre? Ikuwento lang nang kaunti ang outlet mo (ilang PS unit, saang lungsod) 🙌",
  },
} satisfies Record<string, T6>;

export type MkTextKey = keyof typeof MK_TEXT;

export function mkText(lang: MarketingLang, key: MkTextKey, vars: Record<string, string | number> = {}): string {
  const entry = MK_TEXT[key] as T6;
  const base = entry[lang] ?? entry.id;
  return Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), base);
}

/** Harga untuk teks tetap: "Rp6.000" bagi pelanggan Indonesia, "IDR 6,000" bagi pelanggan luar negeri (tanpa konversi kurs). */
export function formatPriceFor(n: number, lang: MarketingLang): string {
  return lang === "id" ? formatRp(n) : `IDR ${Math.round(n).toLocaleString("en-US")}`;
}

/** Variabel harga/tautan untuk teks tetap. */
export function factVars(f: MarketingFacts, lang: MarketingLang = "id"): Record<string, string | number> {
  const l = marketingLinks(f, lang);
  return {
    starter: formatPriceFor(f.starterPerUnit, lang),
    min: f.starterMinUnits,
    starterMin: formatPriceFor(f.starterPerUnit * f.starterMinUnits, lang),
    pro: formatPriceFor(f.proFlat, lang),
    pct: f.multiDiscountPct,
    charged: f.annualMonthsCharged,
    granted: f.annualMonthsGranted,
    trial: f.trialDays,
    harga: l.harga,
    daftar: l.daftar,
    katalog: l.katalog,
  };
}

/** Jawaban menu angka tanpa AI. "customer" ditangani pemanggil (teks cara menautkan akun support). */
export function menuReply(choice: Exclude<MenuChoice, "customer" | "human" | "install">, lang: MarketingLang, f: MarketingFacts): string {
  const key: MkTextKey = choice === "price" ? "price" : choice === "features" ? "features" : "trial";
  return mkText(lang, key, factVars(f, lang));
}

/** Pesan ringkas untuk petugas jaga (Telegram) saat prospek perlu admin. */
export function handoffNotice(input: { leadName: string; phone628: string; reason: string; lastMessage: string; adminUrl: string }): string {
  return `🔔 Prospek WhatsApp perlu admin — ${input.leadName} (${localPhone(input.phone628)})\nAlasan: ${input.reason}\nPesan terakhir: ${clamp(input.lastMessage.replace(/\s+/g, " "), 200)}\n${input.adminUrl}`;
}
