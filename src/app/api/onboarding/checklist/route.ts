import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError, errorStatus } from "@/lib/api/error";
import { loadChecklist } from "@/lib/onboarding/load";

export const dynamic = "force-dynamic";

/**
 * Daftar "Siap Buka Outlet" untuk Ringkasan (lib/onboarding/checklist.ts). Hanya untuk peran yang
 * melihat ringkasan bisnis (Owner/Manager) — kasir tidak perlu daftar persiapan outlet.
 * Semua hitungan adalah COUNT berindeks per outlet; tidak ada data pelanggan yang dikirim.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "view_dashboard_owner")) return NextResponse.json({ hidden: true });
    const outletId = session.outletId;

    const checklist = await loadChecklist(outletId);
    return NextResponse.json({ outletId, ...checklist }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 500) });
  }
}
