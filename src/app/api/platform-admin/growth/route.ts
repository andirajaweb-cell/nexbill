import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { deadline } from "@/lib/async/deadline";
import { currentMonthWib, isMonth, parseSpend } from "@/lib/growth/rules";
import { loadGrowth, saveSpend } from "@/lib/growth/service";

function fail(err: unknown) {
  if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
  return NextResponse.json({ error: describeError(err) }, { status: 500 });
}

/** Growth Center: corong pengunjung → lead → trial → bayar per sumber. ?month=YYYY-MM (WIB) */
export async function GET(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const m = req.nextUrl.searchParams.get("month");
    return NextResponse.json(await deadline(() => loadGrowth(isMonth(m) ? m : currentMonthWib(Date.now()))));
  } catch (err: unknown) {
    return fail(err);
  }
}

/** Simpan biaya iklan satu bulan. Body: { month, spend: { google_ads?, chatgpt_ads?, paid_other? } } */
export async function PUT(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const body = (await req.json().catch(() => ({}))) as { month?: unknown; spend?: unknown };
    if (!isMonth(body.month)) return NextResponse.json({ error: "Bulan tidak valid." }, { status: 400 });
    const spend = parseSpend(body.spend);
    if ("error" in spend) return NextResponse.json({ error: spend.error }, { status: 400 });
    await saveSpend(body.month, spend);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return fail(err);
  }
}
