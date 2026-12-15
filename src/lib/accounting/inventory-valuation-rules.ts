/**
 * Aturan murni penilaian Persediaan vs stok (2026-11-21) — tanpa DB, diuji di
 * inventory-valuation-rules.test.ts. Dipakai audit "Nilai Persediaan vs stok" (audit/prudence.ts)
 * dan jurnal revaluasi saat harga modal diubah (inventory-revaluation.ts).
 */

const round = (n: number) => Math.round(n * 100) / 100;

export interface ValuationProduct {
  id: string;
  name: string;
  stockQty: number;
  costPrice: number | null;
  category: string | null;
  /** Negatif = stok tidak dilacak (lihat stock-tracking-rules.ts). */
  lowStockThreshold: number | null;
}

export interface StockValuation {
  /** Σ stok positif × harga (FIFO: nilai lapisan tersisa) — nilai barang yang benar-benar ada. */
  stockValue: number;
  /**
   * Σ stok minus × harga modal (angka ≤ 0). Penjualan saat stok sudah habis tetap mengkredit
   * Persediaan, jadi buku turun untuk barang yang tidak pernah tercatat masuk — selisih sebesar ini
   * BUKAN barang hilang, melainkan belanja yang belum dicatat. Ditampilkan terpisah.
   */
  negativeValue: number;
  negativeStock: { name: string; stockQty: number }[];
}

/**
 * Nilai stok per outlet. Produk sewa (device_rental) dan produk "tidak dilacak" tidak termasuk
 * Persediaan. `fifoValueByProduct` diisi untuk outlet FIFO: nilai lapisan tersisa per produk
 * (yang memang menjadi dasar HPP), bukan stok × harga modal rata-rata.
 */
export function valueStock(rows: ValuationProduct[], fifoValueByProduct?: Map<string, number>): StockValuation {
  let stockValue = 0;
  let negativeValue = 0;
  const negativeStock: { name: string; stockQty: number }[] = [];
  for (const p of rows) {
    if (p.category === "device_rental") continue;
    if ((p.lowStockThreshold ?? 0) < 0) continue; // tidak dilacak
    if (p.stockQty > 0) {
      const fifo = fifoValueByProduct?.get(p.id);
      stockValue += fifo !== undefined ? fifo : p.stockQty * (p.costPrice ?? 0);
    } else if (p.stockQty < 0) {
      negativeValue += p.stockQty * (p.costPrice ?? 0);
      negativeStock.push({ name: p.name, stockQty: p.stockQty });
    }
  }
  return { stockValue: round(stockValue), negativeValue: round(negativeValue), negativeStock };
}

/**
 * Perubahan nilai Persediaan saat harga modal produk diubah (metode rata-rata). Stok yang ada
 * dinilai ulang: stok × (harga baru − harga lama). Stok 0/minus tidak punya nilai buku untuk
 * dinilai ulang → 0.
 */
export function costRevaluationDelta(stockQty: number, oldCost: number | null, newCost: number | null): number {
  if (!(stockQty > 0)) return 0;
  return round(stockQty * ((newCost ?? 0) - (oldCost ?? 0)));
}

/* ------------------------------------------- rincian per produk (kartu stok ↔ Neraca) ------------------------------------------- */

/**
 * Penanda kenapa nilai satu produk bisa membuat Neraca ≠ kartu stok:
 *  - negative  : stok minus — penjualan sudah mengkredit Persediaan untuk barang yang tidak pernah tercatat masuk;
 *  - no_cost   : ada stok tapi harga modal 0 — barangnya ada, nilainya Rp0;
 *  - card_gap  : stok sistem ≠ saldo kartu stok (Σ masuk − Σ keluar);
 *  - layer_gap : (FIFO) qty lapisan biaya ≠ stok sistem — nilai diambil dari lapisan.
 */
export type ValuationFlag = "negative" | "no_cost" | "card_gap" | "layer_gap";

export interface ValuationRow {
  productId: string;
  name: string;
  stockQty: number;
  cardQty: number;
  costPrice: number;
  layerQty: number | null;
  value: number;
  flags: ValuationFlag[];
}

/**
 * Baris rincian nilai Persediaan per produk — penjumlahan `value` = stockValue di valueStock (produk
 * sewa & tidak dilacak dikecualikan, stok minus bernilai 0). Produk yang semua angkanya 0 dilewati.
 * Urutan: yang punya penanda dulu, lalu nilai terbesar.
 */
export function valuationRows(
  rows: ValuationProduct[],
  cardQtyByProduct: Map<string, number>,
  fifoByProduct?: Map<string, { qty: number; value: number }>
): ValuationRow[] {
  const out: ValuationRow[] = [];
  for (const p of rows) {
    if (p.category === "device_rental") continue;
    if ((p.lowStockThreshold ?? 0) < 0) continue;
    const cardQty = cardQtyByProduct.get(p.id) ?? 0;
    const fifo = fifoByProduct?.get(p.id);
    const cost = p.costPrice ?? 0;
    if (p.stockQty === 0 && cardQty === 0 && !fifo?.qty) continue;
    // Sama dengan valueStock: produk tanpa lapisan (FIFO) tetap dinilai stok × harga modal.
    const value = p.stockQty > 0 ? round(fifo ? fifo.value : p.stockQty * cost) : 0;
    const flags: ValuationFlag[] = [];
    if (p.stockQty < 0) flags.push("negative");
    if (p.stockQty > 0 && value === 0) flags.push("no_cost");
    if (Math.abs(cardQty - p.stockQty) > 1e-9) flags.push("card_gap");
    if (fifoByProduct && Math.abs((fifo?.qty ?? 0) - Math.max(p.stockQty, 0)) > 1e-9) flags.push("layer_gap");
    out.push({ productId: p.id, name: p.name, stockQty: p.stockQty, cardQty, costPrice: cost, layerQty: fifoByProduct ? fifo?.qty ?? 0 : null, value, flags });
  }
  return out.sort((a, b) => (b.flags.length > 0 ? 1 : 0) - (a.flags.length > 0 ? 1 : 0) || b.value - a.value || a.name.localeCompare(b.name));
}
