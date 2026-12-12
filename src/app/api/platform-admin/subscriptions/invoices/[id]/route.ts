import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { subscriptionInvoices } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { confirmInvoicePayment, logEvent, syncInvoicePaymentStatus } from "@/lib/subscription/service";
import { describeError } from "@/lib/api/error";

/**
 * Platform-admin: tindak lanjut tagihan langganan yang "sudah bayar tapi status tidak berubah".
 *   { action: "sync" }    — tanya ulang gateway (iPaymu) memakai providerRef invoice; lunas → langganan diperpanjang.
 *   { action: "confirm" } — tandai lunas manual SETELAH pembayaran diverifikasi di dashboard iPaymu / mutasi
 *                           (untuk invoice lama yang providerRef-nya terhapus saat kedaluwarsa). Wajib catatan.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { action?: string; note?: string };
    const [invoice] = await db.select().from(subscriptionInvoices).where(eq(subscriptionInvoices.id, id)).limit(1);
    if (!invoice) return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
    if (invoice.status === "paid") return NextResponse.json({ status: "paid" });

    if (body.action === "sync") {
      const r = await syncInvoicePaymentStatus(id);
      return NextResponse.json(r);
    }
    if (body.action === "confirm") {
      const note = String(body.note ?? "").trim();
      if (note.length < 5) return NextResponse.json({ error: "Isi catatan verifikasi (mis. ID transaksi iPaymu / tanggal mutasi)." }, { status: 400 });
      await confirmInvoicePayment(id);
      await logEvent(invoice.outletId, invoice.subscriptionId, "invoice_paid", `${invoice.invoiceNumber} ditandai lunas manual oleh ${admin.name}: ${note.slice(0, 200)}`);
      return NextResponse.json({ status: "paid" });
    }
    return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
