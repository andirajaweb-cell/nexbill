import { NextRequest } from "next/server";
import { withCctv } from "@/lib/cctv/http";
import { codecAdvice } from "@/lib/cctv/protocol";
import { testCamera } from "@/lib/cctv/service";

export const maxDuration = 30;

/** Tes koneksi kamera dari formulir sebelum disimpan. `id` = kamera yang sedang diubah (kata sandi lama dipakai). */
export async function POST(req: NextRequest) {
  return withCctv("manage_devices", async (s) => {
    const { id, ...input } = await req.json();
    const { codecs } = await testCamera(s.outletId, input, typeof id === "string" ? id : undefined);
    return { codecs, advice: codecAdvice(codecs) };
  });
}
