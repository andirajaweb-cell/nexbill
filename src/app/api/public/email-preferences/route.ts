import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { stopNurtureEmails, verifyUnsubscribeToken } from "@/lib/nurture/preferences";

/**
 * Berhenti menerima email panduan trial. Token di query (tombol "Unsubscribe" bawaan Gmail/Outlook,
 * RFC 8058) atau di body (halaman /berhenti-email). Hanya POST — pemindai tautan email tidak boleh
 * bisa memberhentikan langganan hanya dengan membuka tautannya.
 */
export async function POST(req: NextRequest) {
  try {
    const query = req.nextUrl.searchParams.get("token");
    const token = query ?? String(((await req.json().catch(() => ({}))) as { token?: unknown }).token ?? "");
    const outletId = verifyUnsubscribeToken(token);
    if (!outletId) return NextResponse.json({ error: "Tautan tidak valid." }, { status: 400 });
    await stopNurtureEmails(outletId);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
