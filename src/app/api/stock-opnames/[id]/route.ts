import { NextRequest, NextResponse } from "next/server";
import { describeError, errorStatus } from "@/lib/api/error";
import { deleteStockOpname, editStockOpname } from "@/lib/inventory/stock-opname";
import { stockOpnames } from "@/db/schema";
import { requireOwnedRow } from "@/lib/auth/scope";

/**
 * Koreksi & hapus riwayat stock opname — Owner/Superuser saja (sama dengan edit/hapus riwayat
 * shift): mengubah stok dan jurnal Koreksi Persediaan, jadi dicek ulang di sini apa pun isi matriks
 * izin. Lihat editStockOpname / deleteStockOpname untuk cara stok & jurnal dikoreksi.
 */
function ownerOnly(role: string) {
  return role === "owner" || role === "superuser";
}

/** Body: { items: [{ itemId, actualQty }] } — hasil hitung fisik yang dikoreksi. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { session } = await requireOwnedRow(stockOpnames, id, "Stock opname tidak ditemukan.");
    if (!ownerOnly(session.role)) return NextResponse.json({ error: "Hanya Owner/Superuser yang bisa mengedit riwayat stock opname." }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const items = Array.isArray(body?.items)
      ? (body.items as { itemId?: unknown; actualQty?: unknown }[]).map((i) => ({ itemId: String(i.itemId ?? ""), actualQty: Number(i.actualQty) }))
      : [];
    if (items.length === 0) return NextResponse.json({ error: "Tidak ada hasil hitung yang diubah." }, { status: 400 });
    return NextResponse.json(await editStockOpname({ stockOpnameId: id, outletId: session.outletId, items, staffUserId: session.sub }));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { session } = await requireOwnedRow(stockOpnames, id, "Stock opname tidak ditemukan.");
    if (!ownerOnly(session.role)) return NextResponse.json({ error: "Hanya Owner/Superuser yang bisa menghapus riwayat stock opname." }, { status: 403 });
    return NextResponse.json({ ok: true, ...(await deleteStockOpname({ stockOpnameId: id, outletId: session.outletId, staffUserId: session.sub })) });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}
