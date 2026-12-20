import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, purchaseInvoices, purchasePayments } from "@/db/schema";
import { voidJournal } from "../journal";
import { postPurchasePaymentJournal } from "../postings";

/*
 * Pembayaran hutang supplier yang tanggalnya pindah karena invoice diedit (bug 2026-12-20).
 *
 * Dulu setiap edit invoice yang sudah lunas membatalkan jurnal pembayarannya lalu mencatat baris
 * pembayaran BARU bertanggal hari edit. Akibatnya Neraca bulan-bulan sebelumnya menampilkan Utang
 * Supplier yang sudah lunas (mis. Utang Rp5,6 juta per 31 Oktober) dan Kas/Bank terlalu besar,
 * sementara semua pelunasannya menumpuk di tanggal edit.
 *
 * Koreksi: baris pembayaran aktif yang lebih baru dari pembayaran asli invoice itu dikembalikan ke
 * tanggal pembayaran asli (baris riwayat tertua), jurnalnya dibatalkan lalu dicatat ulang pada
 * tanggal itu. Nominal, metode, dan akun kas tidak berubah.
 */

export interface MisdatedPayment {
  paymentId: string;
  invoiceId: string;
  invoiceNumber: string | null;
  amount: number;
  currentDate: string;
  originalDate: string;
}

/** Murni: baris aktif yang tanggalnya lebih baru dari pembayaran asli (baris riwayat tertua). */
export function planPaymentRedating(
  rows: { id: string; paidAt: string; active: boolean }[]
): { id: string; from: string; to: string }[] {
  const history = rows.filter((r) => !r.active).sort((a, b) => a.paidAt.localeCompare(b.paidAt));
  if (!history.length) return [];
  const active = rows.filter((r) => r.active).sort((a, b) => a.paidAt.localeCompare(b.paidAt));
  const out: { id: string; from: string; to: string }[] = [];
  active.forEach((r, i) => {
    const target = history[Math.min(i, history.length - 1)].paidAt;
    if (Date.parse(r.paidAt) - Date.parse(target) > 60_000) out.push({ id: r.id, from: r.paidAt, to: target });
  });
  return out;
}

export async function findMisdatedPurchasePayments(outletId: string): Promise<MisdatedPayment[]> {
  const invoices = await db
    .select({ id: purchaseInvoices.id, number: purchaseInvoices.invoiceNumber })
    .from(purchaseInvoices)
    .where(and(eq(purchaseInvoices.outletId, outletId), ne(purchaseInvoices.status, "cancelled")));
  if (!invoices.length) return [];
  const pays: (typeof purchasePayments.$inferSelect)[] = [];
  const ids = invoices.map((i) => i.id);
  for (let i = 0; i < ids.length; i += 500) pays.push(...(await db.select().from(purchasePayments).where(inArray(purchasePayments.purchaseInvoiceId, ids.slice(i, i + 500)))));
  const journalIds = pays.map((p) => p.journalEntryId).filter((x): x is string => !!x);
  const posted = new Set<string>();
  for (let i = 0; i < journalIds.length; i += 500) {
    for (const r of await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(and(inArray(journalEntries.id, journalIds.slice(i, i + 500)), eq(journalEntries.status, "posted"))))
      posted.add(r.id);
  }
  const numberOf = new Map(invoices.map((i) => [i.id, i.number]));
  const byInvoice = new Map<string, typeof pays>();
  for (const p of pays) byInvoice.set(p.purchaseInvoiceId, [...(byInvoice.get(p.purchaseInvoiceId) ?? []), p]);
  const out: MisdatedPayment[] = [];
  for (const [invoiceId, list] of byInvoice) {
    const plan = planPaymentRedating(list.map((p) => ({ id: p.id, paidAt: p.paidAt, active: !p.journalEntryId || posted.has(p.journalEntryId) })));
    for (const m of plan) {
      const p = list.find((x) => x.id === m.id)!;
      out.push({ paymentId: p.id, invoiceId, invoiceNumber: numberOf.get(invoiceId) ?? null, amount: p.amount, currentDate: m.from, originalDate: m.to });
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export async function fixMisdatedPurchasePayments(outletId: string): Promise<{ changed: number; amount: number }> {
  const list = await findMisdatedPurchasePayments(outletId);
  let changed = 0;
  let amount = 0;
  for (const m of list) {
    await db.transaction(async (tx) => {
      const [p] = await tx.select().from(purchasePayments).where(eq(purchasePayments.id, m.paymentId)).limit(1);
      if (!p) return;
      if (p.journalEntryId) await voidJournal(p.journalEntryId, "Tanggal pembayaran dikembalikan ke tanggal pelunasan asli (koreksi edit invoice)", tx);
      await tx.update(purchasePayments).set({ paidAt: m.originalDate }).where(eq(purchasePayments.id, p.id));
      await postPurchasePaymentJournal(p.id, tx);
    });
    changed++;
    amount += m.amount;
  }
  return { changed, amount: Math.round(amount) };
}
