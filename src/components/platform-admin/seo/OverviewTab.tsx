"use client";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { seoPost, fmtDate, useSeoView } from "./api";

interface Overview {
  stats: {
    keywords: { n: number; planned: number; content: number };
    contents: { drafts: number; published: number; avgScore: number };
    distribution: { queued: number; posted: number; failed: number };
    outreach: { active: number; won: number };
  };
  config: { aiConfigured: boolean; n8nTokenSet: boolean; siteUrl: string };
}

interface Audit {
  checkedAt: string;
  sitemap: { status: number; urlCount: number };
  robots: { status: number; hasSitemap: boolean };
  llms: { status: number };
  pages: { url: string; status: number; title: string | null; words: number; issues: { level: string; message: string }[] }[];
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-neutral-100">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-neutral-500">{sub}</div>}
    </Card>
  );
}

export function OverviewTab({ onGo }: { onGo: (tab: string) => void }) {
  const [data] = useSeoView<Overview>("overview");
  const [audit, setAudit] = useState<Audit | null>(null);
  const [busy, setBusy] = useState(false);

  const runAudit = async () => {
    setBusy(true);
    const r = await seoPost<{ audit: Audit }>("audit");
    if (r) setAudit(r.audit);
    setBusy(false);
  };

  const s = data?.stats;
  return (
    <div className="space-y-5">
      {data && (!data.config.aiConfigured || !data.config.n8nTokenSet) && (
        <Card className="border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200 space-y-1">
          {!data.config.aiConfigured && <p>• ANTHROPIC_API_KEY belum diisi di Vercel — riset keyword, penulisan konten, dan ide outreach AI tidak bisa jalan.</p>}
          {!data.config.n8nTokenSet && <p>• SEO_N8N_TOKEN belum diisi (min. 16 karakter) — n8n belum bisa mengambil antrean posting sosial/YouTube. Lihat tab Pengaturan.</p>}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Keyword" value={s?.keywords.n ?? "—"} sub={s ? `${s.keywords.planned} direncanakan · ${s.keywords.content} sudah ada konten` : undefined} />
        <Stat label="Konten terbit" value={s?.contents.published ?? "—"} sub={s ? `${s.contents.drafts} draf menunggu review · skor rata-rata ${s.contents.avgScore}` : undefined} />
        <Stat label="Posting sosial & YouTube" value={s?.distribution.posted ?? "—"} sub={s ? `${s.distribution.queued} antre · ${s.distribution.failed} gagal` : undefined} />
        <Stat label="Backlink" value={s?.outreach.won ?? "—"} sub={s ? `${s.outreach.active} outreach berjalan` : undefined} />
      </div>

      <Card className="p-4">
        <h2 className="gm-heading font-semibold">Alur kerja</h2>
        <ol className="mt-3 grid gap-2 text-sm text-neutral-300 md:grid-cols-5">
          {[
            ["keywords", "1. Riset keyword", "Impor Search terms Ads / Search Console, lalu AI mengelompokkan & menambah long-tail."],
            ["contents", "2. Buat konten", "AI menulis artikel + paket Instagram/FB/TikTok/X + naskah YouTube sebagai DRAF."],
            ["contents", "3. Review & optimasi", "Cek skor SEO, perbaiki (manual atau AI), lalu Terbitkan."],
            ["distribution", "4. Distribusi", "Artikel tayang di /artikel; posting sosial & YouTube diambil n8n di VPS."],
            ["monitoring", "5. Monitoring", "Impor posisi Search Console, audit situs, dan pantau backlink."],
          ].map(([tab, title, desc]) => (
            <li key={title}>
              <button type="button" onClick={() => onGo(tab)} className="h-full w-full rounded-lg border border-white/10 bg-white/[0.02] p-3 text-left hover:border-cyan-400/40">
                <div className="font-medium text-neutral-100">{title}</div>
                <div className="mt-1 text-xs leading-relaxed text-neutral-500">{desc}</div>
              </button>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="gm-heading font-semibold">Audit teknis situs</h2>
            <p className="text-xs text-neutral-500">Cek sitemap, robots.txt, llms.txt, dan title/description/H1/canonical/noindex hingga 25 halaman {data?.config.siteUrl}.</p>
          </div>
          <Button onClick={runAudit} disabled={busy}>{busy ? "Mengaudit…" : "Audit situs sekarang"}</Button>
        </div>
        {audit && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-3 text-xs text-neutral-400">
              <span>Dicek {fmtDate(audit.checkedAt)}</span>
              <span>Sitemap: {audit.sitemap.status === 200 ? `${audit.sitemap.urlCount} URL` : `HTTP ${audit.sitemap.status}`}</span>
              <span>robots.txt: {audit.robots.status === 200 ? (audit.robots.hasSitemap ? "OK + sitemap" : "OK, tanpa baris Sitemap") : `HTTP ${audit.robots.status}`}</span>
              <span>llms.txt: {audit.llms.status === 200 ? "OK" : `HTTP ${audit.llms.status}`}</span>
            </div>
            <div className="divide-y divide-white/5 rounded-lg border border-white/10">
              {audit.pages.map((p) => {
                const bad = p.issues.filter((i) => i.level !== "ok");
                return (
                  <div key={p.url} className="p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="truncate text-cyan-300 hover:underline">{p.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</a>
                      <span className={`text-xs ${bad.length ? "text-amber-300" : "text-emerald-300"}`}>{bad.length ? `${bad.length} catatan` : "OK"} · ±{p.words} kata</span>
                    </div>
                    {bad.length > 0 && (
                      <ul className="mt-1 list-disc pl-5 text-xs text-neutral-400">
                        {bad.map((i) => <li key={i.message} className={i.level === "error" ? "text-rose-300" : ""}>{i.message}</li>)}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
