"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicLogo } from "@/lib/customer-logos/rules";
import { CustomerLogos } from "./CustomerLogos";

/** Beranda adalah Client Component → diambil dari endpoint statis. onShown: tinggi halaman berubah (animasi gulir dihitung ulang). */
export function HomeCustomerLogos({ lang, onShown }: { lang: string; onShown?: () => void }) {
  const [logos, setLogos] = useState<PublicLogo[]>([]);
  const shown = useRef(onShown);
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/public/customer-logos", { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => Array.isArray(d?.logos) && setLogos(d.logos))
      .catch(() => {});
    return () => ctl.abort();
  }, []);
  useEffect(() => {
    if (logos.length) shown.current?.();
  }, [logos]);
  if (!logos.length) return null;
  return (
    <div className="wrap">
      <CustomerLogos logos={logos} lang={lang} />
    </div>
  );
}
