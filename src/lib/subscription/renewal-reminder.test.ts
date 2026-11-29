import { describe, expect, it } from "vitest";
import { inRenewalReminderWindow, renewalDates, renewalReminderTag } from "./renewal-reminder";

const DAY = 86_400_000;
const now = Date.parse("2026-12-01T03:00:00Z");

describe("pengingat perpanjangan langganan (H-5)", () => {
  it("batas kesempatan membayar = tanggal habis + 7 hari masa tenggang", () => {
    const d = renewalDates("2026-12-05T03:00:00.000Z", null, now);
    expect(d?.graceUntil).toBe("2026-12-12T03:00:00.000Z");
    expect(d?.daysLeft).toBe(4);
  });

  it("graceUntil yang sudah tercatat dipakai apa adanya", () => {
    expect(renewalDates("2026-12-05T03:00:00.000Z", "2026-12-20T00:00:00.000Z", now)?.graceUntil).toBe("2026-12-20T00:00:00.000Z");
  });

  it("jendela pengingat: aktif, 0–5 hari sebelum habis", () => {
    expect(inRenewalReminderWindow("active", new Date(now + 5 * DAY).toISOString(), now)).toBe(true);
    expect(inRenewalReminderWindow("active", new Date(now + 6 * DAY).toISOString(), now)).toBe(false);
    expect(inRenewalReminderWindow("active", new Date(now + 1000).toISOString(), now)).toBe(true);
    expect(inRenewalReminderWindow("active", new Date(now - DAY).toISOString(), now)).toBe(false);
    expect(inRenewalReminderWindow("trial", new Date(now + 2 * DAY).toISOString(), now)).toBe(false);
    expect(inRenewalReminderWindow("free_forever", new Date(now + 2 * DAY).toISOString(), now)).toBe(false);
    expect(inRenewalReminderWindow("active", null, now)).toBe(false);
  });

  it("penanda periode untuk mencegah email ganda", () => {
    expect(renewalReminderTag("2026-12-05T03:00:00.000Z")).toBe("[periode 2026-12-05]");
  });
});
