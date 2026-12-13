"use client";
import { useState } from "react";
import { SOCIAL_LINKS } from "@/lib/site-config";

/**
 * Tautan akun media sosial resmi NEXBILL (lib/site-config.ts SOCIAL_LINKS) untuk footer landing &
 * halaman pemasaran. Logo pihak ketiga TIDAK digambar ulang: dipakai berkas resmi di public/brands/
 * (README di sana). Bila berkas logo belum ada / gagal dimuat, tombol tetap tampil dengan nama
 * platformnya — tautan tidak pernah hilang.
 */
function SocialItem({ label, url, logo }: { label: string; url: string; logo: string }) {
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer me"
      aria-label={`NEXBILL · ${label}`}
      title={`NEXBILL · ${label}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        height: 40,
        padding: logoFailed ? "0 14px" : "0 12px",
        borderRadius: 999,
        border: "1px solid rgba(255,255,255,0.14)",
        background: "rgba(255,255,255,0.04)",
        color: "#e5e7eb",
        fontSize: 13,
        fontWeight: 600,
        textDecoration: "none",
      }}
    >
      {!logoFailed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt={label} width={22} height={22} loading="lazy" decoding="async" onError={() => setLogoFailed(true)} style={{ height: 22, width: "auto", display: "block" }} />
      )}
      <span>{label}</span>
    </a>
  );
}

export function SocialLinks({ heading }: { heading?: string }) {
  return (
    <div>
      {heading && <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--text-dim, #9ca3af)", marginBottom: 10 }}>{heading}</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {SOCIAL_LINKS.map((s) => (
          <SocialItem key={s.key} label={s.label} url={s.url} logo={s.logo} />
        ))}
      </div>
    </div>
  );
}
