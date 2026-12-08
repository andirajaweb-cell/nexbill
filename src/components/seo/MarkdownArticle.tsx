import Link from "next/link";
import type { ReactNode } from "react";
import { parseMarkdown, type Inline } from "@/lib/seo/rules";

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

export function MarkdownArticle({ md }: { md: string }) {
  const blocks = parseMarkdown(md);
  return (
    <div className="space-y-5 text-[16px] leading-relaxed text-neutral-300">
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.type) {
          case "h2":
            return <h2 key={k} className="pt-4 text-2xl font-bold leading-tight text-white">{inline(b.inline, k)}</h2>;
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
          default:
            return <p key={k}>{inline(b.inline, k)}</p>;
        }
      })}
    </div>
  );
}
