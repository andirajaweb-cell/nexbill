import Link from "next/link";
import { formatArticleDate, topicByKey, topicPath, type ArticleCard } from "@/lib/articles";

/** Kartu artikel: label keyword, judul, ringkasan, tanggal, "Baca →". */
export function ArticleCardItem({ card, showTopic = false }: { card: ArticleCard; showTopic?: boolean }) {
  const topic = card.topic ? topicByKey(card.topic) : null;
  return (
    <li className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition-colors hover:border-cyan-400/40">
      {card.image && (
        <Link href={card.href} className="block aspect-[16/9] overflow-hidden bg-white/5" aria-label={card.title}>
          {/* eslint-disable-next-line @next/next/no-img-element -- sampul dari berkas situs / pustaka media */}
          <img src={card.image} alt={card.imageAlt || ""} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        </Link>
      )}
      <div className="p-5">
      {(card.keywords.length > 0 || (showTopic && topic)) && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {showTopic && topic && (
            <Link href={topicPath(topic.slug)} className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-200 hover:bg-blue-500/25">
              {topic.label}
            </Link>
          )}
          {card.keywords.map((k) => (
            <span key={k} className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] text-neutral-400">{k}</span>
          ))}
        </div>
      )}
      <h3 className="text-lg font-semibold leading-snug text-white">
        <Link href={card.href} className="hover:text-cyan-300">{card.title}</Link>
      </h3>
      {card.description && <p className="mt-1.5 text-[15px] leading-relaxed text-neutral-400">{card.description}</p>}
      <div className="mt-3 flex items-center justify-between text-xs text-neutral-500">
        <time dateTime={card.date}>{formatArticleDate(card.date)}</time>
        <Link href={card.href} className="font-semibold text-cyan-300 group-hover:underline" aria-label={`Baca ${card.title}`}>Baca →</Link>
      </div>
      </div>
    </li>
  );
}

export function ArticleCardList({ cards, showTopic = false }: { cards: ArticleCard[]; showTopic?: boolean }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {cards.map((c) => <ArticleCardItem key={c.href} card={c} showTopic={showTopic} />)}
    </ul>
  );
}

/** CTA penutup — klaim hanya dari lembar fakta (lib/seo/facts.ts). */
export function ArticleCta() {
  return (
    <section className="mt-14 rounded-3xl border border-blue-400/25 bg-gradient-to-br from-blue-500/15 to-cyan-400/5 p-6 sm:p-8">
      <h2 className="text-xl font-bold sm:text-2xl">Siap kelola rental PS lebih rapi?</h2>
      <p className="mt-2 text-neutral-300">Billing sampai detik, TV mati-nyala otomatis, kasir dari HP, laporan real-time. Coba gratis 30 hari semua fitur, tanpa kartu kredit.</p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <Link href="/daftar" className="inline-flex min-h-12 items-center justify-center rounded-full bg-blue-500 px-6 font-semibold text-white hover:bg-blue-400">Coba Gratis 30 Hari</Link>
        <Link href="/demo" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/15 px-6 font-semibold text-neutral-100 hover:border-white/35">Lihat Demo</Link>
      </div>
    </section>
  );
}
