import { NextResponse } from "next/server";
import { describeError } from "@/lib/api/error";
import { hasPermission, type Permission, type StaffRole } from "@/lib/auth/permissions";
import { getSession, type SessionPayload } from "@/lib/auth/session";
import { CctvError } from "./service";

/** Sesi + izin untuk rute CCTV. Kunci paket Pro ditegakkan getSession() lewat header middleware (featureForApiRequest). */
export async function withCctv(permission: Permission, run: (session: SessionPayload) => Promise<unknown>): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const role = session.role as StaffRole;
    if (!hasPermission(role, permission)) return NextResponse.json({ error: "Role kamu tidak punya akses CCTV." }, { status: 403 });
    return NextResponse.json(await run(session));
  } catch (err: unknown) {
    if (err instanceof CctvError) return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : 500;
    return NextResponse.json({ error: describeError(err) }, { status });
  }
}
