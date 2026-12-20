import { and, eq, inArray, isNotNull, like, or } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, journalLines } from "@/db/schema";
import { getMappedAccountId } from "../account-mapping";
import { postJournal } from "../journal";
import { isPeriodLocked } from "../periods";
import { REVERSAL_NOTE_PREFIX } from "@/lib/inventory/movement-reversal-rules";

/*
 * Bug 2026-12-15 — "Batalkan baris" di Kartu Stok untuk Penyesuaian Barang lama.
 *
 * Penyesuaian stok lama (Dr Persediaan / Cr 5340) sudah dipindah ke Koreksi Persediaan oleh
 * reclassifyOpnameJournals: jurnal asal di-void (ada jurnal PEMBALIK R1 dengan sourceId sama) lalu
 * diposting ulang ke 3400. reverseStockMovement mencari "jurnal posted dengan sourceId baris itu"
 * tanpa menyaring jurnal pembalik, sehingga yang dibatalkan adalah R1 — membatalkan pembalik berarti
 * menghidupkan lagi Cr 5340 (pendapatan semu di Laba Rugi, HPP jadi minus) sementara jurnal di 3400
 * tetap ada. Di outlet yang terdampak: laba terlalu besar, lalu Ekuitas Saldo Awal (3400) jatuh minus
 * saat Persediaan disamakan dengan stok.
 *
 * Koreksi: setiap jurnal R2 (pembalik dari R1 yang dibatalkan "Pembatalan baris dobel") — bagian di
 * luar Persediaan dipindah ke Koreksi Persediaan (3400) dengan tanggal yang sama (periode tertutup →
 * hari ini). Persediaan tidak disentuh: selisih Persediaan vs stok diurus pemeriksaan "Nilai
 * Persediaan vs stok". Idempoten lewat referensi KOREKSI-BTL-<id R2>.
 */

export interface MispostedStockReversal {
  entryId: string;
  entryDate: string;
  description: string;
  /** Baris R2 di luar akun Persediaan (yang membuat Laba Rugi salah). */
  lines: { accountId: string; debit: number; credit: number }[];
  /** Nilai yang dipindah (Σ kredit baris non-Persediaan − Σ debit), positif = Laba Rugi terlalu besar. */
  amount: number;
}

const round = (n: number) => Math.round(n * 100) / 100;
export const MISPOST_REF_PREFIX = "KOREKSI-BTL-";

/** Murni: baris jurnal koreksi — membalik baris non-Persediaan R2, lawannya akun Koreksi Persediaan. */
export function misplacedReversalCorrection(lines: { accountId: string; debit: number; credit: number }[], correctionAccountId: string) {
  const out: { accountId: string; debit: number; credit: number; description: string }[] = [];
  let net = 0; // + = kredit bersih yang harus dipindah ke Koreksi Persediaan
  for (const l of lines) {
    if (l.accountId === correctionAccountId) continue;
    const d = round(l.credit - l.debit);
    if (Math.abs(d) < 0.01) continue;
    out.push({ accountId: l.accountId, debit: d > 0 ? d : 0, credit: d < 0 ? -d : 0, description: "Koreksi pembatalan kartu stok (salah jurnal)" });
    net += d;
  }
  net = round(net);
  if (Math.abs(net) >= 0.01) out.push({ accountId: correctionAccountId, debit: net < 0 ? -net : 0, credit: net > 0 ? net : 0, description: "Koreksi persediaan" });
  return { lines: out, amount: net };
}

async function loadR2Context(outletId: string) {
  // R1 = jurnal pembalik yang ikut dibatalkan oleh "Batalkan baris" kartu stok.
  const r1 = await db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.outletId, outletId),
        eq(journalEntries.sourceType, "inventory_adjustment"),
        eq(journalEntries.status, "void"),
        isNotNull(journalEntries.reversalOfEntryId),
        like(journalEntries.voidReason, `${REVERSAL_NOTE_PREFIX}%`)
      )
    );
  if (!r1.length) return null;
  const r2 = await db
    .select({ id: journalEntries.id, entryDate: journalEntries.entryDate, description: journalEntries.description })
    .from(journalEntries)
    .where(and(eq(journalEntries.outletId, outletId), eq(journalEntries.status, "posted"), inArray(journalEntries.reversalOfEntryId, r1.map((r) => r.id))));
  if (!r2.length) return null;
  const inventoryAccountId = await getMappedAccountId(outletId, "product", "inventory", "1161");
  const correctionAccountId = await getMappedAccountId(outletId, "product", "opname_correction", "3400");
  // Sisa dampak per R2 dihitung dari SEMUA jurnal yang terkait dengannya (R2 sendiri + jurnal
  // bersumber R2: koreksi KOREKSI-BTL, pembaliknya, dan posting ulangnya), apa pun statusnya —
  // pasangan batal+pembalik saling menutup. Dulu cukup "sudah ada jurnal KOREKSI-BTL", sehingga
  // koreksi yang kemudian dibatalkan (tombol "Pindahkan ke Koreksi Persediaan" / Hapus jurnal ganda,
  // 2026-12-20) tidak terdeteksi lagi padahal 5340 kembali minus.
  const r2Ids = r2.map((r) => r.id);
  const related: { id: string; sourceId: string | null }[] = [];
  for (let i = 0; i < r2Ids.length; i += 500) {
    const chunk = r2Ids.slice(i, i + 500);
    related.push(
      ...(await db
        .select({ id: journalEntries.id, sourceId: journalEntries.sourceId })
        .from(journalEntries)
        .where(and(eq(journalEntries.outletId, outletId), or(inArray(journalEntries.id, chunk), inArray(journalEntries.sourceId, chunk)))))
    );
  }
  const ownerOf = new Map<string, string>();
  for (const j of related) ownerOf.set(j.id, r2Ids.includes(j.id) ? j.id : (j.sourceId as string));
  const lines: { entryId: string; accountId: string; debit: number; credit: number }[] = [];
  const relIds = [...ownerOf.keys()];
  for (let i = 0; i < relIds.length; i += 500) {
    lines.push(
      ...(await db
        .select({ entryId: journalLines.journalEntryId, accountId: journalLines.accountId, debit: journalLines.debit, credit: journalLines.credit })
        .from(journalLines)
        .where(inArray(journalLines.journalEntryId, relIds.slice(i, i + 500))))
    );
  }
  return { r2, ownerOf, lines, inventoryAccountId, correctionAccountId };
}

export async function findMispostedStockReversals(outletId: string): Promise<MispostedStockReversal[]> {
  const ctx = await loadR2Context(outletId);
  if (!ctx) return [];
  const { r2, ownerOf, lines, inventoryAccountId, correctionAccountId } = ctx;
  const out: MispostedStockReversal[] = [];
  for (const e of r2) {
    const net = new Map<string, number>();
    for (const l of lines) {
      if (ownerOf.get(l.entryId) !== e.id || l.accountId === inventoryAccountId || l.accountId === correctionAccountId) continue;
      net.set(l.accountId, (net.get(l.accountId) ?? 0) + Number(l.credit) - Number(l.debit));
    }
    const own = [...net].filter(([, v]) => Math.abs(v) >= 0.01).map(([accountId, v]) => ({ accountId, debit: v < 0 ? round(-v) : 0, credit: v > 0 ? round(v) : 0 }));
    const { amount } = misplacedReversalCorrection(own, correctionAccountId);
    if (Math.abs(amount) < 0.01) continue;
    out.push({ entryId: e.id, entryDate: e.entryDate, description: e.description, lines: own, amount });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export async function fixMispostedStockReversals(outletId: string, staffUserId?: string): Promise<{ changed: number; amount: number }> {
  const list = await findMispostedStockReversals(outletId);
  const correctionAccountId = await getMappedAccountId(outletId, "product", "opname_correction", "3400");
  let changed = 0;
  let amount = 0;
  for (const m of list) {
    const { lines, amount: net } = misplacedReversalCorrection(m.lines, correctionAccountId);
    if (!lines.length) continue;
    const locked = await isPeriodLocked(outletId, m.entryDate);
    await postJournal({
      outletId,
      entryDate: locked ? new Date().toISOString() : m.entryDate,
      reference: `${MISPOST_REF_PREFIX}${m.entryId.slice(0, 8)}`,
      // id R2 di keterangan: jurnal koreksi untuk produk & nominal yang sama tidak lagi tampak "ganda".
      description: `Koreksi: pembatalan baris kartu stok membalik jurnal yang salah (${m.entryId.slice(0, 8)}) — ${m.description.replace(/^(\[VOID\]\s*)+/, "").slice(0, 120)}`,
      sourceType: "inventory_adjustment",
      sourceId: m.entryId,
      staffUserId,
      lines,
    });
    changed++;
    amount += net;
  }
  return { changed, amount: round(amount) };
}

/* ---------------------- Tanggal koreksi Persediaan (Neraca per bulan, 2026-12-20) ---------------------- */

/*
 * Jurnal pembalik R2 yang hidup lagi juga mendebit Persediaan (1161) pada tanggal aslinya (mis.
 * 11 Nov), padahal baris stoknya sudah dibatalkan pada tanggal yang sama. Kelebihan itu baru
 * terhapus oleh tombol Audit "Samakan Persediaan" pada 15 Des — jadi Neraca akhir Desember benar,
 * tetapi Neraca November menampilkan Persediaan & Ekuitas Saldo Awal terlalu besar (± Rp7 juta).
 *
 * Koreksi: per R2, Persediaan dikreditkan pada tanggal R2 (lawan 3400); lalu jumlah yang sama
 * dikembalikan pada tanggal jurnal Audit "Samakan Persediaan" sesudahnya, yang dulu sudah
 * menurunkannya. Neraca akhir tidak berubah; hanya bulan tempat koreksi itu dicatat yang benar.
 */
export const TIMING_REF_PREFIX = "KOREKSI-INV-";
export const TIMING_OFFSET_REF_PREFIX = "KOREKSI-INV-AUDIT-";

export interface InventoryTimingPlan {
  corrections: { r2Id: string; entryDate: string; description: string; amount: number }[];
  offsets: { auditId: string; entryDate: string; amount: number }[];
  total: number;
}

/** Murni: bagi total koreksi ke jurnal Audit yang menurunkan Persediaan sesudah tanggal koreksi pertama. */
export function allocateAuditOffsets(
  total: number,
  firstDate: string,
  audits: { id: string; entryDate: string; inventoryCredit: number; alreadyOffset: number }[]
): { auditId: string; entryDate: string; amount: number }[] {
  let left = round(total);
  const out: { auditId: string; entryDate: string; amount: number }[] = [];
  for (const a of [...audits].sort((x, y) => x.entryDate.localeCompare(y.entryDate))) {
    if (left < 0.01) break;
    if (a.entryDate < firstDate) continue;
    const room = round(a.inventoryCredit - a.alreadyOffset);
    if (room < 0.01) continue;
    const amt = round(Math.min(room, left));
    out.push({ auditId: a.id, entryDate: a.entryDate, amount: amt });
    left = round(left - amt);
  }
  return out;
}

export async function findInventoryTimingCorrections(outletId: string): Promise<InventoryTimingPlan> {
  const ctx = await loadR2Context(outletId);
  if (!ctx) return { corrections: [], offsets: [], total: 0 };
  const { r2, ownerOf, lines, inventoryAccountId } = ctx;
  const corrections: InventoryTimingPlan["corrections"] = [];
  for (const e of r2) {
    let inv = 0;
    for (const l of lines) if (ownerOf.get(l.entryId) === e.id && l.accountId === inventoryAccountId) inv += Number(l.debit) - Number(l.credit);
    inv = round(inv);
    if (inv >= 0.01) corrections.push({ r2Id: e.id, entryDate: e.entryDate, description: e.description, amount: inv });
  }
  const total = round(corrections.reduce((s, c) => s + c.amount, 0));
  if (total < 0.01) return { corrections: [], offsets: [], total: 0 };
  const firstDate = corrections.map((c) => c.entryDate).sort()[0];
  const audits = await db
    .select({ id: journalEntries.id, entryDate: journalEntries.entryDate })
    .from(journalEntries)
    .where(and(eq(journalEntries.outletId, outletId), eq(journalEntries.status, "posted"), like(journalEntries.reference, "AUDIT-PERSEDIAAN%")));
  const auditCredit = new Map<string, number>();
  if (audits.length) {
    for (const l of await db
      .select({ entryId: journalLines.journalEntryId, accountId: journalLines.accountId, debit: journalLines.debit, credit: journalLines.credit })
      .from(journalLines)
      .where(inArray(journalLines.journalEntryId, audits.map((a) => a.id))))
      if (l.accountId === inventoryAccountId) auditCredit.set(l.entryId, (auditCredit.get(l.entryId) ?? 0) + Number(l.credit) - Number(l.debit));
  }
  const offsetDone = new Map<string, number>();
  const prior = await db
    .select({ id: journalEntries.id, sourceId: journalEntries.sourceId })
    .from(journalEntries)
    .where(and(eq(journalEntries.outletId, outletId), eq(journalEntries.status, "posted"), like(journalEntries.reference, `${TIMING_OFFSET_REF_PREFIX}%`)));
  if (prior.length) {
    for (const l of await db
      .select({ entryId: journalLines.journalEntryId, accountId: journalLines.accountId, debit: journalLines.debit })
      .from(journalLines)
      .where(inArray(journalLines.journalEntryId, prior.map((p) => p.id)))) {
      const src = prior.find((p) => p.id === l.entryId)?.sourceId;
      if (src && l.accountId === inventoryAccountId) offsetDone.set(src, (offsetDone.get(src) ?? 0) + Number(l.debit));
    }
  }
  const offsets = allocateAuditOffsets(
    total,
    firstDate,
    audits.map((a) => ({ id: a.id, entryDate: a.entryDate, inventoryCredit: auditCredit.get(a.id) ?? 0, alreadyOffset: offsetDone.get(a.id) ?? 0 }))
  );
  return { corrections, offsets, total };
}

export async function fixInventoryTimingCorrections(outletId: string, staffUserId?: string): Promise<{ changed: number; amount: number }> {
  const plan = await findInventoryTimingCorrections(outletId);
  if (!plan.corrections.length) return { changed: 0, amount: 0 };
  const inventoryAccountId = await getMappedAccountId(outletId, "product", "inventory", "1161");
  const correctionAccountId = await getMappedAccountId(outletId, "product", "opname_correction", "3400");
  let changed = 0;
  for (const c of plan.corrections) {
    const locked = await isPeriodLocked(outletId, c.entryDate);
    await postJournal({
      outletId,
      entryDate: locked ? new Date().toISOString() : c.entryDate,
      reference: `${TIMING_REF_PREFIX}${c.r2Id.slice(0, 8)}`,
      description: `Koreksi Persediaan pada tanggal asalnya (${c.r2Id.slice(0, 8)}) — ${c.description.replace(/^(\[VOID\]\s*)+/, "").slice(0, 120)}`,
      sourceType: "inventory_adjustment",
      sourceId: c.r2Id,
      staffUserId,
      lines: [
        { accountId: correctionAccountId, debit: c.amount, credit: 0, description: "Koreksi persediaan" },
        { accountId: inventoryAccountId, debit: 0, credit: c.amount, description: "Persediaan dikoreksi (baris stok sudah dibatalkan)" },
      ],
    });
    changed++;
  }
  for (const o of plan.offsets) {
    const locked = await isPeriodLocked(outletId, o.entryDate);
    await postJournal({
      outletId,
      entryDate: locked ? new Date().toISOString() : o.entryDate,
      reference: `${TIMING_OFFSET_REF_PREFIX}${o.auditId.slice(0, 8)}`,
      description: `Pemindahan tanggal: bagian koreksi Audit Persediaan ini sudah dicatat pada tanggal asalnya (${o.auditId.slice(0, 8)})`,
      sourceType: "inventory_adjustment",
      sourceId: o.auditId,
      staffUserId,
      lines: [
        { accountId: inventoryAccountId, debit: o.amount, credit: 0, description: "Persediaan (pemindahan tanggal koreksi)" },
        { accountId: correctionAccountId, debit: 0, credit: o.amount, description: "Koreksi persediaan" },
      ],
    });
    changed++;
  }
  return { changed, amount: plan.total };
}
