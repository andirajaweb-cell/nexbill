import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { isFeatureEnabled } from "@/lib/home-rental/feature-flags";
import { pairPcToUnit } from "@/lib/pc-agent/service";

/**
 * POST /api/rental-pc/pair { rentalUnitId, relayAgentId, ip, port?, code } — pasangkan PC yang
 * menampilkan kode 6 angka di layar kuncinya ke satu seat PC. Kunci perangkat hasil pertukaran ECDH
 * disimpan di server dan TIDAK dikembalikan ke browser.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_devices")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin mengatur perangkat." }, { status: 403 });
    }
    if (!(await isFeatureEnabled(session.outletId, "PC_RENTAL_LOCK_AGENT"))) {
      return NextResponse.json({ error: "Fitur Agent Pengunci PC belum aktif di Pengaturan › Manajemen Fitur." }, { status: 403 });
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await pairPcToUnit({
      outletId: session.outletId,
      staffUserId: session.sub,
      rentalUnitId: String(body.rentalUnitId ?? ""),
      relayAgentId: String(body.relayAgentId ?? ""),
      ip: String(body.ip ?? ""),
      port: typeof body.port === "number" ? body.port : undefined,
      code: String(body.code ?? ""),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
