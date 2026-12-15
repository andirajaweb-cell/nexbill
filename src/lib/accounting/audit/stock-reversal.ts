import { and, eq, inArray, isNotNull, like } from "drizzle-orm";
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
  const done = new Set(
    (
      await db
        .select({ reference: journalEntries.reference })
        .from(journalEntries)
        .where(and(eq(journalEntries.outletId, outletId), eq(journalEntries.status, "posted"), like(journalEntries.reference, `${MISPOST_REF_PREFIX}%`)))
    ).map((r) => r.reference)
  );
  const inventoryAccountId = await getMappedAccountId(outletId, "product", "inventory", "1161");
  const correctionAccountId = await getMappedAccountId(outletId, "product", "opname_correction", "3400");
  const lines = await db
    .select({ entryId: journalLines.journalEntryId, accountId: journalLines.accountId, debit: journalLines.debit, credit: journalLines.credit })
    .from(journalLines)
    .where(inArray(journalLines.journalEntryId, r2.map((r) => r.id)));
  const out: MispostedStockReversal[] = [];
  for (const e of r2) {
    if (done.has(`${MISPOST_REF_PREFIX}${e.id.slice(0, 8)}`)) continue;
    const own = lines.filter((l) => l.entryId === e.id && l.accountId !== inventoryAccountId).map((l) => ({ accountId: l.accountId, debit: Number(l.debit), credit: Number(l.credit) }));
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
      description: `Koreksi: pembatalan baris kartu stok membalik jurnal yang salah — ${m.description.replace(/^(\[VOID\]\s*)+/, "").slice(0, 120)}`,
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
