"use client";

// Shared navbar for the marketing site — used on both the homepage (src/app/page.tsx) and any
// standalone marketing page (e.g. /about) so the menu structure only has to be maintained in one
// place.
//
// Struktur menu (Tahap 1 penataan situs, 2026-12-23): menu utama memakai 3 pilar dari cetak biru —
// "Produk" (dropdown ke halaman pilar /fitur, /kontrol-tv-otomatis, /billing-rental-ps,
// /aplikasi-rental-ps), lalu Harga (halaman /harga), Demo (/demo), Artikel (/artikel). Dulu menu
// hanya menunjuk ke anchor beranda (#solusi/#fitur/#harga/#faq) sehingga halaman pilar jadi yatim
// (hanya ditemukan lewat iklan/pencarian). Anchor beranda tetap ada untuk scroll di beranda, tapi
// menu kini menunjuk ke HALAMAN penuh supaya kuat untuk SEO & sitelink Google Ads.
//
// Language switcher: must be rendered inside a <LanguageProvider> (see landing-i18n.tsx) — both
// page.tsx and about/page.tsx wrap their whole tree in one, so this component just consumes
// useLanguage() rather than managing its own copy of the language state.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LANGUAGES, useLanguage } from "./landing-i18n";
import { NexbillLogo } from "@/components/brand/NexbillLogo";

/** Halaman pilar "Produk" — dipakai dropdown desktop & daftar bertingkat di menu mobile. */
function productLinks(t: ReturnType<typeof useLanguage>["t"]) {
  return [
    { href: "/fitur", label: t.nav.mFitur },
    { href: "/kontrol-tv-otomatis", label: t.nav.mTv },
    { href: "/billing-rental-ps", label: t.nav.mBilling },
    { href: "/aplikasi-rental-ps", label: t.nav.mAplikasi },
  ];
}

// Pulled out to a real top-level component (was previously defined INSIDE SiteNavbar's own render
// body) — a function declared inside another component's render gets a brand-new identity every
// render, so React unmounts + remounts it instead of updating it (the "button doesn't do anything"
// footgun). A stable top-level component only re-renders when its own state changes.
function LangDropdown({ align }: { align: "left" | "right" }) {
  const { lang, setLang } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const currentLang = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];

  return (
    <div className="nav-lang" style={{ position: "relative" }} ref={rootRef}>
      <button
        type="button"
        className="nav-lang-btn"
        onClick={() => setOpen((v) => !v)}
        aria-label="Pilih bahasa"
        aria-expanded={open}
      >
        🌐 {currentLang.short}
      </button>
      {open && (
        <div className={`nav-lang-menu nav-lang-menu-${align}`}>
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              className={`nav-lang-item${l.code === lang ? " is-active" : ""}`}
              onClick={() => { setLang(l.code); setOpen(false); }}
            >
              <span className="nav-lang-short">{l.short}</span>
              <span>{l.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Dropdown "Produk" (desktop) — klik untuk buka, klik di luar untuk tutup; isinya tautan halaman pilar. */
function ProdukDropdown() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  return (
    <div className="nav-prod" style={{ position: "relative" }} ref={rootRef}>
      <button type="button" className="nav-prod-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {t.nav.produk} <span aria-hidden="true" className="nav-prod-caret">▾</span>
      </button>
      {open && (
        <div className="nav-prod-menu">
          {productLinks(t).map((l) => (
            <Link key={l.href} href={l.href} className="nav-prod-item" onClick={() => setOpen(false)}>{l.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function SiteNavbar() {
  const [navOpen, setNavOpen] = useState(false);
  const { t, lang } = useLanguage();

  return (
    <nav>
      <div className="wrap">
        {/* Desktop: floating pill — Produk ▾ / Harga / Demo on the left of the logo, Artikel +
            language switcher + the Daftar/Login capsule on the right. */}
        <div className="nav-pill">
          <div className="nav-pill-links">
            <ProdukDropdown />
            <Link href="/harga">{t.nav.harga}</Link>
            <Link href="/demo">{t.nav.demo}</Link>
          </div>
          <Link href="/" className="logo" aria-label="NEXBILL"><NexbillLogo height={24} alt="NEXBILL" /></Link>
          <div className="nav-pill-links right">
            <Link href="/artikel">{t.nav.artikel}</Link>
            <LangDropdown align="right" />
            <div className="nav-cta">
              <Link href={`/daftar?lang=${lang}`} className="nav-cta-primary">{t.nav.daftar}</Link>
              <span className="nav-cta-divider" aria-hidden="true">/</span>
              <Link href={`/login?lang=${lang}`} className="nav-cta-secondary">{t.nav.login}</Link>
            </div>
          </div>
        </div>

        {/* Mobile/tablet: hamburger bar — language switcher sits to the right of the hamburger so
            the logo stays centered against the same 1fr/auto/1fr grid as before. */}
        <div className="nav-bar">
          <button className="nav-toggle" onClick={() => setNavOpen((v) => !v)} aria-label="Menu">
            {navOpen ? "✕" : "☰"}
          </button>
          <Link href="/" className="logo" aria-label="NEXBILL"><NexbillLogo height={24} alt="NEXBILL" /></Link>
          <div style={{ justifySelf: "end" }}>
            <LangDropdown align="right" />
          </div>
        </div>
      </div>
      {navOpen && (
        <div className="nav-dropdown">
          {/* Produk sebagai sub-daftar bertingkat */}
          <span className="nav-dropdown-label">{t.nav.produk}</span>
          {productLinks(t).map((l) => (
            <Link key={l.href} href={l.href} className="nav-dropdown-sub" onClick={() => setNavOpen(false)}>{l.label}</Link>
          ))}
          <Link href="/harga" onClick={() => setNavOpen(false)}>{t.nav.harga}</Link>
          <Link href="/demo" onClick={() => setNavOpen(false)}>{t.nav.demo}</Link>
          <Link href="/artikel" onClick={() => setNavOpen(false)}>{t.nav.artikel}</Link>
          <Link href="/about" onClick={() => setNavOpen(false)}>{t.nav.about}</Link>
          <Link href={`/login?lang=${lang}`} onClick={() => setNavOpen(false)}>{t.nav.masuk}</Link>
          <Link href={`/daftar?lang=${lang}`} onClick={() => setNavOpen(false)}>{t.nav.daftarAkun}</Link>
        </div>
      )}
    </nav>
  );
}
