import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { and, eq, inArray } from "drizzle-orm";
import { rentalSessions } from "@/db/schema";
import { startRentalSession } from "@/lib/rental/sessions";
import { getSession } from "@/lib/auth/session";
import { describeError, errorStatus } from "@/lib/api/error";
import { resolveDrawerShiftId } from "@/lib/shift/drawer";
import { creditMinutesForSessions } from "@/lib/rental/time-credit";

/**
 * Sesi AKTIF outlet (berjalan/dijeda). Di-polling papan Rental PS & PC tiap 8 detik, jadi riwayat sesi
 * yang sudah selesai TIDAK ikut dikirim: dulu seluruh riwayat outlet terkirim di setiap polling, padahal
 * kedua papan membuangnya — ukurannya terus membesar dan menaikkan Fast Origin Transfer Vercel.
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const rows = await db.select().from(rentalSessions).where(and(eq(rentalSessions.outletId, session.outletId), inArray(rentalSessions.status, ["running", "paused"])));
    // Menit saldo waktu member yang dipakai sesi aktif — estimasi tagihan di halaman Rental tidak menagihnya.
    const credit = await creditMinutesForSessions(rows.map((r) => r.id));
    return NextResponse.json(credit.size ? rows.map((r) => (credit.has(r.id) ? { ...r, timeCreditMinutes: credit.get(r.id)!.minutes } : r)) : rows);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

/** Start a rental session: locks in the pricing-engine rate, marks the unit occupied, switches its TV/console power on. */
export async function POST(req: NextRequest) {
  const body = await req.json();
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    // Never trust a client-supplied outletId — startRentalSession derives the outlet from the
    // rental unit itself, so pin expectedOutletId to the caller's session and let it 404 the
    // unit if that unit doesn't actually belong to them (prevents starting a session against
    // another tenant's rental unit).
    // shiftId is resolved here, never taken from the body — see resolveDrawerShiftId.
    const shiftId = await resolveDrawerShiftId(session.outletId, session.sub);
    const { session: started, rate, bill, prepayment } = await startRentalSession({ ...body, shiftId, staffUserId: body.staffUserId ?? session.sub, expectedOutletId: session.outletId });
    return NextResponse.json({ ...started, rateBreakdown: rate, bill, prepayment });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: errorStatus(err, 400) });
  }
}
