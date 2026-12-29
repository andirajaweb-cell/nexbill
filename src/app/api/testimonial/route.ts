import { NextRequest, NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { getSession } from "@/lib/auth/session";
import { MIN_SESSIONS, parseSubmission } from "@/lib/testimonials/rules";
import { getTestimonial, outletFacts, referralCount, submitTestimonial, withdrawTestimonial } from "@/lib/testimonials/service";

/** Testimoni milik outlet yang sedang login. Izin publikasi hanya bisa diberikan/dicabut oleh pemilik. */
async function owner() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Belum login." }, { status: 401 }) };
  if (session.role !== "owner") return { error: NextResponse.json({ error: "Khusus pemilik outlet." }, { status: 403 }) };
  return { session };
}

export async function GET() {
  try {
    const { session, error } = await owner();
    if (error) return error;
    const [mine, facts, referrals] = await Promise.all([getTestimonial(session.outletId), outletFacts(session.outletId), referralCount(session.outletId)]);
    return NextResponse.json({
      outletId: session.outletId,
      eligible: !facts.demo && facts.sessions >= MIN_SESSIONS,
      ask: { paying: facts.paying, demo: facts.demo, sessions: facts.sessions, hasTestimonial: !!mine, referrals },
      outletName: facts.outletName,
      mine: mine ? { text: mine.text, authorName: mine.authorName, city: mine.city, showOutlet: mine.showOutlet, status: mine.status, adminNote: mine.adminNote } : null,
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { session, error } = await owner();
    if (error) return error;
    const parsed = parseSubmission(await req.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ error: "Data belum lengkap.", code: parsed.error }, { status: 400 });
    const facts = await outletFacts(session.outletId);
    if (facts.demo || facts.sessions < MIN_SESSIONS) return NextResponse.json({ error: "Outlet belum memenuhi syarat.", code: "eligible" }, { status: 403 });
    await submitTestimonial(session.outletId, session.sub, parsed.value);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const { session, error } = await owner();
    if (error) return error;
    await withdrawTestimonial(session.outletId);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
