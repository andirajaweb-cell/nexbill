import { NextRequest } from "next/server";
import { logAudit } from "@/lib/audit/log";
import { withCctv } from "@/lib/cctv/http";
import { deleteCamera, updateCamera } from "@/lib/cctv/service";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  return withCctv("manage_devices", async (s) => {
    const camera = await updateCamera(s.outletId, (await params).id, await req.json());
    await logAudit({ outletId: s.outletId, staffUserId: s.sub, action: "cctv.update", entityType: "cctv_camera", entityId: camera.id, after: { name: camera.name, ip: camera.ip, brand: camera.brand } });
    return { camera };
  });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  return withCctv("manage_devices", async (s) => {
    const { id } = await params;
    const name = await deleteCamera(s.outletId, id);
    await logAudit({ outletId: s.outletId, staffUserId: s.sub, action: "cctv.delete", entityType: "cctv_camera", entityId: id, before: { name } });
    return { ok: true };
  });
}
