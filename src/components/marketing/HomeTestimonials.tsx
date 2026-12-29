"use client";
import { useEffect, useState } from "react";
import type { PublicTestimonial } from "@/lib/testimonials/rules";
import { TestimonialCards } from "./TestimonialCards";

/** Beranda adalah Client Component, jadi testimoninya diambil dari endpoint statis setelah halaman tampil. */
export function HomeTestimonials({ lang }: { lang: string }) {
  const [items, setItems] = useState<PublicTestimonial[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/public/testimonials", { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => Array.isArray(d?.testimonials) && setItems(d.testimonials))
      .catch(() => {});
    return () => ctl.abort();
  }, []);
  if (!items.length) return null;
  return (
    <div className="wrap">
      <TestimonialCards items={items} lang={lang === "id" || lang === "ms" ? "id" : "en"} />
    </div>
  );
}
