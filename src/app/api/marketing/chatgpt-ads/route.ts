import { NextResponse } from "next/server";
import { loadChatgptAdsSettings } from "@/lib/analytics/chatgpt-ads-server";

/** Konfigurasi publik pixel ChatGPT Ads (tanpa rahasia) — dibaca lib/analytics/chatgpt-ads-client.ts. */
export async function GET() {
  const s = await loadChatgptAdsSettings();
  return NextResponse.json(
    { pixelEnabled: s.pixelEnabled, pixelId: s.pixelId, debug: s.debug, signupEvent: s.signupEvent, paidEvent: s.paidEvent },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } }
  );
}
