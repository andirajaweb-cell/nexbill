import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError, errorStatus } from "@/lib/api/error";
import { stockAtTime } from "@/lib/inventory/stock-opname";
import { previewCountAt } from "@/lib/inventory/opname-date";

/**
 * GET /api/stock-opnames/stock-at?date=YYYY-MM-DD&time=HH:mm — stok sistem tiap produk pada tanggal
 * (+ jam) hitung, untuk kolom Stok & selisih di Mode Hitung. Hasilnya sama dengan stok sistem yang
 * dipakai saat opname dengan waktu itu diterapkan (lihat stockAtTime).
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  try {
    const sp = req.nextUrl.searchParams;
    const preview = previewCountAt(sp.get("date"), sp.get("time"));
    if (preview.live) return NextResponse.json({ ...preview, stock: null });
    const { stock, breakdown } = await stockAtTime(session.outletId, preview.at);
    return NextResponse.json({ ...preview, stock, breakdown });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 500) });
  }
}
