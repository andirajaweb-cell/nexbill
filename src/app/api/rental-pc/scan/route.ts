import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { isFeatureEnabled } from "@/lib/home-rental/feature-flags";
import { scanOutletPcs } from "@/lib/pc-agent/service";

/**
 * POST /api/rental-pc/scan — "Cari PC di jaringan": NexbillAgent outlet (1.9+) menyiarkan pencarian di
 * LAN dan mengembalikan NEXBILL PC Agent yang menjawab, beserta seat yang sudah memakainya. Tanpa
 * rahasia: kunci perangkat tidak ada di hasil ini.
 */
export async function POST() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_devices")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin mengatur perangkat." }, { status: 403 });
    }
    if (!(await isFeatureEnabled(session.outletId, "PC_RENTAL_LOCK_AGENT"))) {
      return NextResponse.json({ error: "Fitur Agent Pengunci PC belum aktif di Pengaturan › Manajemen Fitur." }, { status: 403 });
    }
    return NextResponse.json(await scanOutletPcs(session.outletId));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
