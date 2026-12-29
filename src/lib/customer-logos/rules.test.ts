import { describe, expect, it } from "vitest";
import { businessRoot } from "@/lib/outlets/business-root";
import { liveAt, logoStatus, parseLogoState, publicLogos, type LogoBusiness } from "./rules";

const NOW = Date.parse("2027-01-20T00:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86400_000).toISOString();
const biz = (o: Partial<LogoBusiness> = {}): LogoBusiness => ({ id: "a", name: "PS A", logoUrl: "https://x.id/a.png", paying: true, state: { noticedAt: ago(15) }, ...o });

describe("logoStatus", () => {
  it("tampil hanya setelah 14 hari sejak pemberitahuan dilihat", () => {
    expect(logoStatus(biz(), NOW)).toBe("live");
    expect(logoStatus(biz({ state: { noticedAt: ago(13.9) } }), NOW)).toBe("waiting");
    expect(logoStatus(biz({ state: {} }), NOW)).toBe("not_noticed");
    expect(logoStatus(biz({ state: { noticedAt: "rusak" } }), NOW)).toBe("not_noticed");
    expect(liveAt(ago(14))).toBe(new Date(NOW).toISOString());
  });
  it("dimatikan pemilik/admin, tidak membayar, atau tanpa logo → tidak tampil", () => {
    expect(logoStatus(biz({ state: { noticedAt: ago(30), ownerHidden: true } }), NOW)).toBe("owner_hidden");
    expect(logoStatus(biz({ state: { noticedAt: ago(30), adminHidden: true } }), NOW)).toBe("admin_hidden");
    expect(logoStatus(biz({ paying: false }), NOW)).toBe("not_paying");
    for (const logoUrl of [null, "", "javascript:alert(1)", "/uploads/a.png", 'https://x.id/"onerror=']) expect(logoStatus(biz({ logoUrl }), NOW)).toBe("no_logo");
  });
});

it("publicLogos: minimal 3 usaha, tanpa id atau status", () => {
  const three = [biz(), biz({ id: "b", name: "PS B" }), biz({ id: "c", name: "PS C" })];
  expect(publicLogos(three.slice(0, 2), NOW)).toEqual([]);
  expect(publicLogos(three, NOW)).toEqual(three.map((b) => ({ name: b.name, logoUrl: b.logoUrl })));
  expect(publicLogos([...three.slice(0, 2), biz({ state: { noticedAt: ago(99), ownerHidden: true } })], NOW)).toEqual([]);
});

it("parseLogoState tahan data rusak", () => {
  for (const v of [null, "rusak", "[]", "3"]) expect(parseLogoState(v)).toEqual({});
});

it("businessRoot menggabungkan cabang ke outlet asal pemilik, tanpa berputar", () => {
  const root = businessRoot([{ id: "u", home: "pusat" }, { id: "p", home: "x" }, { id: "q", home: "y" }], [{ staffUserId: "u", outletId: "pusat" }, { staffUserId: "u", outletId: "cabang" }, { staffUserId: "p", outletId: "y" }, { staffUserId: "q", outletId: "x" }]);
  expect(["pusat", "cabang", "lain", "x", "y"].map(root)).toEqual(["pusat", "pusat", "lain", "x", "y"]);
});
