import { describe, expect, it } from "vitest";
import { buildPcRateRule, buildPcStartBody, buildPcUnitCreate, packagesForPc, filterUnitsByKind, isPcUnit, normalizeUnitKind, normalizeUnitRounding, normalizeZone, pcSpecLabel, PC_CONSOLE_TYPE, zonesOf } from "./rules";
import { effectiveRoundingMinutes } from "@/lib/rental/charge";
import { pickPricingRule } from "@/lib/rental/rate-rules";

describe("unitKind", () => {
  it("normalizeUnitKind: hanya 'pc' jadi pc, sisanya console", () => {
    expect(normalizeUnitKind("pc")).toBe("pc");
    expect(normalizeUnitKind("console")).toBe("console");
    expect(normalizeUnitKind(null)).toBe("console");
    expect(normalizeUnitKind(undefined)).toBe("console");
    expect(normalizeUnitKind("PC")).toBe("console");
  });
  it("pisah unit per papan", () => {
    const units = [{ unitKind: "pc" }, { unitKind: "console" }, { unitKind: null }, {}];
    expect(filterUnitsByKind(units, "pc")).toEqual([{ unitKind: "pc" }]);
    expect(filterUnitsByKind(units, "console")).toEqual([{ unitKind: "console" }, { unitKind: null }, {}]);
    expect(isPcUnit({ unitKind: "pc" })).toBe(true);
    expect(isPcUnit({ unitKind: "console" })).toBe(false);
  });
});

describe("buildPcUnitCreate", () => {
  it("input valid → body create rental_units untuk seat PC", () => {
    const r = buildPcUnitCreate({ name: "  PC 01 ", pcSpec: " Ryzen 5 · RTX 3060 ", hourlyRate: 8000.4, note: "  VIP " });
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.value).toEqual({
        name: "PC 01",
        unitKind: "pc",
        consoleType: PC_CONSOLE_TYPE,
        tvType: "analog_tv",
        hourlyRate: 8000,
        pcSpec: "Ryzen 5 · RTX 3060",
        note: "VIP",
      });
  });
  it("spec & note kosong jadi null", () => {
    const r = buildPcUnitCreate({ name: "PC 02", pcSpec: "   ", hourlyRate: 0 });
    expect(r.ok && r.value.pcSpec).toBe(null);
    expect(r.ok && r.value.note).toBe(null);
    expect(r.ok && r.value.hourlyRate).toBe(0);
  });
  it("menolak nama kosong, nama kepanjangan, tarif negatif/bukan angka, spec kepanjangan", () => {
    expect(buildPcUnitCreate({ name: "   ", hourlyRate: 1000 }).ok).toBe(false);
    expect(buildPcUnitCreate({ name: "x".repeat(61), hourlyRate: 1000 }).ok).toBe(false);
    expect(buildPcUnitCreate({ name: "PC", hourlyRate: -1 }).ok).toBe(false);
    expect(buildPcUnitCreate({ name: "PC", hourlyRate: Number("abc") }).ok).toBe(false);
    expect(buildPcUnitCreate({ name: "PC", hourlyRate: 1000, pcSpec: "y".repeat(201) }).ok).toBe(false);
  });
});

describe("pcSpecLabel", () => {
  it("pakai spec bila ada, selain itu fallback", () => {
    expect(pcSpecLabel("RTX 4060", "PC gaming")).toBe("RTX 4060");
    expect(pcSpecLabel("  ", "PC gaming")).toBe("PC gaming");
    expect(pcSpecLabel(null, "PC gaming")).toBe("PC gaming");
  });
});

describe("tarif PC: pembulatan per seat", () => {
  it("menerima kosong (ikut outlet) dan 1–240 menit, menolak sisanya", () => {
    expect(normalizeUnitRounding(null)).toEqual({ ok: true, value: null });
    expect(normalizeUnitRounding("")).toEqual({ ok: true, value: null });
    expect(normalizeUnitRounding("15")).toEqual({ ok: true, value: 15 });
    expect(normalizeUnitRounding(1)).toEqual({ ok: true, value: 1 });
    expect(normalizeUnitRounding(0)).toEqual({ ok: false });
    expect(normalizeUnitRounding(2.5)).toEqual({ ok: false });
    expect(normalizeUnitRounding(500)).toEqual({ ok: false });
  });

  it("pembulatan seat menang atas outlet; kosong ikut outlet", () => {
    expect(effectiveRoundingMinutes(1, 15)).toBe(1);
    expect(effectiveRoundingMinutes(null, 15)).toBe(15);
    expect(effectiveRoundingMinutes(undefined, null)).toBe(1);
    expect(effectiveRoundingMinutes(0, 30)).toBe(30);
  });
});

describe("tarif PC: zona", () => {
  it("nama zona dirapikan; kosong = tanpa zona", () => {
    expect(normalizeZone("  VIP   Room ")).toBe("VIP Room");
    expect(normalizeZone("   ")).toBeNull();
    expect(normalizeZone(5)).toBeNull();
    expect(normalizeZone("x".repeat(50))!.length).toBe(30);
  });

  it("daftar zona unik & urut alami", () => {
    expect(zonesOf([{ zone: "VIP" }, { zone: "Regular" }, { zone: null }, { zone: "Zona 10" }, { zone: "Zona 2" }, { zone: " VIP " }])).toEqual(["Regular", "VIP", "Zona 2", "Zona 10"]);
  });
});

describe("tarif PC: aturan jam (happy hour)", () => {
  it("persen → pengali, hari diurutkan, consoleType pc", () => {
    expect(buildPcRateRule({ name: " Malam ", days: ["sat", "fri"], startTime: "22:00", endTime: "06:00", mode: "percent", value: 80 })).toEqual({
      ok: true,
      value: { name: "Malam", consoleType: "pc", daysOfWeek: "fri,sat", startTime: "22:00", endTime: "06:00", rateType: "multiplier", rateValue: 0.8, priority: 0 },
    });
  });

  it("tarif tetap", () => {
    expect(buildPcRateRule({ name: "Pagi", days: ["mon"], startTime: "08:00", endTime: "12:00", mode: "fixed", value: 4000 })).toMatchObject({ ok: true, value: { rateType: "fixed", rateValue: 4000 } });
  });

  it("menolak input yang salah", () => {
    expect(buildPcRateRule({ name: "", days: ["mon"], startTime: "08:00", endTime: "12:00", mode: "fixed", value: 1 }).ok).toBe(false);
    expect(buildPcRateRule({ name: "A", days: [], startTime: "08:00", endTime: "12:00", mode: "fixed", value: 1 }).ok).toBe(false);
    expect(buildPcRateRule({ name: "A", days: ["mon"], startTime: "8:00", endTime: "12:00", mode: "fixed", value: 1 }).ok).toBe(false);
    expect(buildPcRateRule({ name: "A", days: ["mon"], startTime: "12:00", endTime: "12:00", mode: "fixed", value: 1 }).ok).toBe(false);
    expect(buildPcRateRule({ name: "A", days: ["mon"], startTime: "08:00", endTime: "12:00", mode: "percent", value: 0 }).ok).toBe(false);
    expect(buildPcRateRule({ name: "A", days: ["mon"], startTime: "08:00", endTime: "12:00", mode: "fixed", value: -5 }).ok).toBe(false);
  });

  it("aturan PC hanya berlaku untuk seat PC, bukan PS", () => {
    const r = buildPcRateRule({ name: "Malam", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], startTime: "00:00", endTime: "23:59", mode: "percent", value: 50 });
    if (!r.ok) throw new Error("aturan uji tidak valid");
    const at = new Date("2026-12-21T05:00:00Z");
    expect(pickPricingRule({ consoleType: "pc" }, [r.value], at)?.name).toBe("Malam");
    expect(pickPricingRule({ consoleType: "ps4" }, [r.value], at)).toBeNull();
  });
});

describe("mulai sesi PC: paket & durasi", () => {
  it("paket untuk PC = rental_package aktif berdurasi, lingkup semua atau PC", () => {
    const promos = [
      { id: "a", name: "3 Jam semua", type: "rental_package", isActive: true, consoleType: "any", durationMinutes: 180, packagePrice: 20000 },
      { id: "b", name: "Malam PC", type: "rental_package", isActive: true, consoleType: "pc", durationMinutes: 480, packagePrice: 35000 },
      { id: "c", name: "PS5 2 jam", type: "rental_package", isActive: true, consoleType: "ps5", durationMinutes: 120, packagePrice: 25000 },
      { id: "d", name: "Nonaktif", type: "rental_package", isActive: false, consoleType: "pc", durationMinutes: 60, packagePrice: 5000 },
      { id: "e", name: "Happy hour", type: "happy_hour", isActive: true, consoleType: "pc", durationMinutes: 60, packagePrice: 0 },
    ];
    expect(packagesForPc(promos).map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("body mulai: bebas / durasi / paket", () => {
    expect(buildPcStartBody("u1", { kind: "open" })).toEqual({ rentalUnitId: "u1" });
    expect(buildPcStartBody("u1", { kind: "minutes", minutes: 60 })).toEqual({ rentalUnitId: "u1", plannedMinutes: 60 });
    expect(buildPcStartBody("u1", { kind: "minutes", minutes: 0 })).toEqual({ rentalUnitId: "u1" });
    expect(buildPcStartBody("u1", { kind: "package", promoId: "b" })).toEqual({ rentalUnitId: "u1", promoId: "b" });
  });
});
