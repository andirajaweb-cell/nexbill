/*
 * Pelacak selisih Persediaan (2026-12-20) — aturan murni.
 *
 * Saldo Koreksi Persediaan (3400) yang minus bukan selalu selisih fisik. Identitasnya:
 *   Σ Belanja − Σ HPP tercatat − stok akhir = Σ jurnal Persediaan lain (opname, penyesuaian, Audit).
 * Bila HPP order tercatat lebih kecil dari nilai barang yang benar-benar keluar (barang terjual saat
 * stok minus / sebelum ada harga modal, atau harga faktur belanja dikoreksi sesudah barangnya
 * terjual), Persediaan di buku besar tertinggal lebih besar dari nilai stok, lalu tombol Audit
 * "Samakan Persediaan" menurunkannya ke 3400 — HPP-nya tidak pernah masuk Laba Rugi.
 *
 * Cara melacak: setiap produk diputar ulang (rata-rata tertimbang, urut tanggal transaksi) sehingga
 * setiap baris kartu stok punya nilai rupiah. Barang yang keluar saat stok ≤ 0 dinilai ketika
 * stoknya terisi oleh barang masuk berikutnya (harga barang masuk itu). Nilai itu dikumpulkan per
 * dokumen (order, faktur, opname, …) lalu dibandingkan dengan jurnal Persediaan dokumennya.
 */

export type TraceKind =
  | "order" // order lunas/sebagian — HPP-nya bisa dikoreksi
  | "order_cancelled"
  | "order_unpaid"
  | "deleted_order"
  | "purchase"
  | "opname"
  | "adjustment"
  | "waste"
  | "opening"
  | "revaluation";

export interface TraceMovement {
  id: string;
  type: string;
  /** Bertanda: + masuk, − keluar; 0 = perubahan harga modal manual (unitCost = harga baru). */
  qty: number;
  unitCost: number | null;
  effectiveAt: string;
  createdAt: string;
  /** Kunci dokumen, mis. "order:<id>", "purchase:<id>", "adj:<id>". */
  bucket: string;
}

export interface BucketValue {
  /** Nilai barang keluar (rupiah, positif). */
  out: number;
  /** Nilai barang masuk (rupiah, positif). */
  in: number;
  /** Unit keluar saat stok ≤ 0 (dinilai belakangan saat stok terisi). */
  unitsShort: number;
  /** Bagian unitsShort yang saat itu belum punya harga modal sama sekali. */
  unitsNoCost: number;
  unitsOut: number;
}

export interface ProductReplay {
  buckets: Map<string, BucketValue>;
  qty: number;
  avg: number;
  /** Nilai stok akhir hasil putar ulang (stok minus dinilai 0, sama seperti nilai stok di Neraca). */
  value: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function bucketOf(map: Map<string, BucketValue>, key: string): BucketValue {
  let b = map.get(key);
  if (!b) {
    b = { out: 0, in: 0, unitsShort: 0, unitsNoCost: 0, unitsOut: 0 };
    map.set(key, b);
  }
  return b;
}

/**
 * Putar ulang satu produk. `fallbackCost` = harga modal produk sekarang, dipakai untuk barang masuk
 * tanpa harga (baris lama) bila belum ada dasar harga sama sekali — sama dengan replayCostPrice.
 */
export function replayProductValue(moves: TraceMovement[], fallbackCost: number): ProductReplay {
  const sorted = [...moves].sort(
    (a, b) => Date.parse(a.effectiveAt) - Date.parse(b.effectiveAt) || Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)
  );
  const buckets = new Map<string, BucketValue>();
  let qty = 0;
  let avg = 0;
  let basisKnown = false;
  // Unit yang keluar saat stok kosong, menunggu dinilai oleh barang masuk berikutnya (FIFO).
  const pending: { bucket: string; units: number; noCost: boolean }[] = [];

  for (const m of sorted) {
    if (m.qty === 0) {
      if (m.unitCost != null) {
        const b = bucketOf(buckets, m.bucket);
        const delta = Math.max(qty, 0) * (m.unitCost - avg);
        if (delta >= 0) b.in += delta;
        else b.out += -delta;
        avg = m.unitCost;
        basisKnown = true;
      }
      continue;
    }
    const b = bucketOf(buckets, m.bucket);
    if (m.qty > 0) {
      const cost = m.unitCost ?? (basisKnown ? avg : fallbackCost);
      basisKnown = true;
      b.in += m.qty * cost;
      let left = m.qty;
      // Isi dulu stok minus: barang yang sudah keluar dinilai dengan harga barang masuk ini.
      while (left > 0 && pending.length) {
        const p = pending[0];
        const take = Math.min(left, p.units);
        bucketOf(buckets, p.bucket).out += take * cost;
        p.units -= take;
        left -= take;
        if (p.units <= 0) pending.shift();
      }
      const onHand = Math.max(qty, 0);
      if (left > 0) avg = onHand + left > 0 ? (onHand * avg + left * cost) / (onHand + left) : cost;
      qty += m.qty;
    } else {
      const units = -m.qty;
      const fromStock = Math.min(units, Math.max(qty, 0));
      b.unitsOut += units;
      b.out += fromStock * avg;
      const short = units - fromStock;
      if (short > 0) {
        b.unitsShort += short;
        if (!basisKnown) b.unitsNoCost += short;
        pending.push({ bucket: m.bucket, units: short, noCost: !basisKnown });
      }
      qty += m.qty;
    }
  }
  // Stok yang masih minus: belum pernah terisi — dinilai dengan harga modal terakhir (seperti HPP-nya
  // dulu dicatat), supaya tidak dianggap HPP kurang.
  const lastCost = basisKnown ? avg : fallbackCost;
  for (const p of pending) bucketOf(buckets, p.bucket).out += p.units * lastCost;
  for (const v of buckets.values()) {
    v.out = r2(v.out);
    v.in = r2(v.in);
  }
  return { buckets, qty, avg: r2(avg), value: r2(Math.max(qty, 0) * avg) };
}

export interface OrderHppRow {
  orderId: string;
  period: string;
  /** Nilai barang keluar bersih untuk order ini (keluar − kembali). */
  expected: number;
  /** HPP yang tercatat di jurnal (kredit Persediaan bersih). */
  recorded: number;
  /** expected − recorded; + = HPP kurang dicatat. */
  diff: number;
  /** Bagian `expected` per kategori produk (untuk memilih akun HPP). */
  byCategory: Record<string, number>;
}

export interface MonthHppPlan {
  period: string;
  target: number;
  already: number;
  delta: number;
  orders: number;
  /** Pembagian delta per kategori produk. */
  byCategory: Record<string, number>;
}

/**
 * Murni: kelompokkan selisih HPP per bulan, kurangi koreksi yang sudah dibuat (idempoten), dan bagi
 * sisanya per kategori produk sesuai porsi nilai barangnya.
 */
export function planMonthlyHpp(rows: OrderHppRow[], already: Map<string, number>, minAbs = 1): MonthHppPlan[] {
  const months = new Map<string, { target: number; orders: number; cat: Record<string, number> }>();
  for (const r of rows) {
    if (Math.abs(r.diff) < 0.5) continue;
    const m = months.get(r.period) ?? { target: 0, orders: 0, cat: {} };
    m.target += r.diff;
    m.orders++;
    const tot = Object.values(r.byCategory).reduce((s, v) => s + Math.abs(v), 0);
    const cats = Object.entries(r.byCategory);
    if (tot > 0) for (const [c, v] of cats) m.cat[c] = (m.cat[c] ?? 0) + (r.diff * Math.abs(v)) / tot;
    else m.cat[cats[0]?.[0] ?? "other"] = (m.cat[cats[0]?.[0] ?? "other"] ?? 0) + r.diff;
    months.set(r.period, m);
  }
  for (const p of already.keys()) if (!months.has(p)) months.set(p, { target: 0, orders: 0, cat: {} });
  const out: MonthHppPlan[] = [];
  for (const [period, m] of [...months].sort((a, b) => a[0].localeCompare(b[0]))) {
    const target = r2(m.target);
    const done = r2(already.get(period) ?? 0);
    const delta = r2(target - done);
    const byCategory: Record<string, number> = {};
    if (Math.abs(delta) >= minAbs) {
      const tot = Object.values(m.cat).reduce((s, v) => s + v, 0);
      const entries = Object.entries(m.cat).filter(([, v]) => Math.abs(v) >= 0.005);
      if (entries.length && Math.abs(tot) >= 0.01) {
        let used = 0;
        entries.forEach(([c, v], i) => {
          const amt = i === entries.length - 1 ? r2(delta - used) : r2((delta * v) / tot);
          used = r2(used + amt);
          byCategory[c] = r2((byCategory[c] ?? 0) + amt);
        });
      } else byCategory[entries[0]?.[0] ?? "other"] = delta;
    }
    out.push({ period, target, already: done, delta: Math.abs(delta) >= minAbs ? delta : 0, orders: m.orders, byCategory });
  }
  return out;
}

/** Murni: kelompokkan baris kartu stok ke dokumennya. */
export function classifyMovement(
  m: { id: string; type: string; qty: number; note: string | null; refId: string | null },
  docs: { orderStatus: Map<string, string>; invoiceIds: Set<string>; opnameIds: Set<string>; movementIds: Set<string> }
): { kind: TraceKind; bucket: string } {
  const note = m.note ?? "";
  const ref = m.refId;
  if (m.qty === 0) return { kind: "revaluation", bucket: `reval:${m.id}` };
  if (ref && docs.orderStatus.has(ref)) {
    const st = docs.orderStatus.get(ref);
    const kind: TraceKind = st === "paid" || st === "partial" ? "order" : st === "cancelled" ? "order_cancelled" : "order_unpaid";
    return { kind, bucket: `${kind}:${ref}` };
  }
  if (ref && docs.invoiceIds.has(ref)) return { kind: "purchase", bucket: `purchase:${ref}` };
  if (m.type === "purchase_in") return { kind: "purchase", bucket: `purchase:${ref ?? m.id}` };
  if (ref && docs.opnameIds.has(ref)) return { kind: "opname", bucket: `opname:${ref}` };
  if (/^(stock opname|koreksi stock opname|pembatalan stock opname)/i.test(note)) return { kind: "opname", bucket: `opname:${note.slice(0, 40)}` };
  if (/^(stok awal|saldo awal kartu stok)/i.test(note)) return { kind: "opening", bucket: `opening:${m.id}` };
  if (m.type === "waste") return { kind: "waste", bucket: `waste:${m.id}` };
  // Ref ke order yang sudah dihapus permanen (bukan id baris kartu stok / dokumen lain).
  if (ref && !docs.movementIds.has(ref) && (m.type === "sale_out" || note.startsWith("Hapus transaksi"))) return { kind: "deleted_order", bucket: `deleted_order:${ref}` };
  return { kind: "adjustment", bucket: `adj:${m.id}` };
}

export const HPP_FIX_REF_PREFIX = "KOREKSI-HPP-";

/** Tanggal jurnal koreksi untuk satu bulan: akhir bulan itu (tengah hari UTC), atau sekarang untuk bulan berjalan. */
export function hppFixEntryDate(period: string, nowIso: string): string {
  if (nowIso.slice(0, 7) <= period) return nowIso;
  const [y, m] = period.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${period}-${String(last).padStart(2, "0")}T12:00:00.000Z`;
}
