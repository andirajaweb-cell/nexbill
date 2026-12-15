import { NextRequest, NextResponse } from "next/server";
import { and, between, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, journalLines } from "@/db/schema";
import { getSession } from "@/lib/auth/session";
import { describeError } from "@/lib/api/error";
import { voidJournal } from "@/lib/accounting/journal";
import { DUPLICATE_WINDOW_MS, ledgerVoidPolicy, likelyDuplicateIds } from "@/lib/accounting/ledger-actions";
import { logAudit } from "@/lib/audit/log";

/**
 * "Hapus" satu jurnal dari rincian akun Neraca / Laba Rugi (AccountLedgerModal).
 *
 * Tidak pernah menghapus baris: voidJournal memposting jurnal pembalik bertanggal sama dan menandai
 * jurnal asal "void" — saldo kembali seperti sebelum jurnal itu ada, jejaknya tetap di tab Jurnal.
 * Hanya Owner/Superuser, dan hanya untuk jurnal manual & koreksi persediaan (ledgerVoidPolicy):
 * jurnal ganda dari stock opname / penyesuaian stok adalah penyebab Ekuitas Saldo Awal (3400) minus.
 * Jurnal lain dibatalkan lewat modul asalnya supaya dokumen asal ikut batal.
 *
 * Stok TIDAK diubah. Untuk membatalkan stok sekaligus, hapus stock opname-nya dari Riwayat Stock Opname.
 * Body: { journalEntryId, reason }
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (session.role !== "owner" && session.role !== "superuser") {
      return NextResponse.json({ error: "Hanya Owner/Superuser yang bisa menghapus jurnal dari rincian akun." }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const journalEntryId = typeof body.journalEntryId === "string" ? body.journalEntryId : "";
    const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 200) : "Dihapus dari rincian akun";
    const [entry] = journalEntryId ? await db.select().from(journalEntries).where(eq(journalEntries.id, journalEntryId)).limit(1) : [];
    if (!entry || entry.outletId !== session.outletId) return NextResponse.json({ error: "Jurnal tidak ditemukan." }, { status: 404 });

    const isDuplicate = entry.sourceType === "inventory_adjustment" ? await isDuplicateInventoryJournal(entry) : false;
    const policy = ledgerVoidPolicy({ sourceType: entry.sourceType, status: entry.status as "posted" | "void", isReversal: !!entry.reversalOfEntryId }, { isDuplicate });
    if (policy === "none") return NextResponse.json({ error: "Jurnal ini sudah dibatalkan atau merupakan jurnal pembalik." }, { status: 400 });
    if (policy === "source" && entry.sourceType === "inventory_adjustment") {
      return NextResponse.json(
        {
          error:
            "Jurnal persediaan ini mengikuti perubahan stok. Kalau hanya jurnalnya yang dihapus, stok dan Persediaan di Neraca jadi tidak sama — batalkan barisnya dari Kartu Stok (Inventory Control) atau Riwayat Stock Opname supaya stok ikut kembali.",
        },
        { status: 400 }
      );
    }
    if (policy === "source") {
      return NextResponse.json({ error: "Jurnal ini berasal dari transaksi lain — batalkan lewat halaman asalnya (tombol Buka) supaya dokumennya ikut batal." }, { status: 400 });
    }

    const lines = await db.select({ accountId: journalLines.accountId, debit: journalLines.debit, credit: journalLines.credit }).from(journalLines).where(eq(journalLines.journalEntryId, entry.id));
    await voidJournal(entry.id, `${reason} (oleh pemilik dari rincian akun)`);
    await logAudit({
      outletId: session.outletId,
      staffUserId: session.sub,
      action: "ledger_journal_void",
      entityType: "journal_entry",
      entityId: entry.id,
      before: { reference: entry.reference, description: entry.description, sourceType: entry.sourceType, sourceId: entry.sourceId, entryDate: entry.entryDate, lines },
      after: { status: "void", reason },
    });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}

/**
 * Sama dengan likelyDuplicateIds di rincian akun, tapi dihitung di server: jurnal persediaan lain yang
 * referensinya sama, atau tercatat dalam ±2 menit, dibandingkan per total debit jurnal.
 */
async function isDuplicateInventoryJournal(entry: typeof journalEntries.$inferSelect): Promise<boolean> {
  const at = Date.parse(entry.entryDate);
  if (!Number.isFinite(at)) return false;
  const from = new Date(at - DUPLICATE_WINDOW_MS).toISOString();
  const to = new Date(at + DUPLICATE_WINDOW_MS).toISOString();
  const rows = await db
    .select({
      journalEntryId: journalEntries.id,
      entryDate: journalEntries.entryDate,
      reference: journalEntries.reference,
      description: journalEntries.description,
      sourceType: journalEntries.sourceType,
      sourceId: journalEntries.sourceId,
      amount: sql<number>`coalesce(sum(${journalLines.debit}), 0)::float`,
    })
    .from(journalEntries)
    .innerJoin(journalLines, eq(journalLines.journalEntryId, journalEntries.id))
    .where(
      and(
        eq(journalEntries.outletId, entry.outletId),
        eq(journalEntries.sourceType, "inventory_adjustment"),
        eq(journalEntries.status, "posted"),
        isNull(journalEntries.reversalOfEntryId),
        or(entry.reference ? eq(journalEntries.reference, entry.reference) : sql`false`, between(journalEntries.entryDate, from, to))
      )
    )
    .groupBy(journalEntries.id);
  const lines = rows.map((r) => ({ ...r, status: "posted" as const, amount: Number(r.amount) }));
  return likelyDuplicateIds(lines).has(entry.id);
}
