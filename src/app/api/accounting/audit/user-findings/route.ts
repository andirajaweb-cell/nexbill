import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { getUserFindings } from "@/lib/accounting/audit/user-findings";
import { normalizeFindingDays } from "@/lib/accounting/audit/user-findings-rules";

/** Internal Control › Kesalahan per user (read-only). ?days=7|30|90 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "view_accounting")) {
      return NextResponse.json({ error: "Role kamu tidak punya akses Accounting." }, { status: 403 });
    }
    return NextResponse.json(await getUserFindings(session.outletId, normalizeFindingDays(req.nextUrl.searchParams.get("days"))));
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
