import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { orderItems, orders, rentalSessions, stockMovements } from "@/db/schema";
import { postSalesJournal, resolveOrderBusinessDate } from "@/lib/accounting/postings";
import { reverseOrderJournalForCorrection } from "@/lib/accounting/order-journal-correction";
import { isPeriodLocked } from "@/lib/accounting/periods";
import { logAudit } from "@/lib/audit/log";
import { checkDateCorrection, shiftIso } from "./order-date-rules";

/**
 * Koreksi tanggal transaksi (Owner/Superuser, Transaction Center › Detail Transaksi), mis. transaksi
 * yang tercatat di hari yang salah karena jam HP kasir/Mode Offline keliru atau diinput belakangan.
 *
 * Yang dipindah: Business Date order (tanggal pendapatan, HPP, dan pembagian sesi lintas tengah
 * malam), jam mulai/selesai sesi rental order itu, dan baris kartu stok order itu — semuanya digeser
 * dengan selisih yang sama supaya laporan, kartu stok (Mode Hitung) dan jurnal tetap sejalan. Jurnal
 * tidak diubah di tempat: pola void + posting ulang yang sama dengan koreksi nominal rental
 * (reverseOrderJournalForCorrection → postSalesJournal). Waktu pembayaran (paidAt) dan shift kasir
 * TIDAK diubah — uang tetap tercatat di laci/shift tempat diterima.
 *
 * Ditolak bila transaksi batal/masih berjalan, atau tanggal lama/baru ada di periode yang sudah ditutup.
 */
export async function correctOrderDate(input: { orderId: string; outletId: string; newIso: string; reason: string; staffUserId?: string }) {
  const reason = input.reason.trim().slice(0, 200);
  if (reason.length < 3) throw Object.assign(new Error("Tulis alasan koreksi tanggal."), { status: 400 });

  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.orderId}))`);
    const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).limit(1);
    if (!order || order.outletId !== input.outletId) throw Object.assign(new Error("Transaksi tidak ditemukan."), { status: 404 });
    if (order.status === "cancelled") throw Object.assign(new Error("Transaksi ini sudah dibatalkan."), { status: 400 });
    if (order.status !== "paid" && order.status !== "partial") {
      throw Object.assign(new Error("Transaksi masih berjalan/belum dibayar — tanggalnya baru bisa dikoreksi setelah selesai."), { status: 400 });
    }

    const oldIso = resolveOrderBusinessDate(order);
    const check = checkDateCorrection(oldIso, input.newIso, Date.now());
    if (!check.ok) throw Object.assign(new Error(check.error), { status: 400 });
    if ((await isPeriodLocked(order.outletId, oldIso, tx)) || (await isPeriodLocked(order.outletId, input.newIso, tx))) {
      throw Object.assign(new Error("Tanggal lama atau tanggal baru ada di periode akuntansi yang sudah ditutup. Buka kembali periodenya dulu bila memang perlu."), { status: 400 });
    }
    const delta = check.deltaMs;

    const label = `Koreksi tanggal transaksi: ${oldIso.slice(0, 16)} → ${input.newIso.slice(0, 16)} — ${reason}`;
    const { hadSalesEntry, reversedReceivable } = await reverseOrderJournalForCorrection(tx, order.id, label);

    await tx.update(orders).set({ businessDate: input.newIso }).where(eq(orders.id, order.id));

    // Sesi rental order ini (lewat baris item; order lama hasil gabung bisa punya lebih dari satu).
    const items = await tx.select({ rentalSessionId: orderItems.rentalSessionId }).from(orderItems).where(eq(orderItems.orderId, order.id));
    const sessionIds = [...new Set([order.rentalSessionId, ...items.map((i) => i.rentalSessionId)].filter((x): x is string => !!x))];
    const sessions = sessionIds.length
      ? await tx.select({ id: rentalSessions.id, startedAt: rentalSessions.startedAt, endedAt: rentalSessions.endedAt, pausedAt: rentalSessions.pausedAt }).from(rentalSessions).where(inArray(rentalSessions.id, sessionIds))
      : [];
    for (const s of sessions) {
      await tx
        .update(rentalSessions)
        .set({ startedAt: shiftIso(s.startedAt, delta) ?? s.startedAt, endedAt: shiftIso(s.endedAt, delta), pausedAt: shiftIso(s.pausedAt, delta) })
        .where(eq(rentalSessions.id, s.id));
    }

    // Baris kartu stok order ini (penjualan, bahan resep) ikut tanggal transaksi yang benar.
    const moves = await tx.select({ id: stockMovements.id, createdAt: stockMovements.createdAt }).from(stockMovements).where(eq(stockMovements.refOrderId, order.id));
    const nowIso = new Date().toISOString();
    for (const m of moves) {
      await tx.update(stockMovements).set({ createdAt: shiftIso(m.createdAt, delta) ?? m.createdAt, updatedAt: nowIso }).where(and(eq(stockMovements.id, m.id)));
    }

    return { oldIso, newIso: input.newIso, repost: hadSalesEntry || !!reversedReceivable, sessions: sessions.length, stockRows: moves.length, reversedReceivable: !!reversedReceivable };
  });

  if (outcome.repost) await postSalesJournal(input.orderId);

  await logAudit({
    outletId: input.outletId,
    staffUserId: input.staffUserId,
    action: "correct_order_date",
    entityType: "order",
    entityId: input.orderId,
    before: { businessDate: outcome.oldIso },
    after: { businessDate: outcome.newIso, reason, sessionsShifted: outcome.sessions, stockRowsShifted: outcome.stockRows },
  });
  return outcome;
}
