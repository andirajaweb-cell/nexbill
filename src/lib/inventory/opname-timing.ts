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
 * Mutasi yang secara fisik terjadi sesudah produk dihitung. Belanja supplier memakai tanggal
 * belanjanya (barang yang sudah datang sebelum dihitung sudah ikut terhitung di rak), mutasi lain
 * memakai waktu dicatat.
 */
export function effectiveMovementTime(createdAt: string, purchaseInvoiceDate: string | null | undefined): string {
  return purchaseInvoiceDate && purchaseInvoiceDate < createdAt ? purchaseInvoiceDate : createdAt;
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
