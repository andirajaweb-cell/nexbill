import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { withCctv } from "@/lib/cctv/http";
import { cctvIceServers, listCameras, listCctvAgents } from "@/lib/cctv/service";

/** Daftar kamera outlet sesi (tanpa kata sandi), PC agent-nya, dan server ICE untuk WebRTC. */
export async function GET() {
  return withCctv("view_cctv", async (s) => {
    const [cameras, agents] = await Promise.all([listCameras(s.outletId), listCctvAgents(s.outletId)]);
    return { outletId: s.outletId, cameras, agents, canManage: hasPermission(s.role as StaffRole, "manage_devices"), iceServers: cctvIceServers() };
  });
}
