import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { stockOpnames, stockOpnameItems, staffUsers } from "@/db/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { completeStockOpname, createStockOpname } from "@/lib/inventory/stock-opname";
import { getSession } from "@/lib/auth/session";
import { describeError, errorStatus } from "@/lib/api/error";
import { forbidUnless } from "@/lib/auth/require-permission";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const rows = await db.select().from(stockOpnames).where(eq(stockOpnames.outletId, session.outletId)).orderBy(desc(stockOpnames.opnameDate));
    // Nama pengguna yang membuat/menerapkan opname — ditampilkan di Riwayat Stock Opname.
    const staffIds = [...new Set(rows.map((r) => r.staffUserId).filter((x): x is string => !!x))];
    const staffName = new Map(
      staffIds.length ? (await db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers).where(inArray(staffUsers.id, staffIds))).map((s) => [s.id, s.name]) : []
    );
    const result = await Promise.all(
      rows.map(async (o) => ({
        ...o,
        staffName: o.staffUserId ? (staffName.get(o.staffUserId) ?? null) : null,
        items: await db.select().from(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, o.id)),
      }))
    );
    return NextResponse.json(result);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const denied = forbidUnless(session, ["manage_inventory_purchasing"], "Role kamu tidak punya izin membuat stock opname.");
  if (denied) return denied;
  try {
    const body = await req.json();
    const opname = await createStockOpname({
      items: body?.items,
      warehouseId: body?.warehouseId,
      outletId: session.outletId,
      // Selalu pengguna yang login — tidak diambil dari body.
      staffUserId: session.sub,
      countDate: typeof body?.countDate === "string" ? body.countDate : null,
    });
    // Mode Hitung Stok (tab Produk): simpan & langsung terapkan dalam satu langkah — tidak ada draf
    // yang menunggu sementara stok terus berubah.
    if (body?.apply === true) return NextResponse.json(await completeStockOpname(opname.id));
    return NextResponse.json(opname);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}
