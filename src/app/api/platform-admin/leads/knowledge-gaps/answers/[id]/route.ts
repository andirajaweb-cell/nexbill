import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { deleteSalesAnswer, updateSalesAnswer } from "@/lib/leads/answer-bank";
import { parseSalesAnswer } from "@/lib/leads/answer-bank-rules";

function fail(err: unknown) {
  if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
  return NextResponse.json({ error: describeError(err) }, { status: 500 });
}

/** Ubah isi ({ question, answer }) atau nyalakan/matikan ({ isActive }) satu jawaban Answer Bank penjualan. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    let set: { question?: string; answer?: string; isActive?: boolean } = {};
    if ("question" in body || "answer" in body) {
      const parsed = parseSalesAnswer(body);
      if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
      set = parsed;
    }
    if (typeof body.isActive === "boolean") set.isActive = body.isActive;
    const row = await updateSalesAnswer(id, set);
    return row ? NextResponse.json(row) : NextResponse.json({ error: "Jawaban tidak ditemukan." }, { status: 404 });
  } catch (err: unknown) {
    return fail(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    await deleteSalesAnswer((await params).id);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return fail(err);
  }
}
