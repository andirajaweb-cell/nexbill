import type { LeadPriority, LeadStatus, LeadTemperature } from "./constants";

/**
 * Skor lead 0–100 (G3, 2026-12-29) — MURNI, dihitung dari data yang sudah ada di CRM, jadi tidak perlu
 * kolom baru dan selalu ikut data terbaru. Diuji di lead-score.test.ts. Setiap poin punya alasan yang
 * ditampilkan ke admin, supaya urutannya bisa diperiksa (bukan tebakan AI).
 *
 *   Niat 45 · Keaktifan 25 · Kecocokan usaha 20 · Kebutuhan 10
 */
export interface ScorableLead {
  status: LeadStatus;
  temperature: LeadTemperature | null;
  priority: LeadPriority | null;
  source: string;
  unitCount: number | null;
  painPoints: string | null;
  currentBilling: string | null;
  phone: string | null;
  waNumber: string | null;
  businessStatus: string | null;
  lastInboundAt?: string | null;
  createdAt: string;
}

export type ScoreBand = "tinggi" | "sedang" | "rendah" | "selesai";
export const SCORE_BAND_LABEL: Record<ScoreBand, string> = { tinggi: "Hubungi dulu", sedang: "Tertarik", rendah: "Awal", selesai: "Selesai" };

export interface LeadScore {
  score: number;
  band: ScoreBand;
  reasons: { label: string; points: number }[];
}

const DAY = 86400_000;

export function scoreLead(l: ScorableLead, nowMs: number): LeadScore {
  // Sudah jadi pelanggan / menolak / usahanya tutup → tidak ikut diprioritaskan.
  if (l.status === "closing") return { score: 0, band: "selesai", reasons: [{ label: "Sudah jadi pelanggan", points: 0 }] };
  if (l.status === "tidak_tertarik") return { score: 0, band: "selesai", reasons: [{ label: "Tidak tertarik", points: 0 }] };
  if (l.status === "tutup" || l.businessStatus === "CLOSED_PERMANENTLY") return { score: 0, band: "selesai", reasons: [{ label: "Usaha tutup", points: 0 }] };

  const reasons: LeadScore["reasons"] = [];
  const add = (label: string, points: number) => reasons.push({ label, points });

  if (l.status === "trial") add("Sedang trial", 45);
  else if (l.status === "demo") add("Tahap demo", 45);
  else if (l.temperature === "hot") add("Minat langsung (HOT)", 40);
  else if (l.temperature === "warm") add("Mulai tertarik (WARM)", 20);

  // Pendaftaran di website dihitung sebagai aktivitas dari prospek, sama seperti chat masuk.
  const activity = [l.lastInboundAt, l.source === "website" ? l.createdAt : null].map((v) => (v ? Date.parse(v) : NaN)).filter(Number.isFinite);
  if (activity.length) {
    const days = (nowMs - Math.max(...activity)) / DAY;
    if (days <= 1) add("Aktif dalam 24 jam", 25);
    else if (days <= 3) add("Aktif 3 hari terakhir", 20);
    else if (days <= 7) add("Aktif 7 hari terakhir", 12);
    else if (days <= 30) add("Aktif 30 hari terakhir", 5);
  }

  if (l.unitCount && l.unitCount > 0) add(`${l.unitCount} unit`, l.unitCount >= 10 ? 20 : l.unitCount >= 5 ? 15 : 6);
  else if (l.priority === "A") add("Prioritas A (jumlah unit belum diketahui)", 10);
  else if (l.priority === "B") add("Prioritas B (jumlah unit belum diketahui)", 5);

  if (l.painPoints?.trim()) add("Kendala sudah diketahui", 6);
  if (l.currentBilling?.trim()) add("Billing sekarang diketahui", 4);

  if (!l.phone?.trim() && !l.waNumber) add("Belum ada nomor kontak", -15);
  if (l.businessStatus === "CLOSED_TEMPORARILY") add("Google: tutup sementara", -20);

  const score = Math.max(0, Math.min(100, reasons.reduce((s, r) => s + r.points, 0)));
  return { score, band: score >= 80 ? "tinggi" : score >= 50 ? "sedang" : "rendah", reasons };
}
