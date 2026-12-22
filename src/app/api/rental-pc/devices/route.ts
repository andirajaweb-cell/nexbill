import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError } from "@/lib/api/error";
import { isFeatureEnabled } from "@/lib/home-rental/feature-flags";
import { listPcSeatDevices } from "@/lib/pc-agent/service";

/**
 * GET /api/rental-pc/devices — seat PC mana yang sudah dipasangkan ke NEXBILL PC Agent, nama PC-nya,
 * dan apakah NexbillAgent pengontrolnya online. Untuk lencana & tombol di papan PC Gaming. Kunci
 * perangkat tidak pernah ada di sini.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!(await isFeatureEnabled(session.outletId, "PC_RENTAL_LOCK_AGENT"))) return NextResponse.json({ enabled: false, seats: [] });
    return NextResponse.json({ enabled: true, seats: await listPcSeatDevices(session.outletId) });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
