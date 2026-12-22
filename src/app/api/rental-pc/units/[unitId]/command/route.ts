import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError } from "@/lib/api/error";
import { isFeatureEnabled } from "@/lib/home-rental/feature-flags";
import { isPcSeatAction, runPcSeatCommand } from "@/lib/pc-agent/service";

/**
 * POST /api/rental-pc/units/:unitId/command { action: state|sync|lock|message|restart|shutdown, text? }
 * Perintah kasir untuk PC di satu seat (sama seperti tombol sesi di papan: semua staf outlet yang login).
 * Restart/matikan selalu rapi dan dikonfirmasi di papan; semua perintah selain "state" masuk Audit Log.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ unitId: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!(await isFeatureEnabled(session.outletId, "PC_RENTAL_LOCK_AGENT"))) {
      return NextResponse.json({ error: "Fitur Kunci PC otomatis belum aktif di Pengaturan › Manajemen Fitur." }, { status: 403 });
    }
    const { unitId } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (!isPcSeatAction(body.action)) return NextResponse.json({ error: "Perintah PC tidak dikenal." }, { status: 400 });
    const result = await runPcSeatCommand({ outletId: session.outletId, staffUserId: session.sub, rentalUnitId: unitId, action: body.action, text: body.text });
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
