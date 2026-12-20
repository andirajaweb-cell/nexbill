import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { fixHppShortfall, getInventoryTrace } from "@/lib/accounting/audit/inventory-trace";

export const maxDuration = 120;

/**
 * Pelacak saldo Koreksi Persediaan (3400): GET = komposisi + rincian per order/produk/faktur;
 * POST = tombol penyelesaian (jurnal Dr HPP / Cr 3400 per bulan untuk HPP yang kurang dicatat).
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "view_accounting")) return NextResponse.json({ error: "Role kamu tidak punya akses Accounting." }, { status: 403 });
    return NextResponse.json(await getInventoryTrace(session.outletId));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function POST() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "post_manual_journal")) return NextResponse.json({ error: "Role kamu tidak punya izin memperbaiki pembukuan." }, { status: 403 });
    return NextResponse.json(await fixHppShortfall(session.outletId, session.sub));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
