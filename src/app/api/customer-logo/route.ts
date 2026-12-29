import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { getSession } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit/log";
import { isPinned, liveAt, logoStatus } from "@/lib/customer-logos/rules";
import { logoBusinessOf, patchLogoState } from "@/lib/customer-logos/service";

/** Logo usaha di nexbill.id — dilihat & diatur pemilik outlet sendiri. */
async function load() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Belum login." }, { status: 401 }) };
  if (session.role !== "owner") return { error: NextResponse.json({ error: "Khusus pemilik outlet." }, { status: 403 }) };
  const business = await logoBusinessOf(session.outletId);
  // Akun demo tidak punya usaha yang bisa ditampilkan.
  if (!business) return { error: NextResponse.json({ status: "not_paying", hidden: false }) };
  return { session, business };
}

export async function GET() {
  try {
    const { business: b, error } = await load();
    if (error) return error;
    return NextResponse.json({
      status: logoStatus(b, Date.now()),
      hidden: !!b.state.ownerHidden,
      // "Wajib tampil" dipasang atas izin pemilik → tidak perlu pemberitahuan "akan tampil".
      acknowledged: !!b.state.ackAt || isPinned(b),
      liveAt: b.state.noticedAt ? liveAt(b.state.noticedAt) : null,
      name: b.name,
      logoUrl: b.logoUrl,
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

/** { action: "seen" } saat pemberitahuan tampil · "ack" saat ditutup · "hide" / "show" dari pemilik. */
export async function POST(req: NextRequest) {
  try {
    const { session, business: b, error } = await load();
    if (error) return error;
    const { action } = (await req.json().catch(() => ({}))) as { action?: string };
    const now = new Date().toISOString();
    // Setiap aksi berarti pemilik sudah tahu; tanggal pertama yang tercatat tidak bergeser.
    if (action === "seen") await patchLogoState(b.id, { noticedAt: now }, true);
    else if (action === "ack") await patchLogoState(b.id, { noticedAt: now, ackAt: now }, true);
    else if (action === "hide" || action === "show") {
      await patchLogoState(b.id, { noticedAt: now, ackAt: now }, true);
      await patchLogoState(b.id, { ownerHidden: action === "hide" });
      await logAudit({ outletId: session.outletId, staffUserId: session.sub, action: `customer_logo_${action}`, entityType: "outlet", entityId: b.id });
    } else return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
