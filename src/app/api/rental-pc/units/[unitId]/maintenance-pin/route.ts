import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { isFeatureEnabled } from "@/lib/home-rental/feature-flags";
import { logAudit } from "@/lib/audit/log";
import { maintenancePinForSeat } from "@/lib/pc-agent/service";

/**
 * GET /api/rental-pc/units/:unitId/maintenance-pin — PIN perawatan HARI INI untuk PC di seat ini (berganti
 * tiap hari). Staf mengetiknya di layar kunci PC untuk membuka 60 menit (perawatan) atau memasangkan
 * ulang. Hanya role pengelola perangkat; setiap kali dilihat tercatat di Audit Log.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ unitId: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_devices")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin melihat PIN perawatan PC." }, { status: 403 });
    }
    if (!(await isFeatureEnabled(session.outletId, "PC_RENTAL_LOCK_AGENT"))) {
      return NextResponse.json({ error: "Fitur Kunci PC otomatis belum aktif di Pengaturan › Manajemen Fitur." }, { status: 403 });
    }
    const { unitId } = await params;
    const result = await maintenancePinForSeat(session.outletId, unitId);
    await logAudit({ outletId: session.outletId, staffUserId: session.sub, action: "pc_agent.view_maintenance_pin", entityType: "rental_unit", entityId: unitId });
    return NextResponse.json(result);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
