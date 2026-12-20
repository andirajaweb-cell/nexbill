/**
 * Aksi per baris di rincian akun Neraca / Laba Rugi (AccountLedgerModal) — MURNI, diuji di
 * ledger-actions.test.ts:
 *
 *   - ledgerSourceLink   : halaman asal transaksi (order, stock opname, belanja, aset, …) atau null;
 *   - ledgerVoidPolicy   : boleh dibatalkan langsung dari rincian ("journal"), atau harus lewat
 *                          modul asalnya ("source") supaya status dokumen asal tetap sinkron;
 *   - likelyDuplicateIds : jurnal yang kemungkinan besar tercatat GANDA (klik ganda / jurnal opname
 *                          yang terposting dua kali) — sumber nyata Ekuitas Saldo Awal (3400) minus.
 *
 * "Hapus" di sini tidak pernah menghapus baris: voidJournal memposting jurnal pembalik dan menandai
 * jurnal asal "void" (jejak audit tetap utuh, dan pasangan yang dibatalkan disembunyikan dari rincian).
 */

export interface LedgerLineLike {
  journalEntryId: string;
  entryDate: string;
  reference: string | null;
  description: string;
  sourceType: string;
  sourceId: string | null;
  status: "posted" | "void";
  amount: number;
  isReversal?: boolean;
}

/** Halaman asal sebuah baris jurnal; null bila tidak ada halaman yang bisa dibuka. */
export function ledgerSourceLink(l: Pick<LedgerLineLike, "sourceType" | "sourceId" | "reference">): string | null {
  const ref = l.reference ?? "";
  switch (l.sourceType) {
    case "pos":
    case "rental":
      return l.sourceId ? `/dashboard/transactions?orderId=${encodeURIComponent(l.sourceId)}` : null;
    case "inventory_adjustment":
      if (ref.startsWith("OPN-") && l.sourceId) return `/dashboard/inventory?opname=${encodeURIComponent(l.sourceId)}`;
      return "/dashboard/inventory?tab=produk";
    case "purchase_invoice":
    case "purchase_payment":
    case "purchase_return":
      return "/dashboard/inventory?tab=belanja";
    case "expense":
      return "/dashboard/expenses";
    case "other_income":
      return "/dashboard/other-income";
    case "ppob":
      return "/dashboard/ppob";
    case "home_rental":
      return "/dashboard/home-rental";
    case "asset_purchase":
    case "asset_purchase_payment":
    case "asset_disposal":
    case "depreciation":
      return "/dashboard/assets";
    case "receivable_payment":
      return "/dashboard/accounting?tab=piutang";
    case "membership_fee":
    case "time_credit":
      return "/dashboard/membership";
    case "cash_transfer":
    case "cash_deposit":
      return "/dashboard/shift";
    case "manual":
      return "/dashboard/accounting?tab=jurnal";
    case "opening_balance":
    case "historical_import":
      return "/dashboard/accounting?tab=migrasi";
    default:
      return null;
  }
}

/**
 * Jurnal yang boleh dibatalkan langsung dari rincian: jurnal manual dan koreksi persediaan (stock
 * opname / penyesuaian stok) — yang terakhir adalah sumber Ekuitas Saldo Awal minus dan tidak punya
 * "dokumen" lain yang statusnya harus ikut berubah. Jurnal lain (penjualan, belanja, aset, …) harus
 * dibatalkan di modul asalnya supaya dokumen asal ikut batal.
 */
export const LEDGER_VOIDABLE_SOURCES = ["manual", "inventory_adjustment"] as const;

export type LedgerVoidPolicy = "journal" | "source" | "none";
export function ledgerVoidPolicy(l: Pick<LedgerLineLike, "sourceType" | "status" | "isReversal">, opts: { isDuplicate?: boolean } = {}): LedgerVoidPolicy {
  if (l.status !== "posted" || l.isReversal) return "none";
  if (!(LEDGER_VOIDABLE_SOURCES as readonly string[]).includes(l.sourceType)) return "source";
  // Jurnal persediaan mengikuti perubahan stok (opname, penyesuaian, pembatalan baris kartu stok
  // "OPN-BTL", revaluasi harga modal, audit). Membatalkan jurnalnya saja membuat stok × harga modal ≠
  // saldo Persediaan di Neraca (bug 2026-12-15). Dari rincian hanya yang GANDA (jurnal kedua untuk
  // satu perubahan stok); yang lain dibatalkan dari Kartu Stok / Riwayat Stock Opname agar stok ikut.
  if (l.sourceType === "inventory_adjustment" && !opts.isDuplicate) return "source";
  return "journal";
}

/** Jarak maksimum antar dua jurnal kembar yang dianggap klik ganda. */
export const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;

const cents = (n: number) => Math.round(n * 100);

/**
 * id jurnal yang kemungkinan GANDA (yang lebih baru dari pasangannya; yang tertua dianggap asli):
 *   1. referensi + sumber + nominal sama (mis. OPN-07911786 tercatat dua kali Rp10.982), atau
 *   2. keterangan + nominal sama dalam 2 menit (penyesuaian stok yang terkirim dua kali).
 * Hanya jurnal "posted" non-pembalik; nominal 0 diabaikan.
 */
export function likelyDuplicateIds(lines: LedgerLineLike[]): Set<string> {
  const live = lines
    // Jurnal koreksi KOREKSI-BTL (audit/stock-reversal.ts) dibuat satu per jurnal pembalik dan
    // berbagi referensi dengan posting ulang lamanya — bukan ganda. Dulu ikut ditandai "ganda" di
    // rincian 3400 lalu dihapus, sehingga 5340 minus lagi (2026-12-20).
    // KOREKSI-HPP-<bulan> (audit/inventory-trace.ts) bisa lebih dari satu per bulan bila tombolnya
    // dijalankan lagi sesudah ada selisih baru — juga bukan ganda.
    .filter((l) => l.status === "posted" && !l.isReversal && cents(l.amount) !== 0 && !/^KOREKSI-(BTL|HPP)-/.test(l.reference ?? ""))
    .sort((a, b) => Date.parse(a.entryDate) - Date.parse(b.entryDate) || a.journalEntryId.localeCompare(b.journalEntryId));
  const dupes = new Set<string>();
  const seenRef = new Set<string>();
  for (const l of live) {
    if (!l.reference) continue;
    const k = `${l.sourceType}|${l.sourceId ?? ""}|${l.reference}|${cents(l.amount)}`;
    if (seenRef.has(k)) dupes.add(l.journalEntryId);
    else seenRef.add(k);
  }
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    if (dupes.has(a.journalEntryId)) continue;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j];
      const gap = Date.parse(b.entryDate) - Date.parse(a.entryDate);
      if (gap > DUPLICATE_WINDOW_MS) break;
      if (dupes.has(b.journalEntryId) || b.journalEntryId === a.journalEntryId) continue;
      if (b.sourceType === a.sourceType && b.description === a.description && cents(b.amount) === cents(a.amount)) dupes.add(b.journalEntryId);
    }
  }
  return dupes;
}

/* ---------------------------------------------- filter & hapus massal (rincian akun) ---------------------------------------------- */

export interface LedgerLineFilter {
  /** Rentang [start, end) ISO — dari stockCardPeriodRange (per tanggal / bulan / tahun, WIB). null = semua. */
  range?: { start: string; end: string } | null;
  /** Keterangan persis (dropdown "Semua keterangan" = ""/undefined). */
  description?: string;
  /** Pencarian bebas: keterangan, referensi, sumber. Tidak peka huruf besar/kecil. */
  query?: string;
}

type FilterableLine = Pick<LedgerLineLike, "entryDate" | "description" | "reference" | "sourceType" | "sourceId"> & { lineDescription?: string | null };

/** Teks keterangan yang tampil di baris (keterangan baris jurnal, atau keterangan jurnal). */
export function ledgerLineLabel(l: Pick<FilterableLine, "description" | "lineDescription">): string {
  return (l.lineDescription || l.description || "").trim();
}

export function filterLedgerLines<T extends FilterableLine>(lines: T[], f: LedgerLineFilter): T[] {
  const start = f.range ? Date.parse(f.range.start) : null;
  const end = f.range ? Date.parse(f.range.end) : null;
  const q = (f.query ?? "").trim().toLowerCase();
  return lines.filter((l) => {
    if (start !== null && end !== null) {
      const at = Date.parse(l.entryDate);
      if (!(at >= start && at < end)) return false;
    }
    if (f.description && ledgerLineLabel(l) !== f.description) return false;
    if (q) {
      const hay = [ledgerLineLabel(l), l.description, l.reference ?? "", l.sourceType, l.sourceId ?? ""].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Pilihan dropdown keterangan: tiap keterangan berbeda + jumlah barisnya, terbanyak dulu. */
export function ledgerDescriptionOptions(lines: Pick<FilterableLine, "description" | "lineDescription">[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const l of lines) {
    const k = ledgerLineLabel(l);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Batas satu kali hapus massal — tiap jurnal dibatalkan satu per satu (jurnal pembalik + audit log). */
export const LEDGER_BULK_VOID_MAX = 200;
