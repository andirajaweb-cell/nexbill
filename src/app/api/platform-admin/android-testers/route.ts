import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { outlets, staffUsers, subscriptions } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { isLikelyGoogleAccount } from "@/lib/android-beta";

/**
 * Platform-admin › Penguji Android: email Owner aktif + status langganan outletnya, untuk disalin ke
 * daftar email penguji uji tertutup di Google Play Console (lib/android-beta.ts). Hanya baca.
 */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const rows = await db
      .select({
        email: staffUsers.email,
        name: staffUsers.name,
        outletName: outlets.name,
        status: subscriptions.status,
        trialStartedAt: subscriptions.trialStartedAt,
      })
      .from(staffUsers)
      .innerJoin(outlets, eq(outlets.id, staffUsers.outletId))
      .leftJoin(subscriptions, eq(subscriptions.outletId, outlets.id))
      .where(and(eq(staffUsers.role, "owner"), eq(staffUsers.isActive, true)))
      .orderBy(desc(subscriptions.trialStartedAt));
    const seen = new Set<string>();
    const testers = rows
      .filter((r) => {
        const k = r.email.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((r) => ({ ...r, googleAccount: isLikelyGoogleAccount(r.email) }));
    return NextResponse.json(testers);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
