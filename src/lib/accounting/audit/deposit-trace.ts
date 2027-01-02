import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, journalLines, payments } from "@/db/schema";
import { getMappedAccountId } from "../account-mapping";
import { lockEntity, postJournal } from "../journal";
import { isPeriodLocked } from "../periods";

/*
 * Rincian saldo Deposit Pelanggan (2131) per transaksi, dan pemulihan jurnal DP yang ikut batal.
 *
 * BUG (diperbaiki 2027-01-02 di order-journal-correction.ts): koreksi order membatalkan semua jurnal
 * bersumber order itu, termasuk penerimaan DP (DEP-<id pembayaran>). postSalesJournal lalu memakai DP
 * itu lagi (Dr 2131), tetapi penerimaannya tidak pernah diposting ulang karena
 * payments.depositJournalEntryId masih terisi — 2131 minus dan Kas/Bank kurang sebesar DP.
 *
 * Pemulihan memposting jurnal DP yang sama (referensi, sumber, tanggal, akun) dan mengarahkan
 * pembayarannya ke jurnal baru, sehingga menekan tombolnya dua kali tidak menggandakan apa pun dan
 * refund/void order sesudahnya tetap membalik DP dengan benar.
 */

export interface DepositTraceRow {
  label: string;
  date: string;
  received: number;
  used: number;
  /** masuk − terpakai: minus = terpakai tanpa penerimaan, plus = DP belum terpakai. */
  net: number;
  reason: string;
}

export interface RestorableDeposit {
  entryId: string;
  paymentId: string;
  orderId: string;
  amount: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Murni: kenapa saldo DP sebuah transaksi tidak nol. */
export function depositReason(net: number, restorable: number, orderStatus: string | null): string {
  if (net < 0) {
    if (restorable >= -net - 0.5) return "jurnal penerimaan DP ikut batal saat order dikoreksi (bisa dipulihkan)";
    return orderStatus === null ? "bukan dari order — cek jurnalnya" : "DP terpakai melebihi yang tercatat masuk — cek manual";
  }
  if (orderStatus === "paid") return "sisa DP: tagihan akhir lebih kecil dari DP";
  if (orderStatus === "cancelled") return "order batal tetapi DP masih tercatat — cek manual";
  if (orderStatus === null) return "bukan dari order — cek jurnalnya";
  return "DP belum terpakai (sesi/tagihan belum selesai)";
}

async function findRestorableDeposits(outletId: string): Promise<RestorableDeposit[]> {
  // Hanya jurnal yang masih ditunjuk pembayaran DP sukses pada order yang tidak batal. Ini sekaligus
  // menyisihkan jurnal penyusutan (juga berawalan DEP-) dan DP yang memang direfund.
  const rows = (await db.execute(sql`
    SELECT je.id AS entry_id, p.id AS payment_id, p.order_id, p.amount::float AS amount
    FROM payments p
    JOIN journal_entries je ON je.id = p.deposit_journal_entry_id
    JOIN orders o ON o.id = p.order_id
    WHERE je.outlet_id = ${outletId} AND je.status = 'void' AND je.source_type = 'rental'
      AND p.kind = 'deposit' AND p.status = 'success' AND o.status <> 'cancelled'
      AND EXISTS (SELECT 1 FROM journal_entries r WHERE r.reversal_of_entry_id = je.id AND r.status = 'posted')
  `)) as unknown as { entry_id: string; payment_id: string; order_id: string; amount: number }[];
  return rows.map((r) => ({ entryId: r.entry_id, paymentId: r.payment_id, orderId: r.order_id, amount: Number(r.amount) }));
}

export async function traceCustomerDeposits(outletId: string): Promise<{ balance: number; rows: DepositTraceRow[]; restorable: RestorableDeposit[] }> {
  const accountId = await getMappedAccountId(outletId, "deposit", "customer_deposit", "2131");
  const restorable = await findRestorableDeposits(outletId);
  const restorableByOrder = new Map<string, number>();
  for (const d of restorable) restorableByOrder.set(d.orderId, (restorableByOrder.get(d.orderId) ?? 0) + d.amount);

  // Jurnal batal + pembaliknya saling menutup, jadi semuanya dijumlahkan (sama seperti Neraca).
  // "Masuk/terpakai" hanya dari jurnal yang masih berlaku supaya angkanya tidak menggelembung.
  const rows = (await db.execute(sql`
    SELECT COALESCE(je.source_id, je.id) AS source, MIN(je.entry_date) AS date, MIN(je.description) AS description,
           SUM(jl.credit - jl.debit)::float AS net,
           SUM(CASE WHEN je.status = 'posted' AND je.reversal_of_entry_id IS NULL THEN jl.credit ELSE 0 END)::float AS received,
           SUM(CASE WHEN je.status = 'posted' AND je.reversal_of_entry_id IS NULL THEN jl.debit ELSE 0 END)::float AS used
    FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id
    WHERE jl.account_id = ${accountId} AND je.outlet_id = ${outletId}
    GROUP BY 1
    HAVING ABS(SUM(jl.credit - jl.debit)) > 0.5
  `)) as unknown as { source: string; date: string; description: string; net: number; received: number; used: number }[];

  const statusOf = new Map<string, string>();
  for (let i = 0; i < rows.length; i += 500) {
    const ids = sql.join(rows.slice(i, i + 500).map((r) => sql`${r.source}`), sql`, `);
    for (const o of (await db.execute(sql`SELECT id, status FROM orders WHERE id IN (${ids})`)) as unknown as { id: string; status: string }[]) statusOf.set(o.id, o.status);
  }
  const out = rows
    .map((r) => {
      const status = statusOf.get(r.source) ?? null;
      const net = round(Number(r.net));
      return {
        label: status === null ? r.description : `Order ${r.source.slice(0, 8)}`,
        date: r.date,
        received: round(Number(r.received)),
        used: round(Number(r.used)),
        net,
        reason: depositReason(net, restorableByOrder.get(r.source) ?? 0, status),
      };
    })
    .sort((a, b) => a.net - b.net);
  return { balance: round(out.reduce((s, r) => s + r.net, 0)), rows: out, restorable };
}

export async function fixVoidedDeposits(outletId: string, staffUserId?: string): Promise<{ changed: number; amount: number }> {
  let changed = 0;
  let amount = 0;
  for (const d of await findRestorableDeposits(outletId)) {
    const restored = await db.transaction(async (tx) => {
      await lockEntity(tx, d.orderId);
      const [payment] = await tx.select().from(payments).where(eq(payments.id, d.paymentId)).limit(1);
      // Sudah dipulihkan/direfund oleh permintaan lain sejak daftar dibaca.
      if (!payment || payment.status !== "success" || payment.depositJournalEntryId !== d.entryId) return false;
      const [entry] = await tx.select().from(journalEntries).where(and(eq(journalEntries.id, d.entryId), eq(journalEntries.status, "void"))).limit(1);
      if (!entry) return false;
      const lines = await tx.select().from(journalLines).where(eq(journalLines.journalEntryId, entry.id));
      const locked = await isPeriodLocked(outletId, entry.entryDate, tx);
      const id = await postJournal(
        {
          outletId,
          entryDate: locked ? new Date().toISOString() : entry.entryDate,
          reference: entry.reference ?? undefined,
          description: entry.description,
          sourceType: "rental",
          sourceId: d.orderId,
          staffUserId,
          lines: lines.map((l) => ({ accountId: l.accountId, debit: l.debit, credit: l.credit, description: l.description ?? undefined })),
        },
        tx
      );
      await tx.update(payments).set({ depositJournalEntryId: id }).where(eq(payments.id, d.paymentId));
      return true;
    });
    if (!restored) continue;
    changed++;
    amount += d.amount;
  }
  return { changed, amount: round(amount) };
}
