import { NextRequest, NextResponse } from "next/server";
import { isBotUserAgent } from "@/lib/analytics/google-ads";
import { parsePartner } from "@/lib/partners/rules";
import { submitPartner } from "@/lib/partners/service";

const MESSAGE = { name: "Isi nama Anda.", phone: "Nomor WhatsApp belum benar.", role: "Pilih peran Anda.", consent: "Centang persetujuan dihubungi dulu." } as const;

/** Formulir publik nexbill.id/mitra → CRM. */
export async function POST(req: NextRequest) {
  try {
    const text = await req.text();
    if (text.length > 4000) return NextResponse.json({ error: "Terlalu besar." }, { status: 413 });
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* ditolak parsePartner */
    }
    // Kolom jebakan (tak terlihat manusia) atau bot perayap: pura-pura berhasil, tidak disimpan.
    if ((body as { website?: unknown } | null)?.website || isBotUserAgent(req.headers.get("user-agent"))) return NextResponse.json({ ok: true });
    const parsed = parsePartner(body);
    if (!parsed.ok) return NextResponse.json({ error: MESSAGE[parsed.error] }, { status: 400 });
    if ((await submitPartner(parsed.value)) === "busy") return NextResponse.json({ error: "Sedang ramai. Coba lagi nanti atau hubungi kami lewat WhatsApp." }, { status: 429 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[mitra] gagal menyimpan pendaftaran:", err);
    return NextResponse.json({ error: "Gagal mengirim. Coba lagi atau hubungi kami lewat WhatsApp." }, { status: 500 });
  }
}
