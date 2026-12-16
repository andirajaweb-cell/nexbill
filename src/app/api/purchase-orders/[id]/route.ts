import { NextRequest, NextResponse } from "next/server";
import { describeError, errorStatus } from "@/lib/api/error";
import { purchaseOrders } from "@/db/schema";
import { requireOwnedRow } from "@/lib/auth/scope";
import { forbidUnless } from "@/lib/auth/require-permission";
import { deletePurchaseOrder, updatePurchaseOrder } from "@/lib/inventory/purchase-order-edit";
import type { PoItemInput } from "@/lib/inventory/purchase-order-rules";

/** PATCH = edit PO, DELETE = hapus PO (lihat lib/inventory/purchase-order-edit.ts). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { session } = await requireOwnedRow(purchaseOrders, id, "Purchase order tidak ditemukan.");
    const denied = forbidUnless(session, ["manage_inventory_purchasing"], "Role kamu tidak punya izin mengubah purchase order.");
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as { supplierId?: unknown; notes?: unknown; expectedDate?: unknown; items?: unknown };
    const po = await updatePurchaseOrder({
      outletId: session.outletId,
      poId: id,
      supplierId: typeof body.supplierId === "string" ? body.supplierId : undefined,
      notes: typeof body.notes === "string" || body.notes === null ? (body.notes as string | null) : undefined,
      expectedDate: typeof body.expectedDate === "string" || body.expectedDate === null ? (body.expectedDate as string | null) : undefined,
      items: Array.isArray(body.items) ? (body.items as PoItemInput[]) : undefined,
      staffUserId: session.sub,
    });
    return NextResponse.json(po);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { session } = await requireOwnedRow(purchaseOrders, id, "Purchase order tidak ditemukan.");
    const denied = forbidUnless(session, ["manage_inventory_purchasing"], "Role kamu tidak punya izin menghapus purchase order.");
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as { reason?: unknown };
    const reason = typeof body.reason === "string" ? body.reason : "";
    return NextResponse.json(await deletePurchaseOrder({ outletId: session.outletId, poId: id, reason, staffUserId: session.sub }));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}
