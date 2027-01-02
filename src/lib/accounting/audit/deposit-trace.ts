/**
 * Audit: Jurnal deposit (DEP-xxx) yang ter-void oleh koreksi order.
 *
 * BUG (diperbaiki 2027-01-02 di order-journal-correction.ts):
 * `reverseOrderJournalForCorrection` menyaring berdasarkan sourceId + sourceType saja, sehingga
 * menangkap jurnal deposit (DEP-xxx) yang juga punya sourceId = orderId dan sourceType = "rental".
 * Saat jurnal DEP di-void, kasnya dan liabilitas 2131 ikut terhapus. Tapi `postDepositJournal`
 * tidak membuatnya lagi (idempotency guard: `payment.depositJournalEntryId` sudah diset). Repost
 * `postSalesJournal` lalu men-debit 2131 lagi untuk "Pemakaian uang muka" — hasilnya 2131 minus
 * karena kreditnya hilang.
 *
 * Fungsi ini menemukan semua DEP yang ter-void dan membuatkan jurnal koreksi untuk mengembalikan
 * saldo 2131 + kas.
 */

import { db } from "@/db/client";
import { journalEntries, journalLines } from "@/db/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { postJournal } from "../journal";

export interface VoidedDeposit {
  /** ID of the voided DEP journal entry */
  entryId: string;
  /** DEP reference (e.g. DEP-abc12345) */
  reference: string;
  /** Order/source ID */
  orderId: string;
  /** Entry date of the original DEP */
  entryDate: string;
  /** Description of the original DEP */
  description: string;
  /** Lines of the original DEP entry (to be mirrored in the correction) */
  lines: { accountId: string; debit: number; credit: number; description: string | null }[];
  /** Total deposit amount (the credit to 2131) */
  amount: number;
}

/**
 * Find voided DEP entries that were NOT replaced by a new posted DEP.
 *
 * A voided DEP with no replacement means `reverseOrderJournalForCorrection` killed it, and
 * `postDepositJournal`'s idempotency guard prevented re-creation → 2131 is missing the credit.
 */
export async function findVoidedDeposits(outletId: string): Promise<VoidedDeposit[]> {
  // Step 1: Find voided DEP entries (original, not the [VOID] counterpart)
  const voidedDeps = await db
    .select({
      id: journalEntries.id,
      reference: journalEntries.reference,
      sourceId: journalEntries.sourceId,
      entryDate: journalEntries.entryDate,
      description: journalEntries.description,
    })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.outletId, outletId),
        sql`${journalEntries.reference} like 'DEP-%'`,
        eq(journalEntries.status, "void"),
        sql`${journalEntries.description} not like '[VOID]%'`
      )
    );

  if (!voidedDeps.length) return [];

  const results: VoidedDeposit[] = [];

  for (const dep of voidedDeps) {
    // Step 2: Check if a replacement posted DEP exists with the same reference
    // (This shouldn't happen because of the idempotency guard, but check anyway)
    const [replacement] = await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.outletId, outletId),
          sql`${journalEntries.reference} = ${dep.reference}`,
          eq(journalEntries.status, "posted"),
          sql`${journalEntries.description} not like '[VOID]%'`
        )
      )
      .limit(1);

    if (replacement) continue; // Has a replacement — not broken

    // Step 3: Verify the void counterpart exists and is posted (confirming this was voided, not just deleted)
    const [voidCounterpart] = await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.outletId, outletId),
          eq(journalEntries.reversalOfEntryId, dep.id),
          eq(journalEntries.status, "posted")
        )
      )
      .limit(1);

    if (!voidCounterpart) continue; // No void counterpart — something else happened

    // Step 4: Get the original entry's lines so we can mirror them in the correction
    const lines = await db
      .select({
        accountId: journalLines.accountId,
        debit: journalLines.debit,
        credit: journalLines.credit,
        description: journalLines.description,
      })
      .from(journalLines)
      .where(eq(journalLines.journalEntryId, dep.id));

    // The deposit amount is the credit to 2131 (the liability line)
    const depositAmount = lines.reduce((sum, l) => sum + l.credit, 0);

    results.push({
      entryId: dep.id,
      reference: dep.reference!,
      orderId: dep.sourceId!,
      entryDate: dep.entryDate,
      description: dep.description,
      lines,
      amount: depositAmount,
    });
  }

  return results;
}

/**
 * Fix voided deposits by creating correction journals that mirror the original DEP entries.
 * This restores both the Kas/Bank debit (cash received) and the 2131 credit (deposit liability).
 */
export async function fixVoidedDeposits(outletId: string, staffUserId?: string): Promise<{ changed: number; amount: number }> {
  const voided = await findVoidedDeposits(outletId);
  let totalAmount = 0;

  for (const dep of voided) {
    // Mirror the original DEP lines exactly — Dr Kas/Bank, Cr 2131
    await postJournal({
      outletId,
      entryDate: dep.entryDate,
      reference: `KOREKSI-${dep.reference}`,
      description: `Koreksi: pulihkan jurnal deposit ${dep.reference} yang ter-void oleh koreksi order`,
      sourceType: "manual",
      sourceId: dep.orderId,
      staffUserId,
      lines: dep.lines.map((l) => ({
        accountId: l.accountId,
        debit: l.debit,
        credit: l.credit,
        description: l.description ?? undefined,
      })),
    });
    totalAmount += dep.amount;
  }

  return { changed: voided.length, amount: totalAmount };
}
