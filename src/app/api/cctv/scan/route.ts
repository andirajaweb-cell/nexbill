import { withCctv } from "@/lib/cctv/http";
import { scanCameras } from "@/lib/cctv/service";

export const maxDuration = 30;

/** Cari kamera ONVIF di jaringan outlet lewat semua NexbillAgent yang online. */
export async function POST() {
  return withCctv("manage_devices", (s) => scanCameras(s.outletId));
}
