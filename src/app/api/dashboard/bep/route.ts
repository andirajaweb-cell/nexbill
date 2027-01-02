import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { getSession } from "@/lib/auth/session";
import { computeBepTrend } from "@/lib/dashboard/bep-trend";
import { BEP_MAX_OFFSET, BEP_RANGES, type BepRange } from "@/lib/dashboard/bep-trend-rules";

/** Grafik BEP di Ringkasan. ?range=day|week|month|year&offset=0 (0 = terbaru, 1 = periode sebelumnya). */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const range: BepRange = BEP_RANGES.find((r) => r === q.get("range")) ?? "week";
    const offset = Math.min(BEP_MAX_OFFSET[range], Math.max(0, Math.trunc(Number(q.get("offset")) || 0)));
    return NextResponse.json(await computeBepTrend(session.outletId, range, offset));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
