import { describe, expect, it } from "vitest";
import { monthlyCommission } from "@/lib/referral/terms";
import { parsePartner, partnerActivityText } from "./rules";

const ok = { name: "Budi", phone: "0812-3456-7890", role: "teknisi", city: "Bandung", consent: true };

describe("parsePartner", () => {
  it("menormalkan nomor dan mewajibkan persetujuan", () => {
    const r = parsePartner(ok);
    expect(r).toMatchObject({ ok: true, value: { phone: "6281234567890", role: "teknisi", note: null } });
    expect(parsePartner({ ...ok, consent: "ya" })).toEqual({ ok: false, error: "consent" });
  });
  it("menolak masukan rusak", () => {
    expect(parsePartner(null)).toEqual({ ok: false, error: "name" });
    expect(parsePartner({ ...ok, phone: "123" })).toEqual({ ok: false, error: "phone" });
    expect(parsePartner({ ...ok, role: "toString" })).toEqual({ ok: false, error: "role" });
  });
  it("catatan CRM bertanda #mitra", () => {
    const r = parsePartner({ ...ok, note: "punya 20 kenalan" });
    expect(r.ok && partnerActivityText(r.value)).toMatch(/^#mitra .*\nPeran: Teknisi.*\nKota: Bandung\nCatatan: punya 20 kenalan$/);
  });
});

it("ilustrasi komisi mengikuti tarif program", () => {
  expect(monthlyCommission(199000, 1)).toBe(39800);
  expect(monthlyCommission(199000, 5)).toBe(199000);
});
