/**
 * Waktu hitung stock opname (2026-12-13) — MURNI, diuji di opname-timing.test.ts.
 *
 * Masalah lama: saat diterapkan, stok sistem langsung disamakan dengan hasil hitung. Penjualan,
 * belanja, atau koreksi yang tercatat SESUDAH barang dihitung (mis. hitung pagi, terapkan sore;
 * atau hitung kemarin, input hari ini) ikut terhapus — sehingga opname berikutnya selalu selisih
 * sebesar transaksi itu. Sekarang: stok akhir = hasil hitung + mutasi tercatat sesudah waktu hitung.
 */

export interface TimedMovement {
  productId: string;
  qty: number;
  /** Kapan mutasi ini secara fisik terjadi (ISO). */
  effectiveAt: string;
}

/** Selisih sekitar 48 jam dianggap batas wajar untuk "dihitung N ms yang lalu" dari Mode Hitung. */
const MAX_COUNTED_AGO_MS = 48 * 3600 * 1000;

/**
 * Waktu hitung per produk. Mode Hitung (hari ini, tanpa jam manual) mengirim `countedAgoMs` =
 * berapa lama sebelum tombol Terapkan produk itu dihitung — dihitung terhadap jam SERVER supaya
 * jam perangkat yang salah tidak berpengaruh. Selain itu memakai waktu opname (opnameDate).
 */
export function itemCountedAt(opnameDateIso: string, countedAgoMs: unknown, nowMs: number): string {
  const ago = typeof countedAgoMs === "number" && Number.isFinite(countedAgoMs) ? countedAgoMs : null;
  if (ago === null || ago < 0 || ago > MAX_COUNTED_AGO_MS) return opnameDateIso;
  return new Date(nowMs - ago).toISOString();
}

/**
 * Kapan mutasi secara fisik/bisnis terjadi (tanggal transaksi, bukan tanggal dicatat). Dokumen
 * sumber yang bertanggal lebih awal memundurkannya:
 *  - belanja supplier → tanggal belanja (barang yang sudah datang sebelum dihitung ikut di rak);
 *  - koreksi stock opname → jam hitung opname itu (selisih hitung berlaku SAAT dihitung, bukan saat
 *    tombol Terapkan ditekan).
 * Mutasi lain memakai waktu dicatat. Bandingkan sebagai waktu (Date.parse), bukan teks: tanggal
 * dokumen bisa berformat lain dari createdAt.
 */
export function effectiveMovementTime(createdAt: string, documentDate: string | null | undefined): string {
  if (!documentDate) return createdAt;
  const d = Date.parse(documentDate);
  const c = Date.parse(createdAt);
  return Number.isFinite(d) && Number.isFinite(c) && d < c ? new Date(d).toISOString() : createdAt;
}

/**
 * Mutasi koreksi opname LAMA (sebelum 2026-12-15) tidak menyimpan rujukan ke opname-nya, hanya
 * catatan "Stock opname 9/12/2026" / "Koreksi stock opname …" (toLocaleDateString id-ID, d/m/yyyy).
 * Mengembalikan tanggal "YYYY-MM-DD" untuk dicocokkan dengan opname yang tanggalnya sama.
 */
export function legacyOpnameNoteDate(note: string | null | undefined): string | null {
  const m = (note ?? "").match(/^(?:Koreksi |Pembatalan )?stock opname (\d{1,2})\/(\d{1,2})\/(\d{4})/i);
  if (!m) return null;
  const [, d, mo, y] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** Tanggal ISO → "YYYY-MM-DD" dalam UTC dan WIB (catatan lama dibuat di server UTC). */
export function isoDateKeys(iso: string): string[] {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return [];
  const utc = new Date(t).toISOString().slice(0, 10);
  const wib = new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
  return utc === wib ? [utc] : [utc, wib];
}

/** Σ qty mutasi per produk yang terjadi sesudah waktu hitung produk itu. */
export function movementsAfterCount(movements: TimedMovement[], countedAtByProduct: Map<string, string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of movements) {
    const countedAt = countedAtByProduct.get(m.productId);
    if (!countedAt) continue;
    if (Date.parse(m.effectiveAt) <= Date.parse(countedAt)) continue;
    out.set(m.productId, (out.get(m.productId) ?? 0) + m.qty);
  }
  return out;
}

/** Rincian mutasi sesudah waktu hitung: barang masuk (+) dan keluar (dalam angka positif). */
export function movementsAfterCountSplit(movements: TimedMovement[], countedAtByProduct: Map<string, string>): Map<string, { in: number; out: number }> {
  const out = new Map<string, { in: number; out: number }>();
  for (const m of movements) {
    const countedAt = countedAtByProduct.get(m.productId);
    if (!countedAt) continue;
    if (Date.parse(m.effectiveAt) <= Date.parse(countedAt)) continue;
    const cur = out.get(m.productId) ?? { in: 0, out: 0 };
    if (m.qty >= 0) cur.in += m.qty;
    else cur.out += -m.qty;
    out.set(m.productId, cur);
  }
  return out;
}

/**
 * RUMUS STOK PADA WAKTU HITUNG (teori kartu stok / perpetual inventory):
 *   Q(t) = Q_awal + Σ masuk(≤ t) − Σ keluar(≤ t)
 * Karena Q_sekarang = Q(t) + Σ masuk(> t) − Σ keluar(> t), maka
 *   Q(t) = Q_sekarang − Σ masuk(> t) + Σ keluar(> t)
 * Bentuk kedua dipakai sistem: tetap benar walau kartu stok produk lama tidak punya saldo awal.
 */
export function stockAtCountTime(stockNow: number, after: { in: number; out: number } | undefined): number {
  return stockNow - (after?.in ?? 0) + (after?.out ?? 0);
}

export interface StockCardMovement {
  id: string;
  type: string;
  qty: number;
  note: string | null;
  /** Tanggal transaksi (lihat effectiveMovementTime). */
  effectiveAt: string;
  /** Waktu dicatat. */
  createdAt: string;
}

export interface StockCardRow extends StockCardMovement {
  in: number;
  out: number;
  balance: number;
}

/**
 * Kartu stok: urut tanggal transaksi, saldo berjalan Q_akhir = Q_awal + Σmasuk − Σkeluar.
 * `gap` = stok sistem − saldo kartu stok. 0 berarti saldo bisa dibangun ulang dari kartu stok;
 * selain 0 biasanya produk lama yang belum punya baris "Stok awal".
 */
export function buildStockCard(movements: StockCardMovement[], stockQty: number): { rows: StockCardRow[]; totalIn: number; totalOut: number; ledgerBalance: number; gap: number } {
  const sorted = [...movements].sort((a, b) => Date.parse(a.effectiveAt) - Date.parse(b.effectiveAt) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  let balance = 0;
  let totalIn = 0;
  let totalOut = 0;
  const rows = sorted.map((m) => {
    const inQ = m.qty > 0 ? m.qty : 0;
    const outQ = m.qty < 0 ? -m.qty : 0;
    totalIn += inQ;
    totalOut += outQ;
    balance += m.qty;
    return { ...m, in: inQ, out: outQ, balance };
  });
  return { rows, totalIn, totalOut, ledgerBalance: balance, gap: stockQty - balance };
}

/**
 * Stok sistem pada saat dihitung dan koreksi yang harus diterapkan sekarang.
 * systemQty  = stok sekarang − mutasi sesudah hitung (stok sistem di detik barang dihitung)
 * difference = hasil hitung − systemQty (yang ditambahkan ke stok sekarang)
 */
export function opnameDifference(actualQty: number, stockNow: number, afterCount: number): { systemQty: number; differenceQty: number } {
  const systemQty = stockNow - afterCount;
  return { systemQty, differenceQty: actualQty - systemQty };
}

/** "HH:mm" → valid? */
export function isValidCountTime(v: unknown): v is string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

/** Kunci idempoten sesi Mode Hitung (UUID dari klien) — huruf/angka/_/-, 8–80 karakter. */
export const isValidIdempotencyKey = (v: unknown): v is string => typeof v === "string" && /^[\w-]{8,80}$/.test(v);

export type StockCardPeriodKind = "all" | "day" | "month" | "year";

/**
 * Rentang periode kartu stok dalam WIB (+07:00) → [start, end) ISO. value: "YYYY-MM-DD" (day),
 * "YYYY-MM" (month), "YYYY" (year). null = semua / isian tidak valid.
 */
export function stockCardPeriodRange(kind: StockCardPeriodKind, value: string): { start: string; end: string } | null {
  const wib = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d) - 7 * 3600_000).toISOString();
  if (kind === "day") {
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return { start: wib(y, mo, d), end: wib(y, mo, d + 1) };
  }
  if (kind === "month") {
    const m = value.match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    const [y, mo] = [Number(m[1]), Number(m[2])];
    return { start: wib(y, mo, 1), end: wib(y, mo + 1, 1) };
  }
  if (kind === "year") {
    if (!/^\d{4}$/.test(value)) return null;
    const y = Number(value);
    return { start: wib(y, 1, 1), end: wib(y + 1, 1, 1) };
  }
  return null;
}

/**
 * Kartu stok satu periode: saldo awal periode = saldo berjalan baris terakhir SEBELUM periode,
 * lalu baris dalam periode, Σ masuk/keluar periode, dan saldo akhir = saldo awal + Σ masuk − Σ keluar.
 */
export function stockCardForPeriod<T extends StockCardRow>(rows: T[], range: { start: string; end: string } | null) {
  if (!range) {
    const totalIn = rows.reduce((s, r) => s + r.in, 0);
    const totalOut = rows.reduce((s, r) => s + r.out, 0);
    return { opening: 0, rows, totalIn, totalOut, closing: rows.length ? rows[rows.length - 1].balance : 0 };
  }
  const s = Date.parse(range.start);
  const e = Date.parse(range.end);
  const before = rows.filter((r) => Date.parse(r.effectiveAt) < s);
  const inside = rows.filter((r) => {
    const t = Date.parse(r.effectiveAt);
    return t >= s && t < e;
  });
  const opening = before.length ? before[before.length - 1].balance : 0;
  const totalIn = inside.reduce((x, r) => x + r.in, 0);
  const totalOut = inside.reduce((x, r) => x + r.out, 0);
  return { opening, rows: inside, totalIn, totalOut, closing: opening + totalIn - totalOut };
}

/**
 * Kartu stok tanpa baris yang saling menutup (pasangan dibatalkan + pembatalannya, riwayat edit
 * invoice): saldo berjalan dihitung ulang dari baris yang tersisa. Karena yang disembunyikan selalu
 * berjumlah nol, saldo akhir tetap sama dengan kartu stok lengkap.
 */
export function withoutHiddenRows<T extends StockCardRow>(rows: T[], hidden: (r: T) => boolean): { rows: T[]; totalIn: number; totalOut: number } {
  let balance = 0;
  let totalIn = 0;
  let totalOut = 0;
  const out: T[] = [];
  for (const r of rows) {
    if (hidden(r)) continue;
    balance += r.in - r.out;
    totalIn += r.in;
    totalOut += r.out;
    out.push({ ...r, balance });
  }
  return { rows: out, totalIn, totalOut };
}

/* ------------------------------------------ rumus kartu stok per jenis mutasi ------------------------------------------ */

export type StockCardCategory = "opening" | "purchase" | "sale" | "opname" | "adjustment";

const REVERSAL_PREFIX_RE = /^Pembatalan baris dobel:\s*/i;

/**
 * Jenis mutasi kartu stok untuk rumus "stok = stok awal + belanja − penjualan ± opname ± penyesuaian".
 * Baris pembatalan ("Pembatalan baris dobel: …") masuk ke jenis baris yang dibatalkannya.
 */
export function stockCardCategory(row: { type: string; note: string | null }): StockCardCategory {
  let note = (row.note ?? "").trim();
  let type = row.type;
  if (REVERSAL_PREFIX_RE.test(note)) {
    note = note.replace(REVERSAL_PREFIX_RE, "");
    const m = note.match(/^(purchase_in|sale_out|adjustment|waste)\b/);
    if (m) type = m[1];
  }
  if (/^(stok awal|saldo awal kartu stok)/i.test(note)) return "opening";
  if (type === "purchase_in" || /^(belanja supplier|penerimaan po|pembatalan\/koreksi invoice pembelian|pembatalan penerimaan po|retur pembelian)/i.test(note)) return "purchase";
  if (type === "sale_out" || /\(order [0-9a-f]{8}\)/i.test(note)) return "sale";
  if (/stock opname/i.test(note)) return "opname";
  return "adjustment";
}

/** Σ qty per jenis mutasi (masuk positif, keluar negatif). */
export function stockCardBreakdown(rows: { type: string; note: string | null; qty: number }[]): Record<StockCardCategory, number> {
  const out: Record<StockCardCategory, number> = { opening: 0, purchase: 0, sale: 0, opname: 0, adjustment: 0 };
  for (const r of rows) out[stockCardCategory(r)] += r.qty;
  return out;
}
