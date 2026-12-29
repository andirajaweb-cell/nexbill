import { NextResponse } from "next/server";
import { publicTestimonials } from "@/lib/testimonials/service";

// Statis (di-cache Vercel); dibuang seketika lewat tag saat testimoni disetujui atau dicabut.
export const dynamic = "force-static";

export async function GET() {
  return NextResponse.json({ testimonials: await publicTestimonials() });
}
