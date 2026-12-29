import { describe, expect, it } from "vitest";
import { buildChecklist } from "@/lib/onboarding/checklist";
import { CONSENT_NO_TAG, CONSENT_YES_TAG, dueOnboardingStep, FOLLOW_UP_NAME, FOLLOW_UP_TEXT, nextFollowUp, onboardingEmail, type FollowUpActivity } from "./rules";

const T0 = Date.parse("2026-12-01T04:00:00Z"); // 11.00 WIB
const DAY = 86400_000;
const iso = (d: number) => new Date(T0 + d * DAY).toISOString();

describe("email panduan trial", () => {
  const yes = { consentAt: iso(0), lang: "id" };
  const due = (state: Parameters<typeof dueOnboardingStep>[0], d: number) => dueOnboardingStep(state, iso(0), T0 + d * DAY);
  it("hanya yang setuju, sesuai jadwal, tidak menumpuk", () => {
    expect([due(null, 1), due(undefined, 1)]).toEqual([null, null]);
    expect([0.5, 1, 3, 7, 10].map((d) => due(yes, d))).toEqual([null, "d1", "d3", "d7", null]);
    expect(due({ ...yes, sent: { d1: iso(1) } }, 2)).toBeNull();
    expect(due({ ...yes, stoppedAt: iso(1) }, 3)).toBeNull();
    expect(dueOnboardingStep(yes, iso(0), T0 + DAY + 10 * 3600_000)).toBeNull(); // 21.00 WIB
  });
  const facts = { hasAddress: false, hasCountry: true, activeUnits: 2, zeroRateUnits: 2, configuredNonCashMethods: 0, staffCount: 0, controlDevices: 0, hasPrinter: false, products: 0, shifts: 0, sessions: 0 };
  const mail = (f: typeof facts, lang = "id") => onboardingEmail({ step: "d1", lang, ownerName: "<b>Budi</b>", outletName: "Arena & PS", checklist: buildChecklist(f), appUrl: "https://d.id", unsubscribeUrl: "https://d.id/berhenti-email?token=t" });
  it("isi mengikuti langkah yang belum selesai, aman dari HTML, selalu ada tautan berhenti", () => {
    const m = mail(facts);
    expect(m.subject).toBe("Langkah berikutnya untuk Arena & PS");
    expect((m.html.match(/<li/g) ?? []).length).toBe(3);
    expect(m.html).toContain("Isi tarif sewa per jam");
    expect(m.html).not.toContain("<b>Budi");
    expect(m.html).toContain("berhenti-email?token=t");
    expect(mail(facts, "th").html).toContain("Set the hourly rate");
    const done = mail({ ...facts, hasAddress: true, zeroRateUnits: 0, configuredNonCashMethods: 1, staffCount: 1, controlDevices: 1, hasPrinter: true, products: 1, shifts: 1, sessions: 1 });
    expect(done.html).toContain("/dashboard/reports");
    expect(done.html).not.toContain("<li");
  });
});

describe("follow-up WhatsApp", () => {
  const act = (d: number, type: string, content: string, by: string | null = "Bot Marketing WA"): FollowUpActivity => ({ type, content, createdByName: by, createdAt: iso(d) });
  const consent = act(0, "catatan", `${CONSENT_YES_TAG} — ok`);
  const fu = (d: number) => act(d, "whatsapp", "Kirim WA via bot", FOLLOW_UP_NAME);
  const run = (activities: FollowUpActivity[], d: number, p: Partial<Parameters<typeof nextFollowUp>[0]> = {}) =>
    nextFollowUp({ source: "whatsapp", status: "dihubungi", convertedOutletId: null, activities, isInbound: (a) => a.content.startsWith("↩"), isHuman: (a) => a.createdByName === "Admin", switchedOff: false, nowMs: T0 + d * DAY, ...p });

  it("tanpa persetujuan tidak pernah dikirim", () => {
    expect(run([act(0, "whatsapp", "↩ halo")], 5)).toBeNull();
    expect(run([act(0, "catatan", `${CONSENT_NO_TAG} — tidak`)], 5)).toBeNull();
    expect(run([consent, act(1, "catatan", `${CONSENT_NO_TAG} — tidak`)], 5)).toBeNull();
  });
  it("maksimal dua pesan: hari 2 lalu 5 hari kemudian", () => {
    expect([run([consent], 1), run([consent], 2)]).toEqual([null, 1]);
    expect(run([consent, act(1.5, "whatsapp", "↩ nanya lagi")], 2)).toBeNull(); // dihitung dari chat terakhir
    expect([run([consent, fu(2)], 6), run([consent, fu(2)], 7)]).toEqual([null, 2]);
    expect(run([consent, fu(2), fu(7)], 20)).toBeNull();
  });
  it("berhenti bila dibalas, ditangani admin, sudah daftar, dimatikan, menolak, malam, atau kedaluwarsa", () => {
    expect(run([consent, fu(2), act(3, "whatsapp", "↩ oke")], 20)).toBeNull();
    expect(run([consent, act(1, "whatsapp", "halo", "Admin")], 5)).toBeNull();
    expect(run([consent], 5, { convertedOutletId: "o" })).toBeNull();
    expect(run([consent], 5, { status: "tidak_tertarik" })).toBeNull();
    expect(run([consent], 5, { source: "google_maps" })).toBeNull();
    expect(run([consent], 5, { switchedOff: true })).toBeNull();
    expect(run([consent], 5 + 10 / 24)).toBeNull();
    expect(run([consent], 31)).toBeNull();
  });
  it("pesan pertama selalu memuat cara berhenti", () => {
    for (const t of Object.values(FOLLOW_UP_TEXT[1])) expect(t).toContain("*STOP*");
  });
});
