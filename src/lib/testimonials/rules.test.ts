import { describe, expect, it } from "vitest";
import { dashboardAsk, MIN_SESSIONS, parseSubmission, publishBlocker, toPublic, type Testimonial } from "./rules";

const text = "Tutup shift jadi lebih rapi karena uang laci langsung dicocokkan sistem.";
const base = { text, authorName: "Budi", city: "Bandung", showOutlet: true, consent: true };

describe("parseSubmission", () => {
  it("izin wajib dicentang secara tegas", () => {
    expect(parseSubmission(base).ok).toBe(true);
    for (const consent of [undefined, false, "true", 1]) expect(parseSubmission({ ...base, consent })).toEqual({ ok: false, error: "consent" });
  });
  it("panjang, nama, tautan, dan nomor HP", () => {
    expect(parseSubmission({ ...base, text: "bagus" })).toEqual({ ok: false, error: "short" });
    expect(parseSubmission({ ...base, text: "a".repeat(501) })).toEqual({ ok: false, error: "long" });
    expect(parseSubmission({ ...base, authorName: " " })).toEqual({ ok: false, error: "name" });
    expect(parseSubmission({ ...base, text: `${text} hubungi 0812-3456-7890` })).toEqual({ ok: false, error: "contact" });
    expect(parseSubmission({ ...base, text: `${text} https://x.id` })).toEqual({ ok: false, error: "contact" });
    expect(parseSubmission(null)).toEqual({ ok: false, error: "consent" });
  });
});

describe("penerbitan", () => {
  const t: Testimonial = { outletId: "o1", outletName: "PS Budi", text, authorName: "Budi", city: "Bandung", showOutlet: true, status: "pending", adminNote: "x", consentAt: "2026-12-01", consentBy: "s1", updatedAt: "u", customerSince: "2026-08-03T00:00:00Z" };
  it("menolak akun demo, outlet yang belum memakai, dan teks yang menyebut pesaing", () => {
    expect(publishBlocker(t, { demo: false, sessions: MIN_SESSIONS })).toBeNull();
    expect(publishBlocker(t, { demo: true, sessions: 999 })).toMatch(/demo/);
    expect(publishBlocker(t, { demo: false, sessions: 3 })).toMatch(/3 sesi/);
    expect(publishBlocker({ ...t, text: `${text} Dulu pakai Kubik.` }, { demo: false, sessions: 99 })).toMatch(/pesaing/);
  });
  it("versi publik tidak membawa id, catatan admin, atau nama outlet yang disembunyikan", () => {
    expect(toPublic(t)).toEqual({ text, author: "Budi", place: "PS Budi, Bandung", since: "2026-08" });
    expect(JSON.stringify(toPublic({ ...t, showOutlet: false }))).not.toMatch(/PS Budi|o1|s1/);
  });
});

describe("dashboardAsk", () => {
  const f = { paying: true, demo: false, sessions: 50, hasTestimonial: false, referrals: 0 };
  it("hanya pelanggan bayar yang rutin memakai; testimoni dulu, lalu referral", () => {
    expect(dashboardAsk(f, [])).toBe("testimonial");
    expect(dashboardAsk(f, ["testimonial"])).toBe("referral");
    expect(dashboardAsk({ ...f, hasTestimonial: true }, [])).toBe("referral");
    expect(dashboardAsk({ ...f, hasTestimonial: true, referrals: 2 }, [])).toBeNull();
    expect(dashboardAsk(f, ["testimonial", "referral"])).toBeNull();
    expect(dashboardAsk({ ...f, paying: false }, [])).toBeNull();
    expect(dashboardAsk({ ...f, demo: true }, [])).toBeNull();
    expect(dashboardAsk({ ...f, sessions: 5 }, [])).toBeNull();
  });
});
