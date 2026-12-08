import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { accountDeletionRequests, staffUsers } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { revokeSession } from "@/lib/auth/single-session";
import { logAudit } from "@/lib/audit/log";
import { describeError } from "@/lib/api/error";

/**
 * Platform-admin: aktifkan / nonaktifkan satu akun staf (termasuk Owner) milik outlet ini — untuk
 * Customer Service, mis. Owner yang terkunci karena dinonaktifkan dan tidak bisa mengaktifkan
 * dirinya sendiri. Akun yang dinonaktifkan oleh penghapusan akun (Hapus Akun / Privasi) TIDAK boleh
 * diaktifkan dari sini: outlet & langganannya ikut dibatalkan, jadi pemulihannya lewat
 * "Batalkan penghapusan" di menu Hapus Akun (Privasi) supaya semuanya kembali bersamaan.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; staffId: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id: outletId, staffId } = await params;
    const body = (await req.json().catch(() => ({}))) as { isActive?: unknown };
    if (typeof body.isActive !== "boolean") return NextResponse.json({ error: "isActive wajib true/false." }, { status: 400 });

    const [staff] = await db
      .select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role, isActive: staffUsers.isActive, outletId: staffUsers.outletId })
      .from(staffUsers)
      .where(eq(staffUsers.id, staffId))
      .limit(1);
    if (!staff || staff.outletId !== outletId) return NextResponse.json({ error: "Staf tidak ditemukan di outlet ini." }, { status: 404 });
    if (staff.isActive === body.isActive) return NextResponse.json({ ok: true, isActive: staff.isActive });

    if (body.isActive) {
      const confirmed = await db
        .select({ id: accountDeletionRequests.id, ids: accountDeletionRequests.deactivatedStaffIdsJson })
        .from(accountDeletionRequests)
        .where(and(eq(accountDeletionRequests.status, "confirmed")));
      const byDeletion = confirmed.some((r) => {
        try {
          return (JSON.parse(r.ids) as unknown[]).includes(staffId);
        } catch {
          return false;
        }
      });
      if (byDeletion) {
        return NextResponse.json(
          { error: "Akun ini dinonaktifkan karena permintaan hapus akun. Pulihkan lewat menu Hapus Akun (Privasi) → Batalkan penghapusan, supaya outlet dan langganannya ikut aktif kembali." },
          { status: 409 }
        );
      }
    }

    await db.update(staffUsers).set({ isActive: body.isActive }).where(eq(staffUsers.id, staffId));
    if (!body.isActive) await revokeSession(staffId);
    await logAudit({
      outletId,
      action: body.isActive ? "platform_staff_activate" : "platform_staff_deactivate",
      entityType: "staff_user",
      entityId: staffId,
      before: { isActive: staff.isActive },
      after: { isActive: body.isActive, by: admin.name },
    });
    return NextResponse.json({ ok: true, isActive: body.isActive });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
