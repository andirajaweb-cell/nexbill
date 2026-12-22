import Link from "next/link";
import type { ReactNode } from "react";
import { parseMarkdown, type ArticleMedia, type Inline } from "@/lib/seo/rules";

/**
 * Render artikel AI SEO (markdown terbatas) TANPA dangerouslySetInnerHTML: setiap blok & inline
 * dibangun sebagai elemen React, tautan hanya internal atau https (lib/seo/rules.ts safeHref).
 */
function inline(items: Inline[], keyBase: string): ReactNode[] {
  return items.map((it, i) => {
    const k = `${keyBase}-${i}`;
    if (it.t === "b") return <strong key={k} className="font-semibold text-white">{it.v}</strong>;
    if (it.t === "i") return <em key={k}>{it.v}</em>;
    if (it.t === "a") {
      return it.href.startsWith("/") ? (
        <Link key={k} href={it.href} className="text-cyan-300 underline-offset-2 hover:underline">{it.v}</Link>
      ) : (
        <a key={k} href={it.href} rel="noopener nofollow" target="_blank" className="text-cyan-300 underline-offset-2 hover:underline">{it.v}</a>
      );
    }
    return <span key={k}>{it.v}</span>;
  });
}

/** Gambar / video unggahan / YouTube — sumbernya sudah disaring parseMediaLine (lib/seo/rules.ts). */
function MediaBlock({ media }: { media: ArticleMedia }) {
  const caption = media.caption ?? null;
  let el: ReactNode;
  if (media.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element -- sumber dari Supabase Storage/berkas situs; ukuran asli tak diketahui
    el = <img src={media.src} alt={media.alt} loading="lazy" decoding="async" className="mx-auto h-auto max-w-full rounded-xl border border-white/10" />;
  } else if (media.kind === "video") {
    el = (
      <video src={media.src} controls preload="metadata" playsInline aria-label={media.alt || undefined} className="w-full rounded-xl border border-white/10 bg-black">
        {media.alt}
      </video>
    );
  } else {
    el = (
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${media.id}`}
          title={media.alt || "Video YouTube"}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      </div>
    );
  }
  return (
    <figure className="space-y-2">
      {el}
      {caption && <figcaption className="text-center text-sm text-neutral-500">{caption}</figcaption>}
    </figure>
  );
}

/** Teks polos dari inline (untuk daftar isi & id anchor). */
export function inlineText(items: Inline[]): string {
  return items.map((it) => it.v).join("");
}

/** id anchor h2 — sama dengan yang dipakai daftar isi halaman artikel. */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

/** Judul h2 dalam urutan tampil — untuk daftar isi. */
export function markdownHeadings(md: string): { id: string; text: string }[] {
  return parseMarkdown(md)
    .flatMap((b) => {
      if (b.type !== "h2") return [];
      const text = inlineText(b.inline);
      return [{ id: headingId(text), text }];
    });
}

export function MarkdownArticle({ md, anchors = false }: { md: string; anchors?: boolean }) {
  const blocks = parseMarkdown(md);
  return (
    <div className="space-y-5 text-[16px] leading-relaxed text-neutral-300">
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.type) {
          case "h2":
            return <h2 key={k} id={anchors ? headingId(inlineText(b.inline)) : undefined} className="scroll-mt-20 pt-4 text-2xl font-bold leading-tight text-white">{inline(b.inline, k)}</h2>;
          case "h3":
            return <h3 key={k} className="pt-2 text-xl font-semibold text-white">{inline(b.inline, k)}</h3>;
          case "ul":
            return (
              <ul key={k} className="list-disc space-y-2 pl-6">
                {b.items.map((it, j) => <li key={`${k}-${j}`}>{inline(it, `${k}-${j}`)}</li>)}
              </ul>
            );
          case "ol":
            return (
              <ol key={k} className="list-decimal space-y-2 pl-6">
                {b.items.map((it, j) => <li key={`${k}-${j}`}>{inline(it, `${k}-${j}`)}</li>)}
              </ol>
            );
          case "table":
            return (
              <div key={k} className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full min-w-[480px] border-collapse text-left text-[15px]">
                  <thead className="bg-white/[0.05] text-white">
                    <tr>{b.head.map((c, j) => <th key={`${k}-h${j}`} scope="col" className="border-b border-white/10 px-3 py-2 font-semibold">{inline(c, `${k}-h${j}`)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, ri) => (
                      <tr key={`${k}-r${ri}`} className="border-b border-white/5 last:border-0">
                        {r.map((c, j) => <td key={`${k}-r${ri}-${j}`} className="px-3 py-2 align-top">{inline(c, `${k}-r${ri}-${j}`)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "media":
            return <MediaBlock key={k} media={b.media} />;
          default:
            return <p key={k}>{inline(b.inline, k)}</p>;
        }
      })}
    </div>
  );
}
