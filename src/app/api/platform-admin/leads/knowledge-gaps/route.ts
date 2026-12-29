import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { addSalesAnswer, closeGaps, listSalesAnswers } from "@/lib/leads/answer-bank";
import { parseSalesAnswer } from "@/lib/leads/answer-bank-rules";
import { listKnowledgeGaps } from "@/lib/leads/service";
import { isMissingTable } from "@/lib/telegram/support-service";

function fail(err: unknown) {
  if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
  if (isMissingTable(err)) return NextResponse.json({ error: "Jalankan migrasi 0037_telegram_support_bot.sql dulu." }, { status: 503 });
  return NextResponse.json({ error: describeError(err) }, { status: 500 });
}

const idList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Pertanyaan prospek yang belum terjawab bot (lintas lead) + Answer Bank penjualan. */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const [items, answers] = await Promise.all([listKnowledgeGaps(), listSalesAnswers()]);
    return NextResponse.json({ items, answers });
  } catch (err: unknown) {
    return fail(err);
  }
}

/** Simpan jawaban resmi (langsung dipakai bot) dan tutup pertanyaan yang dijawabnya. Body: { question, answer, activityIds? } */
export async function POST(req: NextRequest) {
  try {
    const session = await requirePlatformAdmin();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const parsed = parseSalesAnswer(body);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const answer = await addSalesAnswer(parsed, session.name);
    const closed = await closeGaps(idList(body.activityIds), "terjawab");
    return NextResponse.json({ answer, closed });
  } catch (err: unknown) {
    return fail(err);
  }
}

/** Abaikan pertanyaan (di luar topik / tidak perlu dijawab bot). Body: { activityIds } */
export async function PATCH(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return NextResponse.json({ closed: await closeGaps(idList(body.activityIds), "diabaikan") });
  } catch (err: unknown) {
    return fail(err);
  }
}
