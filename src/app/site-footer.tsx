"use client";

// Shared footer for the marketing site — see site-navbar.tsx for why this is a standalone
// component (keeps the link set/order in sync across the homepage and standalone pages like
// /about without duplicating markup). Now a client component (was a plain server component
// before the language switcher) since it needs useLanguage() to translate its labels.
import Link from "next/link";
import { useLanguage } from "./landing-i18n";
import { NexbillLogo } from "@/components/brand/NexbillLogo";
import { FooterWhatsapp } from "./whatsapp-contact";
import { SocialLinks } from "@/components/brand/SocialLinks";

export function SiteFooter() {
  const { t, lang } = useLanguage();

  return (
    <footer style={{ backgroundColor: "transparent", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
      <div className="wrap">
        <div>
          <div className="logo" style={{ marginBottom: "16px" }}>
            <NexbillLogo height={30} />
          </div>
          <div style={{ color: "var(--text-dim)", fontSize: "13.5px", maxWidth: "350px", lineHeight: "1.6" }}>
            <p style={{ marginBottom: "8px" }}><strong>{t.footer.alamatLabel}</strong><br /> Komp. Bumi Adipura Jl. Tulip V No. 40 RT.02/RW 04 Kel. Rancabolang Kec. Gedebage Kota Bandung, Jawa Barat, Indonesia 40295</p>
            {/* WhatsApp admin untuk berlangganan (nomor di lib/site-config.ts SALES_WHATSAPP). */}
            <FooterWhatsapp />
            <p><strong>{t.footer.emailLabel}</strong> sales@nexbill.id</p>
          </div>
          {/* Akun media sosial resmi (lib/site-config.ts SOCIAL_LINKS) — juga sameAs di JSON-LD. */}
          <div style={{ marginTop: "20px" }}>
            <SocialLinks heading={t.footer.followUs} />
          </div>
        </div>
        {/* Peta situs mini berkolom (Tahap 1, cetak biru) — 3 pilar + Perusahaan, lalu baris legal.
            Menghubungkan semua halaman pilar agar tidak yatim & membantu Google memetakan situs. */}
        <div className="foot-cols">
          <div className="foot-col">
            <div className="foot-col-head">{t.footer.colProduk}</div>
            <Link href="/fitur">{t.nav.mFitur}</Link>
            <Link href="/kontrol-tv-otomatis">{t.nav.mTv}</Link>
            <Link href="/billing-rental-ps">{t.nav.mBilling}</Link>
            <Link href="/demo">{t.nav.demo}</Link>
          </div>
          <div className="foot-col">
            <div className="foot-col-head">{t.footer.colSolusi}</div>
            <Link href="/solusi">{t.nav.mSolusi}</Link>
            <Link href="/aplikasi-rental-ps">{t.nav.mAplikasi}</Link>
            <Link href="/software-rental-ps">{t.nav.mSoftware}</Link>
            <Link href="/sistem-rental-ps">{t.nav.mSistem}</Link>
          </div>
          <div className="foot-col">
            <div className="foot-col-head">{t.footer.colSumber}</div>
            <Link href="/artikel">{t.nav.artikel}</Link>
            <Link href="/blog">{t.nav.mBlog}</Link>
            <Link href={`/kalkulator-kebocoran?lang=${lang}`}>{t.leak.footerLabel}</Link>
          </div>
          <div className="foot-col">
            <div className="foot-col-head">{t.footer.colPerusahaan}</div>
            <Link href="/harga">{t.nav.harga}</Link>
            <Link href="/cara-mulai">{t.nav.mCaraMulai}</Link>
            <Link href="/about">{t.nav.about}</Link>
            <Link href="/mitra">{t.nav.mMitra}</Link>
            <Link href={`/daftar?lang=${lang}`}>{t.nav.daftar}</Link>
          </div>
        </div>
        <div className="foot-legal">
          <Link href="/syarat-ketentuan">{t.footer.termsLabel}</Link>
          <Link href="/kebijakan-privasi">{t.footer.privacyLabel}</Link>
          <Link href="/kebijakan-cookie">{t.cookieBanner.policyLinkLabel}</Link>
          <Link href="/kebijakan-refund">{t.footer.refundLabel}</Link>
          <Link href="/hapus-akun">{t.footer.deleteAccountLabel}</Link>
        </div>
        <div className="copyright" style={{ width: "100%", textAlign: "center", marginTop: "32px" }}>
          {t.footer.copyright}
        </div>
        {/* This anchor previously had no styling of its own, so it inherited the surrounding
            div's dim gray color via the site-wide ".nb-landing a { color: inherit; text-decoration:
            none; }" reset (see landing.css) — meaning it rendered pixel-identical to the plain
            "Dikembangkan oleh" text next to it, with zero visual affordance that it was even a
            link. Explicit color + underline here overrides that reset so it actually reads as a
            clickable backlink, matching the cyan accent used for links elsewhere on the site
            (e.g. the cookie-consent banner's policy link). */}
        <div style={{ width: "100%", textAlign: "center", marginTop: "8px", fontSize: "12px", color: "var(--text-dim, #888)" }}>
          Dikembangkan oleh{" "}
          <a
            href="https://www.digitrajasa.web.id"
            target="_blank"
            rel="noopener"
            style={{ color: "#22d3ee", textDecoration: "underline", textUnderlineOffset: "2px" }}
          >
            Digitrajasa
          </a>
        </div>
      </div>
    </footer>
  );
}
