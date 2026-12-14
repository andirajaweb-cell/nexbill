import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { stockOpnames, stockOpnameItems, staffUsers } from "@/db/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { completeStockOpname, createStockOpname, findOpnameByIdempotencyKey, isValidIdempotencyKey } from "@/lib/inventory/stock-opname";
import { getSession } from "@/lib/auth/session";
import { describeError, errorStatus } from "@/lib/api/error";
import { forbidUnless } from "@/lib/auth/require-permission";
import { outletDateYmd } from "@/lib/time/outlet-time";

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
    const rawItems: unknown[] = Array.isArray(body?.items) ? body.items : [];
    const items = rawItems.map((i) => {
      const it = (i ?? {}) as { productId?: unknown; actualQty?: unknown };
      return { productId: String(it.productId ?? ""), actualQty: Number(it.actualQty) };
    });
    // Mode Hitung Stok: per produk "dihitung N ms sebelum Terapkan" — dipakai agar penjualan/belanja
    // sesudah barang dihitung tidak ikut terhapus (lihat lib/inventory/opname-timing.ts).
    const countedAgoMs: Record<string, unknown> = {};
    for (const i of rawItems) {
      const it = (i ?? {}) as { productId?: unknown; countedAgoMs?: unknown };
      if (typeof it.productId === "string") countedAgoMs[it.productId] = it.countedAgoMs;
    }
    // Idempoten: hasil hitung yang sama dikirim ulang → kembalikan opname yang sudah diterapkan.
    const idempotencyKey = isValidIdempotencyKey(body?.idempotencyKey) ? body.idempotencyKey : null;
    if (idempotencyKey && body?.apply === true) {
      const existing = await findOpnameByIdempotencyKey(session.outletId, idempotencyKey);
      if (existing) return NextResponse.json({ ...existing, duplicate: true });
    }
    const opname = await createStockOpname({
      idempotencyKey,
      items,
      warehouseId: body?.warehouseId,
      outletId: session.outletId,
      // Selalu pengguna yang login — tidak diambil dari body.
      staffUserId: session.sub,
      countDate: typeof body?.countDate === "string" ? body.countDate : null,
      countTime: typeof body?.countTime === "string" && body.countTime ? body.countTime : null,
    });
    // Mode Hitung Stok (tab Produk): simpan & langsung terapkan dalam satu langkah — tidak ada draf
    // yang menunggu sementara stok terus berubah. Waktu hitung per produk hanya dipakai untuk
    // hitungan langsung hari ini tanpa jam manual; selain itu semua produk memakai tanggal+jam hitung.
    const liveCount = !body?.countTime && (!body?.countDate || body.countDate === outletDateYmd(new Date()));
    if (body?.apply === true) return NextResponse.json(await completeStockOpname(opname.id, { countedAgoMs: liveCount ? countedAgoMs : {} }));
    return NextResponse.json(opname);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}
