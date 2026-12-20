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

export async function findMispostedStockReversals(outletId: string): Promise<MispostedStockReversal[]> {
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
  if (!r1.length) return [];
  const r2 = await db
    .select({ id: journalEntries.id, entryDate: journalEntries.entryDate, description: journalEntries.description })
    .from(journalEntries)
    .where(and(eq(journalEntries.outletId, outletId), eq(journalEntries.status, "posted"), inArray(journalEntries.reversalOfEntryId, r1.map((r) => r.id))));
  if (!r2.length) return [];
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
