import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { pricingRules } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { logAudit } from "@/lib/audit/log";
import { PC_CONSOLE_TYPE } from "@/lib/rental-pc/rules";

/** Menonaktifkan satu aturan jam PC (isActive=false — riwayatnya tetap ada). Hanya aturan consoleType "pc" outlet ini. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_pricing_promo")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin mengatur tarif." }, { status: 403 });
    }
    const { id } = await params;
    const [rule] = await db.select().from(pricingRules).where(eq(pricingRules.id, id)).limit(1);
    if (!rule || rule.outletId !== session.outletId || rule.consoleType !== PC_CONSOLE_TYPE) return NextResponse.json({ error: "Aturan tidak ditemukan." }, { status: 404 });
    await db.update(pricingRules).set({ isActive: false }).where(eq(pricingRules.id, id));
    await logAudit({ outletId: session.outletId, staffUserId: session.sub, action: "pc_rate_rule.deactivate", entityType: "pricing_rule", entityId: id, before: { name: rule.name } });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
