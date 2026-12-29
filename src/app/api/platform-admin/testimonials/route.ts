import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { publishBlocker } from "@/lib/testimonials/rules";
import { listTestimonials, reviewTestimonial } from "@/lib/testimonials/service";

const fail = (err: unknown, status: number) =>
  err instanceof Error && err.message === "UNAUTHENTICATED" ? NextResponse.json({ error: "Belum login." }, { status: 401 }) : NextResponse.json({ error: describeError(err) }, { status });

export async function GET() {
  try {
    await requirePlatformAdmin();
    const list = await listTestimonials();
    return NextResponse.json({ testimonials: list.map((t) => ({ ...t, blocker: publishBlocker(t, t.facts) })) });
  } catch (err: unknown) {
    return fail(err, 500);
  }
}

/** { outletId, action: "publish" | "reject", seenUpdatedAt, note? } — teksnya sendiri tidak bisa diubah admin. */
export async function PATCH(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const b = (await req.json()) as { outletId?: string; action?: string; seenUpdatedAt?: string; note?: string };
    if (!b.outletId || !b.seenUpdatedAt || (b.action !== "publish" && b.action !== "reject")) return NextResponse.json({ error: "Data tidak lengkap." }, { status: 400 });
    return NextResponse.json(await reviewTestimonial(b.outletId, { action: b.action, seenUpdatedAt: b.seenUpdatedAt, note: b.note }));
  } catch (err: unknown) {
    return fail(err, 400);
  }
}
