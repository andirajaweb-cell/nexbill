/**
 * Aturan MURNI modul PC Gaming / Warnet (Fase 1) — tanpa db, tanpa jaringan. Diuji di rules.test.ts.
 *
 * PC gaming memakai mesin billing/sesi rental yang SAMA (rental_units + rental_sessions). Satu seat PC
 * adalah baris rental_units dengan unitKind "pc". Papan /dashboard/rental menampilkan unit "console",
 * papan /dashboard/rentalPC menampilkan unit "pc". File ini hanya berisi logika yang dipakai bersama
 * oleh server (API) dan klien (papan PC) supaya keduanya sepakat.
 */

export type UnitKind = "console" | "pc";

/** Kosong/nilai tak dikenal dianggap "console" (bawaan, menjaga unit lama). */
export function normalizeUnitKind(value: unknown): UnitKind {
  return value === "pc" ? "pc" : "console";
}

/** Memisahkan daftar unit per papan: PC untuk /dashboard/rentalPC, selain itu untuk /dashboard/rental. */
export function isPcUnit(u: { unitKind?: string | null }): boolean {
  return normalizeUnitKind(u.unitKind) === "pc";
}
export function filterUnitsByKind<T extends { unitKind?: string | null }>(units: T[], kind: UnitKind): T[] {
  return units.filter((u) => normalizeUnitKind(u.unitKind) === kind);
}

/**
 * consoleType untuk seat PC. Kolomnya NOT NULL dan dipakai banyak modul (aturan tarif per jenis,
 * promo/paket, booking "unit jenis apa saja", poin main member, akun pendapatan di akuntansi, teks
 * struk). Seat PC memakai nilai SENDIRI "pc" — JANGAN memakai jenis konsol mana pun (mis. "ps4"):
 * kalau begitu, tarif happy-hour PS4 ikut berlaku di PC, booking "PS4 mana saja" bisa mendapat seat
 * PC, dan pendapatan PC tercatat sebagai Rental PS4 (temuan audit 2026-12-21). Kolomnya text biasa
 * di database, jadi nilai baru ini tidak butuh migrasi; akuntansi memetakannya ke akun 4190
 * "Pendapatan Rental PC Gaming" (rentalMappingKey → "pc").
 */
export const PC_CONSOLE_TYPE = "pc" as const;

export interface PcUnitInput {
  name: string;
  /** Spesifikasi PC untuk pelanggan (mis. "Ryzen 5 5600 · RTX 3060 · 16GB"). Opsional. */
  pcSpec?: string | null;
  /** Tarif per jam (Rupiah). */
  hourlyRate?: number | null;
  note?: string | null;
}

export interface PcUnitCreate {
  name: string;
  unitKind: "pc";
  consoleType: typeof PC_CONSOLE_TYPE;
  tvType: "analog_tv";
  hourlyRate: number;
  pcSpec: string | null;
  note: string | null;
}

/** MURNI: validasi + normalisasi input seat PC → body create rental_units, atau pesan galat. */
export function buildPcUnitCreate(input: PcUnitInput): { ok: true; value: PcUnitCreate } | { ok: false; error: string } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) return { ok: false, error: "Nama unit PC wajib diisi." };
  if (name.length > 60) return { ok: false, error: "Nama unit PC maksimal 60 karakter." };
  const spec = typeof input.pcSpec === "string" ? input.pcSpec.trim() : "";
  if (spec.length > 200) return { ok: false, error: "Spesifikasi PC maksimal 200 karakter." };
  const rate = Number(input.hourlyRate);
  if (!Number.isFinite(rate) || rate < 0) return { ok: false, error: "Tarif per jam harus angka 0 atau lebih." };
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 200) : "";
  return {
    ok: true,
    value: {
      name,
      unitKind: "pc",
      consoleType: PC_CONSOLE_TYPE,
      tvType: "analog_tv",
      hourlyRate: Math.round(rate),
      pcSpec: spec || null,
      note: note || null,
    },
  };
}

/** MURNI: label spesifikasi untuk kartu unit — pcSpec bila ada, selain itu teks bawaan. */
export function pcSpecLabel(pcSpec: string | null | undefined, fallback: string): string {
  const s = typeof pcSpec === "string" ? pcSpec.trim() : "";
  return s || fallback;
}

// ---------------------------------------------------------------------------------------------
// Tarif PC (tugas #5): pembulatan per seat, zona, dan aturan jam (happy hour) khusus PC.
// ---------------------------------------------------------------------------------------------

/** Pilihan pembulatan billing per seat di papan PC (menit). 1 = per menit. */
export const PC_ROUNDING_CHOICES = [1, 5, 10, 15, 30, 60] as const;

/**
 * Pembulatan per seat dari input: null/""/"outlet" = ikut outlet; bilangan bulat 1–240 menit. Nilai lain ditolak.
 */
export function normalizeUnitRounding(value: unknown): { ok: true; value: number | null } | { ok: false } {
  if (value === null || value === "" || value === "outlet") return { ok: true, value: null };
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 240) return { ok: true, value: n };
  return { ok: false };
}

/** Nama zona: karakter kontrol dibuang, spasi dirapikan, maks. 30; kosong = tanpa zona (null). */
export function normalizeZone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return v ? v.slice(0, 30) : null;
}

/** Daftar zona unik (urut alfabet, angka alami) dari seat. */
export function zonesOf(units: { zone?: string | null }[]): string[] {
  const set = new Set<string>();
  for (const u of units) {
    const z = normalizeZone(u.zone);
    if (z) set.add(z);
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

export const RATE_RULE_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export interface PcRateRuleInput {
  name: string;
  days: string[];
  startTime: string;
  endTime: string;
  /** "percent" = persen dari tarif seat (80 = 80%); "fixed" = tarif tetap per jam. */
  mode: "percent" | "fixed";
  value: number;
}

export interface PcRateRuleRow {
  name: string;
  consoleType: typeof PC_CONSOLE_TYPE;
  daysOfWeek: string;
  startTime: string;
  endTime: string;
  rateType: "multiplier" | "fixed";
  rateValue: number;
  priority: number;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Aturan jam khusus PC → baris pricing_rules dengan consoleType "pc" (hanya berlaku untuk seat PC, lihat
 * pickPricingRule). Mode persen disimpan sebagai pengali (80% → 0.8) sehingga seat VIP & Regular tetap
 * berbeda tarifnya; mode tarif tetap menyamakan semua seat PC selama jam itu.
 */
export function buildPcRateRule(input: Partial<PcRateRuleInput>): { ok: true; value: PcRateRuleRow } | { ok: false; error: string } {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 60) : "";
  if (!name) return { ok: false, error: "Nama aturan wajib diisi." };
  const days = (Array.isArray(input.days) ? input.days : []).filter((d): d is string => (RATE_RULE_DAYS as readonly string[]).includes(d));
  if (days.length === 0) return { ok: false, error: "Pilih minimal satu hari." };
  const start = typeof input.startTime === "string" ? input.startTime.trim() : "";
  const end = typeof input.endTime === "string" ? input.endTime.trim() : "";
  if (!HHMM.test(start) || !HHMM.test(end)) return { ok: false, error: "Jam harus berformat JJ:MM, mis. 22:00." };
  if (start === end) return { ok: false, error: "Jam mulai dan jam selesai tidak boleh sama." };
  const v = Number(input.value);
  if (input.mode === "percent") {
    if (!Number.isFinite(v) || v < 1 || v > 500) return { ok: false, error: "Persen tarif harus 1–500 (mis. 80 = 80% dari tarif normal)." };
    return { ok: true, value: { name, consoleType: PC_CONSOLE_TYPE, daysOfWeek: RATE_RULE_DAYS.filter((d) => days.includes(d)).join(","), startTime: start, endTime: end, rateType: "multiplier", rateValue: Math.round(v) / 100, priority: 0 } };
  }
  if (input.mode === "fixed") {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: "Tarif tetap per jam harus lebih dari 0." };
    return { ok: true, value: { name, consoleType: PC_CONSOLE_TYPE, daysOfWeek: RATE_RULE_DAYS.filter((d) => days.includes(d)).join(","), startTime: start, endTime: end, rateType: "fixed", rateValue: Math.round(v), priority: 0 } };
  }
  return { ok: false, error: "Pilih jenis aturan: persen dari tarif atau tarif tetap." };
}

export interface PcPackageCandidate {
  id: string;
  name: string;
  type: string;
  isActive?: boolean | null;
  consoleType?: string | null;
  durationMinutes?: number | null;
  packagePrice?: number | null;
}

/**
 * Paket durasi yang boleh dipilih untuk seat PC: promo aktif bertipe "rental_package" dengan durasi, untuk
 * "semua" atau khusus PC — aturan yang sama dengan papan Rental PS (lingkup = consoleType unit).
 */
export function packagesForPc<T extends PcPackageCandidate>(promos: T[]): T[] {
  return promos.filter((p) => p.isActive !== false && p.type === "rental_package" && !!p.durationMinutes && ((p.consoleType ?? "any") === "any" || p.consoleType === PC_CONSOLE_TYPE));
}

export type PcStartChoice = { kind: "open" } | { kind: "minutes"; minutes: number } | { kind: "package"; promoId: string };

/** Body POST /api/rental-sessions untuk pilihan mulai di papan PC. */
export function buildPcStartBody(rentalUnitId: string, choice: PcStartChoice): { rentalUnitId: string; plannedMinutes?: number; promoId?: string } {
  if (choice.kind === "minutes" && Number.isInteger(choice.minutes) && choice.minutes > 0) return { rentalUnitId, plannedMinutes: choice.minutes };
  if (choice.kind === "package" && choice.promoId) return { rentalUnitId, promoId: choice.promoId };
  return { rentalUnitId };
}
