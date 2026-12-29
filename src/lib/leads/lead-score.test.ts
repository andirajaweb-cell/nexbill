import { describe, expect, it } from "vitest";
import { scoreLead, type ScorableLead } from "./lead-score";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86400_000).toISOString();
const lead = (p: Partial<ScorableLead> = {}): ScorableLead => ({ status: "baru", temperature: null, priority: null, source: "google_maps", unitCount: null, painPoints: null, currentBilling: null, phone: "0812", waNumber: null, businessStatus: null, lastInboundAt: null, createdAt: ago(1), ...p });
const score = (p: Partial<ScorableLead>) => scoreLead(lead(p), NOW);

describe("skor lead", () => {
  it("prospek HOT 8 unit yang baru chat masuk prioritas tinggi", () => {
    expect(score({ temperature: "hot", lastInboundAt: ago(0.5), unitCount: 8, source: "whatsapp" })).toMatchObject({ score: 80, band: "tinggi" });
  });
  it("maksimum 100, dan setiap poin punya alasan", () => {
    const s = score({ status: "trial", lastInboundAt: ago(0), unitCount: 20, painPoints: "kas selisih", currentBilling: "buku" });
    expect(s.score).toBe(100);
    expect(s.reasons.reduce((a, r) => a + r.points, 0)).toBe(100);
  });
  it("lead Google Maps dingin tetap rendah; keaktifan menurun seiring waktu", () => {
    expect(score({ priority: "A" })).toMatchObject({ score: 10, band: "rendah" });
    const at = (d: number) => score({ temperature: "warm", lastInboundAt: ago(d) }).score;
    expect([at(0), at(2), at(6), at(20), at(60)]).toEqual([45, 40, 32, 25, 20]);
  });
  it("pendaftar website dihitung aktif walau belum chat", () => {
    expect(score({ status: "trial", source: "website", unitCount: 6 }).score).toBe(85);
  });
  it("pelanggan, penolak, dan usaha tutup tidak ikut diprioritaskan", () => {
    for (const p of [{ status: "closing" }, { status: "tidak_tertarik" }, { status: "tutup" }, { businessStatus: "CLOSED_PERMANENTLY" }] as Partial<ScorableLead>[]) expect(score({ temperature: "hot", unitCount: 20, ...p })).toMatchObject({ score: 0, band: "selesai" });
  });
  it("tanpa nomor kontak dikurangi, tidak pernah negatif", () => {
    expect(score({ phone: null }).score).toBe(0);
    expect(score({ phone: null, temperature: "hot" }).score).toBe(25);
  });
});
