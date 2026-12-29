import { NextResponse } from "next/server";
import { publicCustomerLogos } from "@/lib/customer-logos/service";

// Statis (di-cache Vercel, diperbarui tiap jam); dibuang seketika lewat tag saat logo dimatikan.
export const dynamic = "force-static";

export async function GET() {
  return NextResponse.json({ logos: await publicCustomerLogos() });
}
