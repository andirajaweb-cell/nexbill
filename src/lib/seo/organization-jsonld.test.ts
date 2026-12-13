import { describe, expect, it } from "vitest";
import { buildOrganizationJsonLd, organizationSameAs } from "./organization-jsonld";

describe("JSON-LD Organization", () => {
  it("logo, alamat, kontak, dan @id untuk ditautkan dari SoftwareApplication", () => {
    const o = buildOrganizationJsonLd({ socialProfiles: [], playStoreLive: false });
    expect(o["@id"]).toBe("https://www.nexbill.id/#organization");
    expect(o.logo.url).toBe("https://www.nexbill.id/brand/nexbill-logo-square.png");
    expect(o.address.addressLocality).toBe("Kota Bandung");
    expect(o.address.addressCountry).toBe("ID");
    expect(o.telephone).toBe("+6285603322222");
    expect(o.contactPoint.map((c) => c.contactType)).toEqual(["sales", "customer support"]);
    expect(JSON.parse(JSON.stringify(o))).toEqual(o); // aman diserialisasi ke <script>
  });

  it("sameAs: hanya URL https, Play Store setelah rilis produksi, tanpa duplikat", () => {
    expect(organizationSameAs({ socialProfiles: [], playStoreLive: false })).toEqual(["https://www.digitrajasa.web.id"]);
    const all = organizationSameAs({
      socialProfiles: ["https://www.instagram.com/nexbill", "http://tidak-aman.example", "https://www.instagram.com/nexbill"],
      playStoreLive: true,
    });
    expect(all).toEqual([
      "https://www.instagram.com/nexbill",
      "https://play.google.com/store/apps/details?id=id.nexbill.app",
      "https://www.digitrajasa.web.id",
    ]);
  });
});
