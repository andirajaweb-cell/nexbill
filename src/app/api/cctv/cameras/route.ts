import { NextRequest } from "next/server";
import { logAudit } from "@/lib/audit/log";
import { withCctv } from "@/lib/cctv/http";
import { addCameras, reorderCameras } from "@/lib/cctv/service";

/** Tambah kamera; `channelCount` > 1 menambahkan semua channel DVR/NVR sekaligus. */
export async function POST(req: NextRequest) {
  return withCctv("manage_devices", async (s) => {
    const cameras = await addCameras(s.outletId, await req.json());
    await logAudit({ outletId: s.outletId, staffUserId: s.sub, action: "cctv.add", entityType: "cctv_camera", entityId: cameras[0].id, after: { names: cameras.map((c) => c.name), ip: cameras[0].ip, brand: cameras[0].brand } });
    return { cameras };
  });
}

/** Simpan urutan kamera di layar split: { ids: string[] }. */
export async function PUT(req: NextRequest) {
  return withCctv("manage_devices", async (s) => {
    await reorderCameras(s.outletId, (await req.json())?.ids);
    return { ok: true };
  });
}
