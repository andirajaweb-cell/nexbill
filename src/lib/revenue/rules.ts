/**
 * Revenue Allocation Engine — aturan alokasi MURNI (tanpa DB). Rancangan: docs/REVENUE-ENGINE-DESIGN.md.
 *
 * Satu sumber kebenaran untuk "kapan & berapa pendapatan diakui", supaya jurnal Laba Rugi, Pusat
 * Transaksi, dan Laporan memakai rumus yang SAMA (akar bug 2026-12-24: aturan ini dulu disalin 3x).
 *
 * Aturan ringkas:
 *  - Per waktu (rental, PC, aksesori per jam) → dibagi per menit ke tiap tanggal WIB (sesi lintas
 *    tengah malam), identik dengan jurnal postCrossDayRentalSplit.
 *  - Instan (F&B, produk, PPOB fee, home rental checkout) → penuh di satu tanggal.
 *  - Kas → penuh di tanggal bayar.
 *
 * Diuji: rules.test.ts (golden test yang mengunci angka).
 */

import { allocateByDay, splitIntervalByDay, wibDay } from "@/lib/rental/day-split";
import type { Allocation, InstantLine, PaymentLine, TimeBasedLine } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Pendapatan per-waktu (AKRUAL) dibagi per menit ke tiap tanggal WIB. Tanggal sebelum hari selesai
 * menerima porsi menitnya; hari selesai (Business Date) menerima sisanya (sisa pembulatan ikut hari
 * terakhir — perilaku allocateByDay). Sama dengan postCrossDayRentalSplit: potong di Business Date
 * bila sesi (anehnya) selesai sesudahnya.
 */
export function allocateTimeBased(line: TimeBasedLine): Allocation[] {
  const bizDay = wibDay(Date.parse(line.businessDate));
  if (!Number.isFinite(Date.parse(line.startedAt)) || !Number.isFinite(Date.parse(line.endedAt))) {
    return line.amount ? [{ day: bizDay, basis: "accrual", category: line.category, accountCode: line.accountCode, amount: round2(line.amount) }] : [];
  }
  const end = Date.parse(line.endedAt) <= Date.parse(line.businessDate) ? line.endedAt : line.businessDate;
  const parts = splitIntervalByDay(line.startedAt, end);
  if (parts.length < 2) {
    // Satu hari saja — tak perlu dibagi; taruh di Business Date (hari sesi selesai).
    return line.amount ? [{ day: bizDay, basis: "accrual", category: line.category, accountCode: line.accountCode, amount: round2(line.amount) }] : [];
  }
  return allocateByDay(line.amount, parts)
    .filter((a) => a.amount !== 0)
    .map((a) => ({ day: a.day, basis: "accrual" as const, category: line.category, accountCode: line.accountCode, amount: a.amount }));
}

/** Pendapatan instan (AKRUAL) — penuh di satu tanggal (F&B, produk, PPOB fee, home rental checkout). */
export function allocateInstant(line: InstantLine): Allocation[] {
  if (!line.amount) return [];
  return [{ day: wibDay(Date.parse(line.day)), basis: "accrual", category: line.category, accountCode: line.accountCode, amount: round2(line.amount) }];
}

/**
 * DP / saldo waktu member: KAS masuk saat dibayar, tapi pendapatan DITANGGUHKAN (belum diakui).
 * Basis akrual-nya nol sampai sesi/pesanan dipakai; di sini hanya mencatat sisi kas + penanda deferred.
 */
export function allocateDeferredIntake(line: PaymentLine): Allocation[] {
  if (!line.amount) return [];
  const day = wibDay(Date.parse(line.paidAt));
  return [
    { day, basis: "cash", category: "deferred", accountCode: null, amount: round2(line.amount) },
    { day, basis: "accrual", category: "deferred", accountCode: null, amount: 0 },
  ];
}

/** Sisi KAS — uang masuk penuh di tanggal bayar (untuk kartu Cash/QRIS & tutup kas). */
export function allocateCash(payments: PaymentLine[]): Allocation[] {
  return payments
    .filter((p) => p.amount)
    .map((p) => ({ day: wibDay(Date.parse(p.paidAt)), basis: "cash" as const, category: "other" as const, accountCode: null, amount: round2(p.amount) }));
}

/** Jumlahkan alokasi menjadi Map<"day|basis|category", amount> — untuk ringkasan/laporan. */
export function sumAllocations(allocs: Allocation[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const a of allocs) {
    const k = `${a.day}|${a.basis}|${a.category}`;
    m.set(k, round2((m.get(k) ?? 0) + a.amount));
  }
  return m;
}

/** Total akrual yang jatuh di dalam [fromDay, toDay] (inklusif, "YYYY-MM-DD"). */
export function accrualInRange(allocs: Allocation[], fromDay?: string, toDay?: string): number {
  return round2(
    allocs
      .filter((a) => a.basis === "accrual")
      .filter((a) => (!fromDay || a.day >= fromDay) && (!toDay || a.day <= toDay))
      .reduce((s, a) => s + a.amount, 0)
  );
}
