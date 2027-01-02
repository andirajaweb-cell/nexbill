import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { orders } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { addCorrectionPayment } from "@/lib/accounting/payment-correction";
import { describeError } from "@/lib/api/error";

/**
 * Adds a new payment split to an existing order as a correction — e.g. when a split was
 * accidentally omitted, or the owner wants to record an additional payment method that was
 * actually used. Owner/superuser only, same pattern as PATCH .../payments/[paymentId].
 * Accepts `{ method, amount }`.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (session.role !== "owner" && session.role !== "superuser") {
      return NextResponse.json({ error: "Hanya Owner/Superuser yang bisa menambah pembayaran transaksi." }, { status: 403 });
    }

    const { id: orderId } = await params;
    const body = await req.json().catch(() => ({}));
    const method = typeof body.method === "string" ? body.method.trim() : undefined;
    const amount = body.amount !== undefined ? Number(body.amount) : undefined;
    if (!method) return NextResponse.json({ error: "Metode pembayaran wajib diisi." }, { status: 400 });
    if (amount === undefined || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Nominal pembayaran harus lebih dari 0." }, { status: 400 });
    }

    // Scope check: the order must belong to the caller's own outlet.
    const [order] = await db.select({ outletId: orders.outletId }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order || order.outletId !== session.outletId) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });

    const result = await addCorrectionPayment(orderId, method, amount, session.sub);
    return NextResponse.json(result);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
