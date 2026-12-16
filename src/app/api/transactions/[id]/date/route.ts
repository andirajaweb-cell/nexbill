import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError, errorStatus } from "@/lib/api/error";
import { correctOrderDate } from "@/lib/transactions/order-date-correction";
import { wibLocalToIso } from "@/lib/transactions/order-date-rules";

/**
 * PATCH { date: "YYYY-MM-DDTHH:mm" (jam WIB), reason } — koreksi tanggal transaksi. Owner/Superuser
 * saja, sama dengan koreksi nominal & pembayaran di Transaction Center. Lihat order-date-correction.ts.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (session.role !== "owner" && session.role !== "superuser") {
      return NextResponse.json({ error: "Hanya Owner/Superuser yang bisa mengoreksi tanggal transaksi." }, { status: 403 });
    }
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { date?: unknown; reason?: unknown };
    const newIso = typeof body.date === "string" ? wibLocalToIso(body.date) : null;
    if (!newIso) return NextResponse.json({ error: "Tanggal & jam baru wajib diisi." }, { status: 400 });
    const result = await correctOrderDate({ orderId: id, outletId: session.outletId, newIso, reason: typeof body.reason === "string" ? body.reason : "", staffUserId: session.sub });
    return NextResponse.json(result);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}
