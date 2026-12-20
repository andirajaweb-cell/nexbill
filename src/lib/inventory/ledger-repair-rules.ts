/**
 * Perbaikan kartu stok akibat "Hapus permanen" invoice dari Penerimaan PO (bug 2026-12-17) — MURNI,
 * diuji di ledger-repair-rules.test.ts.
 *
 * Baris penerimaan PO lama bertanda id PO, sedangkan pembalik dari pembatalan invoice bertanda id
 * invoice. Hapus permanen invoice menghapus pembaliknya saja, sehingga saldo kartu stok lebih besar
 * dari stok sistem. Salinan baris yang terhapus tersimpan di log audit
 * (permanently_delete_purchase_invoice → before.movements); baris itu dipulihkan apa adanya
 * (id, tanggal, catatan) bila memulihkannya mendekatkan saldo kartu stok ke stok sistem.
 */

export interface SnapshotMovement {
  id: string;
  productId: string;
  type: string;
  qty: number;
  unitCost?: number | null;
  note?: string | null;
  refOrderId?: string | null;
  staffUserId?: string | null;
  createdAt: string;
}

/**
 * @param snapshots daftar movements per invoice yang dihapus permanen (urut lama → baru)
 * @param existingIds id baris kartu stok yang masih ada
 * @param gapByProduct stok sistem − saldo kartu stok per produk
 */
export function pickRestorableMovements(snapshots: SnapshotMovement[][], existingIds: Set<string>, gapByProduct: Map<string, number>): SnapshotMovement[] {
  const gap = new Map(gapByProduct);
  const out: SnapshotMovement[] = [];
  for (const movements of snapshots) {
    const byProduct = new Map<string, SnapshotMovement[]>();
    for (const m of movements) {
      if (!m?.id || !m.productId || !Number.isFinite(m.qty) || existingIds.has(m.id)) continue;
      byProduct.set(m.productId, [...(byProduct.get(m.productId) ?? []), m]);
    }
    for (const [productId, rows] of byProduct) {
      const net = rows.reduce((s, r) => s + r.qty, 0);
      const g = gap.get(productId) ?? 0;
      if (net === 0 || g === 0) continue;
      // Memulihkan baris menambah saldo kartu stok sebesar net → selisih baru = g − net.
      if (Math.abs(g - net) < Math.abs(g)) {
        out.push(...rows);
        gap.set(productId, g - net);
      }
    }
  }
  return out;
}
