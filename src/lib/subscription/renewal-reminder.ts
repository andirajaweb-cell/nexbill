import { RENEWAL_GRACE_DAYS, RENEWAL_REMINDER_DAYS } from "./config";

/**
 * Aturan MURNI pengingat perpanjangan langganan (diuji di renewal-reminder.test.ts):
 *  - tanggal habis = currentPeriodEnd;
 *  - batas kesempatan membayar = tanggal habis + RENEWAL_GRACE_DAYS (masa tenggang; setelah itu
 *    status menjadi "suspended" dan akses dikunci — lihat sweepGraceAndSuspend);
 *  - pengingat aktif mulai H-RENEWAL_REMINDER_DAYS sampai tanggal habis.
 */
export interface RenewalDates {
  periodEnd: string;
  graceUntil: string;
  /** Hari kalender tersisa sampai periodEnd (dibulatkan ke atas; 0 = habis hari ini, negatif = lewat). */
  daysLeft: number;
}

export function renewalDates(currentPeriodEnd: string | null, graceUntil: string | null, now: number = Date.now()): RenewalDates | null {
  if (!currentPeriodEnd) return null;
  const end = Date.parse(currentPeriodEnd);
  if (!Number.isFinite(end)) return null;
  const grace = graceUntil && Number.isFinite(Date.parse(graceUntil)) ? graceUntil : new Date(end + RENEWAL_GRACE_DAYS * 86_400_000).toISOString();
  return { periodEnd: currentPeriodEnd, graceUntil: grace, daysLeft: Math.ceil((end - now) / 86_400_000) };
}

/** Langganan aktif yang sedang masuk jendela pengingat H-5. */
export function inRenewalReminderWindow(status: string, currentPeriodEnd: string | null, now: number = Date.now()): boolean {
  if (status !== "active") return false;
  const d = renewalDates(currentPeriodEnd, null, now);
  return !!d && d.daysLeft >= 0 && d.daysLeft <= RENEWAL_REMINDER_DAYS;
}

/** Penanda periode di catatan event renewal_reminder — satu email per periode. */
export function renewalReminderTag(currentPeriodEnd: string): string {
  return `[periode ${currentPeriodEnd.slice(0, 10)}]`;
}

/** Tanggal untuk teks pengingat (zona WIB). */
export function formatTanggalWib(iso: string, locale = "id-ID"): string {
  return new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
}
