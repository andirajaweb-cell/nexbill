import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError, errorStatus } from "@/lib/api/error";
import { forbidUnless } from "@/lib/auth/require-permission";
import { getLedgerGaps, getStockCard, reconcileLedgerOpening } from "@/lib/inventory/stock-opname";
import { getInventoryValuationDetail } from "@/lib/inventory/valuation-detail";
import { reverseStockMovement } from "@/lib/inventory/movement-reversal";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";

/**
 * Kartu stok (rumus Q_akhir = Q_awal + Σ masuk − Σ keluar, lib/inventory/opname-timing.ts):
 *  - GET ?productId=… → semua mutasi produk itu, urut tanggal transaksi, dengan saldo berjalan.
 *  - GET (tanpa productId) → produk yang stok sistemnya ≠ saldo kartu stok.
 *  - POST → lengkapi kartu stok produk lama dengan baris "Saldo awal kartu stok" (stok & jurnal tidak berubah).
 *  - POST { action: "reverse", movementId, reason } → batalkan baris dobel dengan baris pembalik.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const productId = req.nextUrl.searchParams.get("productId");
    if (productId) return NextResponse.json(await getStockCard(session.outletId, productId));
    // Rekonsiliasi subledger persediaan vs buku besar (Σ stok × modal vs saldo akun Persediaan 116x) —
    // hanya untuk yang boleh melihat akuntansi.
    const valuation = hasPermission(session.role as StaffRole, "view_accounting") ? await getInventoryValuationDetail(session.outletId).catch(() => null) : null;
    return NextResponse.json({ gaps: await getLedgerGaps(session.outletId), valuation });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 500) });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const denied = forbidUnless(session, ["manage_inventory_purchasing"], "Role kamu tidak punya izin menyesuaikan stok.");
  if (denied) return denied;
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: unknown; movementId?: unknown; reason?: unknown };
    // Batalkan baris dobel: baris pembalik (append-only), bukan menghapus baris asli.
    if (body.action === "reverse") {
      if (typeof body.movementId !== "string") return NextResponse.json({ error: "Baris kartu stok tidak valid." }, { status: 400 });
      return NextResponse.json(await reverseStockMovement({ outletId: session.outletId, movementId: body.movementId, reason: typeof body.reason === "string" ? body.reason : "", staffUserId: session.sub }));
    }
    return NextResponse.json(await reconcileLedgerOpening(session.outletId, session.sub));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 500) });
  }
}
