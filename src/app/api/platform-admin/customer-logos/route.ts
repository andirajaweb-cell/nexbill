import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { deadline } from "@/lib/async/deadline";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { isPinned, liveAt, logoStatus, safeLogoUrl } from "@/lib/customer-logos/rules";
import { loadLogoBusinesses, patchLogoState } from "@/lib/customer-logos/service";

const fail = (err: unknown, status: number) =>
  err instanceof Error && err.message === "UNAUTHENTICATED" ? NextResponse.json({ error: "Belum login." }, { status: 401 }) : NextResponse.json({ error: describeError(err) }, { status });

export async function GET() {
  try {
    await requirePlatformAdmin();
    const now = Date.now();
    const all = (await deadline(() => loadLogoBusinesses())).map((b) => ({
      id: b.id, name: b.name, logoUrl: safeLogoUrl(b.logoUrl), status: logoStatus(b, now), active: b.active,
      liveAt: b.state.noticedAt ? liveAt(b.state.noticedAt) : null, adminHidden: !!b.state.adminHidden,
      pinnedAt: isPinned(b) ? b.state.pinnedAt : null, pinnedBy: b.state.pinnedBy ?? null,
    }));
    return NextResponse.json({
      logos: all.filter((b) => b.status !== "not_paying"),
      // Belum membayar (trial / gratis selamanya): hanya bisa ditampilkan lewat "Wajib tampil".
      others: all.filter((b) => b.status === "not_paying" && b.active).map((b) => ({ id: b.id, name: b.name, hasLogo: !!b.logoUrl })),
    });
  } catch (err: unknown) {
    return fail(err, 500);
  }
}

/**
 * { id, hidden } menyembunyikan · { id, pinned: true, permission: true } "Wajib tampil" (admin menyatakan
 * izin pemilik) · { id, pinned: false } melepasnya. Pilihan pemilik outlet tidak bisa ditimpa.
 */
export async function PATCH(req: NextRequest) {
  try {
    const admin = await requirePlatformAdmin();
    const b = (await req.json()) as { id?: string; hidden?: boolean; pinned?: boolean; permission?: boolean };
    const target = (await loadLogoBusinesses()).find((x) => x.id === b.id);
    if (!target || (typeof b.hidden !== "boolean" && typeof b.pinned !== "boolean")) return NextResponse.json({ error: "Data tidak lengkap." }, { status: 400 });
    if (b.pinned) {
      if (b.permission !== true) return NextResponse.json({ error: "Nyatakan dulu bahwa pemilik outlet sudah mengizinkan." }, { status: 400 });
      if (target.state.ownerHidden) return NextResponse.json({ error: "Pemilik outlet mematikan logonya. Hanya pemilik yang bisa menyalakannya lagi di Pengaturan › Profil Bisnis." }, { status: 409 });
      await patchLogoState(target.id, { pinnedAt: new Date().toISOString(), pinnedBy: admin.name, adminHidden: false });
    } else if (b.pinned === false) await patchLogoState(target.id, { pinnedAt: null, pinnedBy: null });
    else await patchLogoState(target.id, { adminHidden: b.hidden });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return fail(err, 400);
  }
}
