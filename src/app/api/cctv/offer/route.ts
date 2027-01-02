import { NextRequest } from "next/server";
import { withCctv } from "@/lib/cctv/http";
import { validateSdpOffer } from "@/lib/cctv/protocol";
import { CctvError, offerStream } from "@/lib/cctv/service";

export const maxDuration = 30;

/** Jabat tangan WebRTC: SDP offer browser → agent di outlet → SDP answer. Video tidak lewat sini. */
export async function POST(req: NextRequest) {
  return withCctv("view_cctv", async (s) => {
    const body = await req.json();
    const sdp = validateSdpOffer(body?.sdp);
    if (!sdp || typeof body?.cameraId !== "string") throw new CctvError("Permintaan video tidak valid.");
    return { sdp: await offerStream(s.outletId, body.cameraId, body.quality === "main" ? "main" : "sub", sdp) };
  });
}
