import { ORG_CONTACT, ORG_SOCIAL_PROFILES, SALES_WHATSAPP, SITE_URL } from "@/lib/site-config";
import { ANDROID_CLOSED_TESTING, PLAY_LISTING_URL } from "@/lib/android-beta";

/**
 * JSON-LD Organization untuk app/layout.tsx (2026-12-13) — MURNI, diuji di organization-jsonld.test.ts.
 * Node ini terpisah dari SoftwareApplication supaya Google bisa menautkan produk ke entitas penerbit
 * yang nyata (logo, alamat, kontak, profil resmi) — dasar panel merek / Knowledge Graph.
 * `sameAs` hanya berisi profil yang benar ada: ORG_SOCIAL_PROFILES (diisi manual), Play Store
 * setelah rilis produksi, dan situs induk Digitrajasa.
 */
export function organizationSameAs(opts: { socialProfiles?: string[]; playStoreLive?: boolean } = {}): string[] {
  const social = (opts.socialProfiles ?? ORG_SOCIAL_PROFILES).filter((u) => /^https:\/\/[^\s]+$/.test(u));
  const playLive = opts.playStoreLive ?? !ANDROID_CLOSED_TESTING;
  return [...new Set([...social, ...(playLive ? [PLAY_LISTING_URL] : []), "https://www.digitrajasa.web.id"])];
}

export function buildOrganizationJsonLd(opts: { socialProfiles?: string[]; playStoreLive?: boolean } = {}) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: "NEXBILL",
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}/brand/nexbill-logo-square.png`,
    },
    email: ORG_CONTACT.email,
    telephone: `+${SALES_WHATSAPP.e164}`,
    address: {
      "@type": "PostalAddress",
      streetAddress: ORG_CONTACT.street,
      addressLocality: ORG_CONTACT.city,
      addressRegion: ORG_CONTACT.region,
      postalCode: ORG_CONTACT.postalCode,
      addressCountry: ORG_CONTACT.country,
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "sales",
        telephone: `+${SALES_WHATSAPP.e164}`,
        email: ORG_CONTACT.email,
        areaServed: ["ID", "MY", "TH", "PH", "VN", "SG"],
        availableLanguage: ["Indonesian", "English"],
      },
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        telephone: `+${SALES_WHATSAPP.e164}`,
        availableLanguage: ["Indonesian", "English"],
      },
    ],
    areaServed: ["Indonesia", "Southeast Asia"],
    sameAs: organizationSameAs(opts),
    // NEXBILL adalah produk Digitrajasa — dihubungkan di structured data juga, bukan hanya link footer.
    parentOrganization: {
      "@type": "Organization",
      name: "Digitrajasa",
      url: "https://www.digitrajasa.web.id",
    },
  };
}
