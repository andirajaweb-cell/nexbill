import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { liveAt, logoStatus } from "@/lib/customer-logos/rules";
import { loadLogoBusinesses, patchLogoState } from "@/lib/customer-logos/service";

const fail = (err: unknown, status: number) =>
  err instanceof Error && err.message === "UNAUTHENTICATED" ? NextResponse.json({ error: "Belum login." }, { status: 401 }) : NextResponse.json({ error: describeError(err) }, { status });

export async function GET() {
  try {
    await requirePlatformAdmin();
    const now = Date.now();
    const logos = (await loadLogoBusinesses())
      .map((b) => ({ id: b.id, name: b.name, logoUrl: b.logoUrl, status: logoStatus(b, now), liveAt: b.state.noticedAt ? liveAt(b.state.noticedAt) : null, adminHidden: !!b.state.adminHidden }))
      .filter((b) => b.status !== "not_paying");
    return NextResponse.json({ logos });
  } catch (err: unknown) {
    return fail(err, 500);
  }
}

/** { id, hidden } — admin hanya bisa menyembunyikan; pilihan pemilik outlet tidak bisa ditimpa. */
export async function PATCH(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const b = (await req.json()) as { id?: string; hidden?: boolean };
    if (typeof b.hidden !== "boolean" || !(await loadLogoBusinesses()).some((x) => x.id === b.id)) return NextResponse.json({ error: "Data tidak lengkap." }, { status: 400 });
    await patchLogoState(b.id!, { adminHidden: b.hidden });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return fail(err, 400);
  }
}
