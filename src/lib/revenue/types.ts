/**
 * Revenue Allocation Engine — tipe kanonik (MURNI, tanpa DB). Rancangan: docs/REVENUE-ENGINE-DESIGN.md.
 *
 * Satu transaksi (order/sesi/PPOB/home rental) diubah jadi daftar Allocation. Dua basis selalu dipisah:
 *  - "accrual" = pendapatan DIAKUI (kapan jasa dipakai) → Laba Rugi, Laporan Pendapatan, Dashboard.
 *  - "cash"    = uang MASUK (kapan dibayar) → kartu Cash/QRIS, Shift & Kas.
 *
 * Fase 1 (2026-12-24): tipe + aturan murni + golden test saja. Konsumen (postings/transactions/
 * operational) BELUM dialihkan ke sini — itu Fase 2. Jadi berkas ini belum mengubah angka apa pun.
 */

export type RevenueBasis = "accrual" | "cash";

export type RevenueCategory =
  | "rental"
  | "rental_member"
  | "rental_pc"
  | "addon"
  | "fnb"
  | "product"
  | "ppob"
  | "home_rental"
  | "service_charge"
  | "tax"
  | "discount"
  | "deferred" // DP / saldo waktu member yang belum diakui sebagai pendapatan
  | "other";

/** Satu potongan nilai yang jatuh pada satu tanggal WIB. amount boleh negatif (diskon/retur). */
export interface Allocation {
  /** Tanggal WIB "YYYY-MM-DD". */
  day: string;
  basis: RevenueBasis;
  category: RevenueCategory;
  /** Kode COA tujuan (jembatan ke jurnal). Boleh null untuk ringkasan non-GL. */
  accountCode: string | null;
  amount: number;
}

/** Satu baris pendapatan per-waktu (rental/PC/aksesori per jam) yang mungkin melewati tengah malam. */
export interface TimeBasedLine {
  /** Mulai & selesai sesi (ISO). */
  startedAt: string;
  endedAt: string;
  /** Business Date order (ISO) — hari sesi dianggap selesai & kas diterima. */
  businessDate: string;
  /** Nominal baris (rupiah). */
  amount: number;
  category: RevenueCategory;
  accountCode: string | null;
}

/** Satu baris pendapatan instan (F&B, produk, PPOB fee, home rental) — diakui penuh di satu tanggal. */
export interface InstantLine {
  /** Tanggal transaksi (ISO) — Business Date / tanggal checkout. */
  day: string;
  amount: number;
  category: RevenueCategory;
  accountCode: string | null;
}

/** Satu pembayaran (untuk basis kas). */
export interface PaymentLine {
  /** Tanggal bayar (ISO). */
  paidAt: string;
  amount: number;
}
