import type { PublicTestimonial } from "@/lib/testimonials/rules";

const COPY = {
  id: { title: "Cerita dari outlet yang memakai NEXBILL", note: "Ditulis sendiri oleh pemilik outlet dan ditampilkan atas izin mereka.", since: "Memakai NEXBILL sejak", locale: "id-ID" },
  en: { title: "From outlets using NEXBILL", note: "Written by the outlet owners themselves and shown with their permission.", since: "Using NEXBILL since", locale: "en-US" },
} as const;

/** Kartu testimoni. Kosong → tidak menampilkan apa pun (tidak pernah ada contoh/pengganti). */
export function TestimonialCards({ items, lang = "id" }: { items: PublicTestimonial[]; lang?: "id" | "en" }) {
  if (!items.length) return null;
  const c = COPY[lang];
  const month = (ym: string) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString(c.locale, { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <section className="border-t border-white/5 py-14">
      <h2 className="max-w-2xl text-2xl font-bold sm:text-3xl">{c.title}</h2>
      <p className="mt-3 text-sm text-neutral-400">{c.note}</p>
      <div className={`mt-8 grid gap-4 ${items.length > 1 ? "sm:grid-cols-2" : "max-w-2xl"} ${items.length > 2 ? "lg:grid-cols-3" : ""}`}>
        {items.map((t) => (
          <figure key={`${t.author}-${t.text.slice(0, 24)}`} className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <blockquote className="flex-1 text-base leading-relaxed text-neutral-200">&ldquo;{t.text}&rdquo;</blockquote>
            <figcaption className="mt-4 text-sm">
              <span className="font-semibold text-white">{t.author}</span>
              {t.place && <span className="block text-neutral-400">{t.place}</span>}
              {t.since && <span className="mt-1 block text-xs text-neutral-500">{c.since} {month(t.since)}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
