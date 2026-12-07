import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError } from "@/lib/api/error";
import { logAudit } from "@/lib/audit/log";
import { sendTvCommand } from "@/lib/tv/service";
import { sanitizeTvCommandInput } from "@/lib/tv/remote-command";

/**
 * Kirim perintah ke aplikasi NEXBILL TV dari dashboard (kartu unit Rental PS) — kasir tidak perlu
 * mengarahkan remote ke TV saat online: buka layar game untuk staf (5–30 menit), kunci kembali ke
 * screensaver, atau muat ulang layar. Semua staf yang login boleh (sama dengan mulai/akhiri sesi),
 * dan setiap perintah tercatat di Audit Log. Remote TV tetap dipakai saat internet outlet putus.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const input = sanitizeTvCommandInput(await req.json().catch(() => null));
    if (!input) return NextResponse.json({ error: "Perintah TV tidak dikenal." }, { status: 400 });

    const { id } = await params;
    const cmd = await sendTvCommand(session.outletId, id, input, session.name ?? null);
    await logAudit({
      outletId: session.outletId,
      staffUserId: session.sub,
      action: "tv_remote_command",
      entityType: "tv_screen",
      entityId: id,
      after: { kind: cmd.kind, minutes: cmd.minutes, commandId: cmd.id },
    });
    return NextResponse.json({ ok: true, id: cmd.id, kind: cmd.kind, minutes: cmd.minutes });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
