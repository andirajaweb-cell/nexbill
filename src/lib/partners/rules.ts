import { normalizePhone } from "@/lib/whatsapp-support/rules";

/** Pendaftaran calon mitra dari nexbill.id/mitra → CRM (G12). MURNI, diuji di rules.test.ts. */
export const PARTNER_ROLES = {
  teknisi: "Teknisi / servis konsol",
  penjual: "Penjual konsol & aksesoris",
  komunitas: "Komunitas / penyelenggara turnamen",
  kreator: "Kreator konten",
  pemilik: "Pemilik rental PS",
  lainnya: "Lainnya",
} as const;
export type PartnerRole = keyof typeof PARTNER_ROLES;

/** Kategori lead di CRM — bukan calon pelanggan, jadi tidak dihitung sebagai lead di Growth Center. */
export const PARTNER_CATEGORY = "Calon mitra";
export const PARTNER_TAG = "#mitra";
/** Batas pendaftaran per jam untuk seluruh situs (tanpa menyimpan IP). */
export const PARTNER_HOURLY_CAP = 30;

export interface PartnerApplication {
  name: string;
  phone: string;
  role: PartnerRole;
  city: string | null;
  note: string | null;
}
export type PartnerError = "name" | "phone" | "role" | "consent";

const line = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");

export function parsePartner(raw: unknown): { ok: true; value: PartnerApplication } | { ok: false; error: PartnerError } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = line(b.name, 80);
  const phone = normalizePhone(line(b.phone, 30));
  if (name.length < 2) return { ok: false, error: "name" };
  if (!phone || !/^\d{9,15}$/.test(phone)) return { ok: false, error: "phone" };
  if (typeof b.role !== "string" || !Object.hasOwn(PARTNER_ROLES, b.role)) return { ok: false, error: "role" };
  if (b.consent !== true) return { ok: false, error: "consent" };
  return { ok: true, value: { name, phone, role: b.role as PartnerRole, city: line(b.city, 60) || null, note: line(b.note, 300) || null } };
}

export function partnerActivityText(a: PartnerApplication): string {
  return [`${PARTNER_TAG} Mendaftar sebagai mitra dari nexbill.id/mitra (setuju dihubungi lewat WhatsApp).`, `Peran: ${PARTNER_ROLES[a.role]}`, a.city && `Kota: ${a.city}`, a.note && `Catatan: ${a.note}`].filter(Boolean).join("\n");
}
