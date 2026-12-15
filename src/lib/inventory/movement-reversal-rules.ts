/**
 * Membatalkan baris kartu stok yang dobel (2026-12-15) — MURNI, diuji di movement-reversal-rules.test.ts.
 *
 * Kartu stok bersifat append-only: baris TIDAK dihapus, tetapi dibatalkan dengan baris pembalik yang
 * merujuk baris aslinya (ref = id baris asli, tanggal transaksi sama), sehingga riwayatnya tetap bisa
 * diaudit dan stok pada tanggal mana pun tetap benar. Baris yang punya dokumen sumber harus dibatalkan
 * lewat dokumennya supaya jurnal/hutang/pendapatannya ikut dikoreksi:
 *  - belanja supplier  → Edit/Hapus invoice di tab Belanja Supplier;
 *  - penjualan dibatalkan, retur, sparepart, koreksi sistem → dokumen sumbernya masing-masing.
 * Yang boleh dibatalkan langsung di kartu stok:
 *  - "sale"        : potongan stok penjualan (sale_out) yang tercatat dobel. Jurnal HPP dihitung per
 *                    pesanan, bukan per baris stok, jadi cukup stoknya yang dikembalikan.
 *  - "adjustment"  : Penyesuaian Barang manual (Tambah/Kurangi/Set/Rusak) — jurnal Koreksi
 *                    Persediaannya ikut dibatalkan.
 *  - "opname"      : koreksi stock opname (termasuk koreksi/pembatalannya). Opname bukan kejadian
 *                    seperti belanja/penjualan, hanya penyesuaian stok — boleh dibatalkan per baris;
 *                    jurnal Koreksi Persediaan dibalik dan rincian opname-nya ikut diperbarui.
 *  - "ledger_only" : baris "Saldo awal kartu stok" hasil rekonsiliasi (tidak mengubah stok).
 */

export const REVERSAL_NOTE_PREFIX = "Pembatalan baris dobel";
const RECONCILE_NOTE = "Saldo awal kartu stok (rekonsiliasi)";

/** Catatan baris buatan sistem (tanpa ref) yang punya dokumen/aturan sendiri — tidak dibatalkan di sini. */
const SYSTEM_NOTE = /^(stock opname|koreksi stock opname|pembatalan stock opname|stok awal|retur pembelian|lacak stok dimatikan|pembatalan baris dobel|dipakai untuk perbaikan|batal pakai sparepart)/i;

export type ReversalKind = "sale" | "adjustment" | "opname" | "ledger_only";
export type ReversalBlock = "purchase" | "source_document" | "system" | "already_reversed" | "is_reversal";

export interface ReversalCandidate {
  type: string;
  note: string | null;
  refId: string | null;
  refIsPurchaseInvoice: boolean;
  refIsOpname: boolean;
  alreadyReversed: boolean;
}

export function reversalPolicy(m: ReversalCandidate): { allowed: true; kind: ReversalKind } | { allowed: false; block: ReversalBlock } {
  if ((m.note ?? "").startsWith(REVERSAL_NOTE_PREFIX)) return { allowed: false, block: "is_reversal" };
  if (m.alreadyReversed) return { allowed: false, block: "already_reversed" };
  if (m.refIsPurchaseInvoice || m.type === "purchase_in") return { allowed: false, block: "purchase" };
  if (m.refIsOpname || /^(koreksi |pembatalan )?stock opname/i.test(m.note ?? "")) return { allowed: true, kind: "opname" };
  if (m.type === "sale_out") return { allowed: true, kind: "sale" };
  if ((m.note ?? "") === RECONCILE_NOTE && !m.refId) return { allowed: true, kind: "ledger_only" };
  if (m.refId) return { allowed: false, block: "source_document" };
  if (SYSTEM_NOTE.test(m.note ?? "")) return { allowed: false, block: "system" };
  if (m.type === "adjustment" || m.type === "waste") return { allowed: true, kind: "adjustment" };
  return { allowed: false, block: "system" };
}

/**
 * Tanda "kemungkinan dobel": baris dengan jenis, jumlah, dan dokumen sumber yang sama dengan baris
 * sebelumnya, dicatat berselang ≤ `windowMs` (bawaan 10 menit). Hanya penanda — pengguna yang memutuskan.
 */
export function flagLikelyDuplicates(
  rows: { id: string; type: string; qty: number; refId: string | null; note: string | null; createdAt: string }[],
  windowMs = 10 * 60_000
): Set<string> {
  const flagged = new Set<string>();
  const sorted = [...rows].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if ((cur.note ?? "").startsWith(REVERSAL_NOTE_PREFIX)) continue;
    for (let j = i - 1; j >= 0; j--) {
      const prev = sorted[j];
      if (Date.parse(cur.createdAt) - Date.parse(prev.createdAt) > windowMs) break;
      if (prev.type === cur.type && prev.qty === cur.qty && (prev.refId ?? "") === (cur.refId ?? "") && (prev.note ?? "") === (cur.note ?? "")) {
        flagged.add(cur.id);
        break;
      }
    }
  }
  return flagged;
}
