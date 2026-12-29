import type { LeadStatus } from "./constants";

/** Aturan MURNI penyambung pendaftaran/pembayaran → CRM (lihat signup-link.ts), diuji di signup-rules.test.ts. */

export interface LeadCandidate {
  id: string;
  source: string;
  status: LeadStatus;
  convertedOutletId: string | null;
  updatedAt: string;
}

/**
 * Lead yang ditautkan ke outlet baru bila nomornya cocok dengan beberapa lead: yang belum punya outlet
 * didahulukan, lalu yang pernah chat WhatsApp, lalu yang terbaru. Lead yang sudah tertaut ke outlet lain
 * tidak dipakai (pemilik yang sama mendaftarkan usaha kedua → lead baru).
 */
export function pickLeadForOutlet<T extends LeadCandidate>(rows: readonly T[], outletId: string): T | null {
  const own = rows.find((r) => r.convertedOutletId === outletId);
  if (own) return own;
  return (
    rows
      .filter((r) => !r.convertedOutletId)
      .sort((a, b) => Number(b.source === "whatsapp") - Number(a.source === "whatsapp") || b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  );
}

/** Status setelah mendaftar trial. "closing" tidak diturunkan; yang tadinya menolak/tutup ternyata mendaftar → trial. */
export function statusAfterSignup(current: LeadStatus): LeadStatus {
  return current === "closing" ? "closing" : "trial";
}

/** Pembayaran yang berarti "jadi pelanggan": langganan. Isi deposit, belanja alat, dan add-on AI tidak dihitung. */
export function isCustomerPayment(invoice: { type: string; amount: number }): boolean {
  return invoice.amount > 0 && ["subscription_fee", "cart_order", "group_renewal"].includes(invoice.type);
}
