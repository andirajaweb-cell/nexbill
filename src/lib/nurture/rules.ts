import type { Checklist, ChecklistKey } from "@/lib/onboarding/checklist";

/**
 * Follow-up otomatis (G9, 2026-12-29) — aturan MURNI, diuji di rules.test.ts. HANYA untuk yang setuju:
 *  - Email panduan trial (hari 1, 3, 7): centang di langkah terakhir pendaftaran (bawaan TIDAK tercentang).
 *  - WhatsApp ke prospek (maks. 2 pesan): prospek menyatakan setuju dikabari lagi di chat dengan bot.
 * Pengingat masa trial/tagihan bukan bagian ini — itu pemberitahuan layanan (subscription-scheduler).
 */

const DAY = 86400_000;
export const wibHour = (ms: number) => new Date(ms + 7 * 3600_000).getUTCHours();

/* ------------------------------------------------------------ email panduan trial ------------------------------------------------------------ */

export const ONBOARDING_STEPS = ["d1", "d3", "d7"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
/** Jendela kirim per langkah (hari sejak mendaftar). Lewat jendela = dilewati, tidak dikirim menumpuk. */
const WINDOW: Record<OnboardingStep, [number, number]> = { d1: [1, 3], d3: [3, 6], d7: [7, 10] };
export const ONBOARDING_MAX_AGE_DAYS = 10;

/** Disimpan di outlets.onboardingProfile.nurture. */
export interface NurtureState {
  consentAt: string;
  lang: string;
  sent?: Partial<Record<OnboardingStep, string>>;
  stoppedAt?: string;
}

export function dueOnboardingStep(state: NurtureState | null | undefined, registeredAt: string, nowMs: number): OnboardingStep | null {
  if (!state?.consentAt || state.stoppedAt) return null;
  const hour = wibHour(nowMs);
  if (hour < 9 || hour >= 17) return null;
  const days = (nowMs - Date.parse(registeredAt)) / DAY;
  return ONBOARDING_STEPS.find((s) => days >= WINDOW[s][0] && days < WINDOW[s][1] && !state.sent?.[s]) ?? null;
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type MailLang = "id" | "en";
const STEP_TEXT: Record<ChecklistKey, Record<MailLang, string>> = {
  profile: { id: "Lengkapi alamat dan negara outlet", en: "Complete your outlet address and country" },
  rates: { id: "Isi tarif sewa per jam di semua unit", en: "Set the hourly rate on every unit" },
  payments: { id: "Tambahkan QRIS atau rekening pembayaran", en: "Add your QRIS or bank account" },
  staff: { id: "Buat akun kasir", en: "Create a cashier account" },
  devices: { id: "Hubungkan TV agar mati-nyala otomatis", en: "Connect your TVs for automatic on/off" },
  printer: { id: "Hubungkan printer struk", en: "Connect a receipt printer" },
  products: { id: "Masukkan menu makanan dan minuman", en: "Add your food and drink menu" },
  shift: { id: "Buka shift pertama", en: "Open your first shift" },
  firstSession: { id: "Mulai sesi rental pertama", en: "Start your first rental session" },
};
const COPY: Record<MailLang, Record<"hi" | "todo" | "ready" | "allDone" | "cta" | "report" | "help" | "why" | "stop" | OnboardingStep, string>> = {
  id: {
    d1: "Langkah berikutnya untuk {outlet}",
    d3: "{outlet}: tinggal sedikit lagi siap dipakai",
    d7: "Seminggu bersama NEXBILL: {outlet}",
    hi: "Halo {name},",
    todo: "Supaya {outlet} bisa dipakai penuh, ini langkah yang belum selesai:",
    ready: "{outlet} sudah siap dipakai. Kalau sempat, ini yang bisa ditambahkan:",
    allDone: "Semua langkah persiapan {outlet} sudah selesai. Coba buka Laporan untuk melihat pendapatan, jam ramai, dan selisih kas per shift.",
    cta: "Lanjutkan di dashboard",
    report: "Buka Laporan",
    help: "Butuh bantuan? Balas lewat menu Customer Service di dashboard atau WhatsApp kami.",
    why: "Anda menerima email ini karena mencentang panduan lewat email saat mendaftar.",
    stop: "Berhenti menerima panduan",
  },
  en: {
    d1: "Next steps for {outlet}",
    d3: "{outlet}: almost ready to go",
    d7: "One week with NEXBILL: {outlet}",
    hi: "Hi {name},",
    todo: "To get the most out of {outlet}, these steps are still open:",
    ready: "{outlet} is ready to use. When you have time, you can also add:",
    allDone: "All setup steps for {outlet} are done. Open Reports to see revenue, busy hours, and cash differences per shift.",
    cta: "Continue in the dashboard",
    report: "Open Reports",
    help: "Need help? Reach us from Customer Service in the dashboard or on WhatsApp.",
    why: "You're receiving this because you opted in to setup tips by email when you signed up.",
    stop: "Stop these tips",
  },
};

export function onboardingEmail(i: { step: OnboardingStep; lang: string; ownerName: string; outletName: string; checklist: Checklist; appUrl: string; unsubscribeUrl: string }): { subject: string; html: string } {
  const c = COPY[i.lang === "id" || i.lang === "ms" ? "id" : "en"];
  const l: MailLang = c === COPY.id ? "id" : "en";
  const fill = (s: string, esc = true) => s.replace("{outlet}", esc ? `<strong>${escapeHtml(i.outletName)}</strong>` : i.outletName.replace(/[\r\n]+/g, " ")).replace("{name}", escapeHtml(i.ownerName));
  const open = i.checklist.items.filter((x) => !x.done);
  const required = open.filter((x) => x.required);
  // Yang wajib didahulukan; paling banyak 3 langkah supaya emailnya bisa langsung dikerjakan.
  const show = (required.length ? required : open).slice(0, 3);
  const body = show.length
    ? `<p>${fill(required.length ? c.todo : c.ready)}</p><ol>${show.map((x) => `<li style="margin-bottom:6px"><a href="${i.appUrl}${x.href}" style="color:#0891b2">${STEP_TEXT[x.key][l]}</a></li>`).join("")}</ol>`
    : `<p>${fill(c.allDone)}</p>`;
  const cta = show.length ? { href: show[0].href, label: c.cta } : { href: "/dashboard/reports", label: c.report };
  return {
    subject: fill(c[i.step], false),
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111"><p>${fill(c.hi)}</p>${body}
<p><a href="${i.appUrl}${cta.href}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">${cta.label}</a></p>
<p>${c.help}</p>
<p style="margin-top:32px;font-size:12px;color:#666">${c.why} <a href="${escapeHtml(i.unsubscribeUrl)}" style="color:#666">${c.stop}</a></p></div>`,
  };
}

/* ------------------------------------------------------------ follow-up WhatsApp prospek ------------------------------------------------------------ */

export const FOLLOW_UP_NAME = "Follow-up otomatis";
export const CONSENT_YES_TAG = "#setuju-follow-up";
export const CONSENT_NO_TAG = "#tolak-follow-up";
export const MAX_FOLLOW_UPS = 2;
/** Jeda sejak pesan terakhir: pesan pertama 2 hari, pesan kedua 5 hari sesudahnya. */
const FOLLOW_UP_GAP_DAYS = [2, 5] as const;
const CONSENT_VALID_DAYS = 30;

export interface FollowUpActivity {
  type: string;
  content: string;
  createdByName: string | null;
  createdAt: string;
}

/** Persetujuan terakhir prospek; null = belum pernah ditanya/menjawab. */
export function latestConsent(activities: readonly FollowUpActivity[]): { ok: boolean; at: string } | null {
  let last: { ok: boolean; at: string } | null = null;
  for (const a of activities) {
    const ok = a.content.startsWith(CONSENT_YES_TAG);
    if (a.type !== "catatan" || (!ok && !a.content.startsWith(CONSENT_NO_TAG))) continue;
    if (!last || a.createdAt >= last.at) last = { ok, at: a.createdAt };
  }
  return last;
}

/**
 * Pesan follow-up ke berapa yang sekarang waktunya dikirim (1 atau 2), atau null. Berhenti bila: belum/tidak
 * lagi setuju, prospek membalas follow-up, admin menangani, sudah mendaftar, atau sudah 2 pesan.
 */
export function nextFollowUp(i: {
  source: string;
  status: string;
  convertedOutletId: string | null;
  activities: readonly FollowUpActivity[];
  isInbound: (a: FollowUpActivity) => boolean;
  isHuman: (a: FollowUpActivity) => boolean;
  switchedOff: boolean;
  nowMs: number;
}): 1 | 2 | null {
  const hour = wibHour(i.nowMs);
  if (hour < 10 || hour >= 18) return null;
  if (i.source !== "whatsapp" || i.convertedOutletId || i.switchedOff || !["baru", "dihubungi", "follow_up"].includes(i.status)) return null;
  const consent = latestConsent(i.activities);
  if (!consent?.ok || i.nowMs - Date.parse(consent.at) > CONSENT_VALID_DAYS * DAY) return null;

  const after = i.activities.filter((a) => a.createdAt >= consent.at);
  if (after.some(i.isHuman)) return null;
  const sent = after.filter((a) => a.type === "whatsapp" && a.createdByName === FOLLOW_UP_NAME);
  if (sent.length >= MAX_FOLLOW_UPS) return null;
  const lastSent = sent.map((a) => a.createdAt).sort().at(-1);
  if (lastSent && after.some((a) => i.isInbound(a) && a.createdAt > lastSent)) return null;

  const lastChat = after.filter((a) => a.type === "whatsapp").map((a) => a.createdAt).concat(consent.at).sort().at(-1)!;
  return i.nowMs - Date.parse(lastChat) >= FOLLOW_UP_GAP_DAYS[sent.length] * DAY ? ((sent.length + 1) as 1 | 2) : null;
}

type T6 = Record<"id" | "en" | "ms" | "th" | "vi" | "fil", string>;
export const FOLLOW_UP_TEXT: Record<1 | 2, T6> = {
  1: {
    id: "Halo Kak, sesuai janji aku kabari lagi ya 🙂 Masih ada yang mau ditanyakan soal NEXBILL untuk outletnya? Kalau mau langsung coba, gratis {trial} hari di {daftar}\n\nKalau tidak mau dikabari lagi, balas *STOP*.",
    en: "Hi, checking back in as agreed 🙂 Any questions about NEXBILL for your outlet? If you'd like to try it, it's free for {trial} days: {daftar}\n\nReply *STOP* if you'd rather not get these messages.",
    ms: "Hai, seperti dijanjikan saya hubungi semula 🙂 Ada lagi yang ingin ditanya tentang NEXBILL untuk outlet anda? Kalau mahu cuba, percuma {trial} hari di {daftar}\n\nBalas *STOP* jika tidak mahu dihubungi lagi.",
    th: "สวัสดีค่ะ ทักมาตามที่นัดไว้นะคะ 🙂 มีคำถามเกี่ยวกับ NEXBILL สำหรับร้านไหมคะ อยากลองใช้ฟรี {trial} วันได้ที่ {daftar}\n\nหากไม่ต้องการรับข้อความอีก ตอบ *STOP* ได้เลยค่ะ",
    vi: "Chào bạn, mình nhắn lại như đã hẹn nhé 🙂 Bạn còn câu hỏi nào về NEXBILL cho cửa hàng không? Muốn thử thì miễn phí {trial} ngày tại {daftar}\n\nNếu không muốn nhận tin nữa, trả lời *STOP*.",
    fil: "Hi, bumalik ako gaya ng napag-usapan 🙂 May tanong ka pa ba tungkol sa NEXBILL para sa outlet mo? Kung gusto mong subukan, libre ito nang {trial} araw: {daftar}\n\nI-reply ang *STOP* kung ayaw mo nang makatanggap.",
  },
  2: {
    id: "Halo Kak, ini kabar terakhir dariku ya 🙂 Kalau nanti butuh billing untuk outletnya, tinggal chat ke sini kapan saja. Coba gratisnya tetap terbuka di {daftar}\n\nTerima kasih sudah mampir!",
    en: "Hi, this is my last check-in 🙂 Whenever you need billing for your outlet, just message here. The free trial stays open at {daftar}\n\nThanks for stopping by!",
    ms: "Hai, ini mesej terakhir daripada saya 🙂 Bila perlukan bil untuk outlet, hubungi sahaja di sini. Percubaan percuma masih dibuka di {daftar}\n\nTerima kasih kerana singgah!",
    th: "สวัสดีค่ะ นี่เป็นข้อความสุดท้ายนะคะ 🙂 เมื่อไหร่ที่ต้องการระบบบิลสำหรับร้าน ทักมาที่นี่ได้เสมอ ทดลองใช้ฟรียังเปิดอยู่ที่ {daftar}\n\nขอบคุณค่ะ",
    vi: "Chào bạn, đây là tin nhắn cuối của mình 🙂 Khi nào cần phần mềm tính tiền cho cửa hàng, cứ nhắn vào đây. Bản dùng thử vẫn mở tại {daftar}\n\nCảm ơn bạn!",
    fil: "Hi, ito na ang huling mensahe ko 🙂 Kapag kailangan mo ng billing para sa outlet, mag-message lang dito. Bukas pa rin ang libreng trial sa {daftar}\n\nSalamat sa pagbisita!",
  },
};
