import type { Metadata, Viewport } from "next";
import { Orbitron, Rajdhani, Inter, Geist } from "next/font/google";
import { DialogHost } from "@/components/DialogHost";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { AppModeDetector } from "@/components/pwa/AppModeDetector";
import { PsCursorSystem } from "@/components/PsCursorSystem";
import "./globals.css";
import { cn } from "@/lib/utils";
import { GOOGLE_TAG_ENABLED, GTM_ID, googleTagBootstrapScript } from "@/lib/analytics/google-tag";
import { GoogleAdsTag } from "@/components/analytics/GoogleAdsTag";
import { AttributionCapture } from "@/components/analytics/AttributionCapture";
import { ChatGptAdsPixel } from "@/components/analytics/ChatGptAdsPixel";
import { ClarityTag } from "@/components/analytics/ClarityTag";

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });
const orbitron = Orbitron({ subsets: ["latin"], weight: ["500", "600", "700", "800", "900"], variable: "--font-display" });
const rajdhani = Rajdhani({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-heading" });
const inter = Inter({ subsets: ["latin"], variable: "--font-body" });

// The marketing/landing site's own domain (see src/middleware.ts for the full domain split) —
// /dashboard and /platform-admin live on dashboard.nexbill.id instead, which is deliberately not
// what search engines/social previews should treat as canonical for this metadata.
// Moved to src/lib/site-config.ts after a build error: Breadcrumb.tsx, which is reachable from a
// "use client" page, was importing SITE_URL from this file directly, which dragged this whole
// module — including the `metadata` export below, which Next.js requires to stay server-only —
// into a client bundle. Imported (for this file's own use below) AND re-exported (so every other
// existing `from "@/app/layout"` importer — sitemap.ts, robots.ts, ~20 metadata-exporting pages —
// keeps working unchanged) here.
import { SITE_URL } from "@/lib/site-config";
import { buildOrganizationJsonLd } from "@/lib/seo/organization-jsonld";
export { SITE_URL };

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "NEXBILL — Aplikasi Billing Rental PS & Kasir PlayStation",
    template: "%s | NEXBILL"
  },
  // ≤ 160 karakter (Bing: "Meta Description too long", Google memotong ±160). Dijaga test seo/meta-description.test.ts.
  description: "Aplikasi billing rental PS: timer & tagihan otomatis, TV mati-nyala sendiri, kasir dari HP, booking online & laporan. Mulai Rp6.000/unit. Gratis 30 hari.",
  keywords: [
    // 🇮🇩 Indonesia
    "billing PS", "billing rental PS", "aplikasi billing rental PS", "aplikasi rental PS", "software billing rental PS", "timer rental PS", "software rental PlayStation", "aplikasi kasir rental PS", 
    // 🇬🇧 English (Global)
    "PlayStation rental billing software", "game center management system", "PS5 TV automation control", "console rental POS",
    // 🇲🇾 Malaysia
    "sistem bil sewa PlayStation", "perisian pusat permainan", "sistem pengurusan PS5",
    // 🇹🇭 Thailand
    "ระบบคิดเงิน PlayStation", "โปรแกรมร้านเกม", "ระบบควบคุมทีวีร้านเกมอัตโนมัติ",
    // 🇵🇭 Philippines (Tagalog/English)
    "PlayStation rental software", "sistema ng pag-billing sa PS5", "game center POS Philippines",
    // 🇻🇳 Vietnam
    "phần mềm quản lý quán PS5", "phần mềm tính tiền PlayStation", "hệ thống quản lý phòng game"
  ],
  // Ikon aplikasi (PWA & aplikasi Android/TWA, lihat src/app/manifest.ts).
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "NEXBILL", statusBarStyle: "black-translucent" },
  // Verifikasi Bing Webmaster Tools (meta msvalidate.01) — cadangan dari public/BingSiteAuth.xml.
  verification: { other: { "msvalidate.01": "14ED04CFDD577DFEBDC0595CF5D18A26" } },
  authors: [{ name: "NEXBILL Team" }],
  creator: "NEXBILL",
  publisher: "NEXBILL",
  alternates: {
    canonical: SITE_URL,
    // Hreflang — SEO Architecture Phase 0 (docs/SEO-ARCHITECTURE.md §7): this previously listed
    // /en, /ms, /th, /fil, /vi as if they existed. They don't yet — the UI has a client-side
    // language *switcher* (see landing-i18n.tsx), not separate URLs per locale, so those hreflang
    // entries pointed Google at 404s. A broken hreflang tag is worse than none (GSC reports it as
    // an error and it can suppress the pages we DO have), so this is trimmed to only what's real
    // until each locale gets its own actual URL (roadmap Phase 5+ — country landing pages), at
    // which point that locale's entry gets added back the same day the URL ships.
    languages: {
      'id-ID': SITE_URL,
      'x-default': SITE_URL,
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    alternateLocale: ["en_US", "ms_MY", "th_TH", "fil_PH", "vi_VN"], // Support Sosmed Multibahasa
    url: SITE_URL,
    title: "NEXBILL — The Ultimate PlayStation Rental Billing System",
    description: "Tingkatkan profit rental PS Anda dengan otomatisasi TV, kasir cerdas, dan laporan keuangan realtime.",
    siteName: "NEXBILL",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: "NEXBILL Dashboard Preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEXBILL — PlayStation Rental Billing",
    description: "Automate your PlayStation rental business today.",
    images: ["/og-image.jpg"],
    creator: "@nexbill_id",
  },
};

// Explicit viewport export (Next.js splits this out of `metadata` since v14) — mobile-responsive
// technical-SEO signal: width=device-width + initial-scale=1 is what stops browsers from
// desktop-rendering-then-shrinking the page, which is what "mobile-friendly" test tools check
// for. themeColor also tints the mobile browser chrome/status bar to match the brand.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#050810",
  // Supaya env(safe-area-inset-*) terisi di ponsel berponi/gesture bar (dipakai top bar, drawer
  // menu, dan bilah keranjang Kasir di dashboard) — penting juga untuk versi aplikasi Android (TWA).
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  
  // Structured Data (JSON-LD) yang memberitahu bot bahwa aplikasi ini tersedia dalam banyak bahasa
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "NEXBILL",
    "applicationCategory": "BusinessApplication",
    "operatingSystem": "Web, Windows, macOS",
    "description": "All-in-One Billing System for PlayStation rentals featuring POS, automatic TV control, and online booking.",
    "url": SITE_URL,
    // Dihubungkan ke node Organization di bawah lewat @id (penerbit/pengembang aplikasi).
    "publisher": { "@id": `${SITE_URL}/#organization` },
    "availableLanguage": ["Indonesian", "English", "Malay", "Thai", "Tagalog", "Vietnamese"], // SEO Power untuk AI Scraping
    // Geo-targeting eksplisit: Indonesia + negara Asia Tenggara utama yang sudah punya
    // terjemahan (lihat alternates.languages di atas) — membantu Google memahami cakupan
    // layanan untuk hasil pencarian lokal ("near me" / regional).
    "areaServed": [
      { "@type": "Country", "name": "Indonesia" },
      { "@type": "Country", "name": "Malaysia" },
      { "@type": "Country", "name": "Thailand" },
      { "@type": "Country", "name": "Philippines" },
      { "@type": "Country", "name": "Vietnam" },
      { "@type": "Country", "name": "Singapore" },
    ],
    // Struktur harga 2026-10 (lib/subscription/pricing.ts): Starter per unit PS/bulan, Pro flat per outlet/bulan.
    "offers": {
      "@type": "AggregateOffer",
      "lowPrice": "6000",
      "highPrice": "199000",
      "priceCurrency": "IDR",
      "offerCount": 2,
      "offers": [
        { "@type": "Offer", "name": "NEXBILL Starter (per unit PS / bulan, minimal 5 unit)", "price": "6000", "priceCurrency": "IDR", "billingIncrement": "P1M" },
        { "@type": "Offer", "name": "NEXBILL Pro (per outlet / bulan)", "price": "199000", "priceCurrency": "IDR", "billingIncrement": "P1M" }
      ]
    }
  };

  // Organization node — separate from the SoftwareApplication above so Google can attribute the
  // product to a real publisher/developer entity (Knowledge Graph eligibility) rather than just an
  // app listing. "sameAs" is the standard schema.org way to link out to associated properties.
  const orgJsonLd = buildOrganizationJsonLd();

  return (
    <html
      lang="id"
      data-scroll-behavior="smooth"
      className={cn(orbitron.variable, rajdhani.variable, inter.variable, "font-sans", geist.variable)}
    >
      <head>
        {/* Google tag (GTM) — tepat setelah <head>, sesuai petunjuk instalasi. Consent Mode v2:
            cookie ditolak sampai pengunjung menekan Terima (lib/analytics/google-tag.ts). */}
        {GOOGLE_TAG_ENABLED && (
          <>
            <script dangerouslySetInnerHTML={{ __html: googleTagBootstrapScript() }} />
            <script async src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`} />
          </>
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
      </head>
      <body className="gm-body antialiased">
        {children}
        <DialogHost />
        <ServiceWorkerRegister />
        <AppModeDetector />
        <PsCursorSystem />
        {/* Google Ads: konversi kunjungan — hanya halaman pemasaran nexbill.id (lib/analytics/google-ads.ts). */}
        <GoogleAdsTag />
        <AttributionCapture />
        {/* ChatGPT Ads: pixel oaiq — diatur di Platform Admin › ChatGPT Ads (lib/analytics/chatgpt-ads.ts). */}
        <ChatGptAdsPixel />
        <ClarityTag />
      </body>
    </html>
  );
}