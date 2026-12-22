import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { pricingRules } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { isFeatureEnabled } from "@/lib/home-rental/feature-flags";
import { logAudit } from "@/lib/audit/log";
import { buildPcRateRule, PC_CONSOLE_TYPE } from "@/lib/rental-pc/rules";

/**
 * Aturan jam khusus seat PC (happy hour / tarif malam / akhir pekan) — baris pricing_rules dengan
 * consoleType "pc", jadi mesin tarif yang sama (pickPricingRule) memakainya untuk seat PC saja.
 * GET: semua staf outlet (untuk ditampilkan). POST: izin harga (manage_pricing_promo).
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const rows = await db
      .select()
      .from(pricingRules)
      .where(and(eq(pricingRules.outletId, session.outletId), eq(pricingRules.consoleType, PC_CONSOLE_TYPE), eq(pricingRules.isActive, true)));
    return NextResponse.json(rows);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_pricing_promo")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin mengatur tarif." }, { status: 403 });
    }
    // Sub-fitur "Happy hour & tarif malam PC" (anak PC_RENTAL_ENABLED) di Manajemen Fitur.
    if (!(await isFeatureEnabled(session.outletId, "PC_RENTAL_HAPPY_HOUR"))) {
      return NextResponse.json({ error: "Fitur Happy hour & tarif malam PC belum aktif di Pengaturan › Manajemen Fitur." }, { status: 403 });
    }
    const built = buildPcRateRule((await req.json().catch(() => ({}))) as Record<string, never>);
    if (!built.ok) return NextResponse.json({ error: built.error }, { status: 400 });
    const [row] = await db.insert(pricingRules).values({ outletId: session.outletId, ...built.value, isActive: true }).returning();
    await logAudit({ outletId: session.outletId, staffUserId: session.sub, action: "pc_rate_rule.create", entityType: "pricing_rule", entityId: row.id, after: built.value });
    return NextResponse.json(row);
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
