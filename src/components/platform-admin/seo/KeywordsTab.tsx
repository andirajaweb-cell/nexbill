"use client";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { INTENT_LABEL, KW_STATUS_LABEL, seoPost, useSeoView } from "./api";

interface Keyword {
  id: string;
  keyword: string;
  cluster: string | null;
  intent: string;
  source: string;
  impressions: number;
  clicks: number;
  priority: number;
  status: string;
  targetUrl: string | null;
  notes: string | null;
}

export function KeywordsTab({ onOpenContent }: { onOpenContent: (id: string) => void }) {
  const [data, load] = useSeoView<{ keywords: Keyword[] }>("keywords");
  const [overrides, setOverrides] = useState<Record<string, Partial<Keyword> | null>>({});
  const rows = useMemo(
    () => (data?.keywords ?? []).filter((k) => overrides[k.id] !== null).map((k) => ({ ...k, ...(overrides[k.id] ?? {}) })),
    [data, overrides]
  );
  const [text, setText] = useState("");
  const [source, setSource] = useState("ads");
  const [seeds, setSeeds] = useState("");
  const [filter, setFilter] = useState("active");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);


  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setText(await f.text());
  };

  const doImport = async () => {
    setBusy("import");
    const r = await seoPost<{ rows: number; created: number; updated: number }>("importKeywords", { text, source });
    setBusy(null);
    if (r) {
      await showAlert(`${r.rows} keyword terbaca: ${r.created} baru, ${r.updated} diperbarui.`);
      setText("");
      load();
    }
  };

  const doResearch = async () => {
    setBusy("research");
    const r = await seoPost<{ created: number; updated: number }>("research", { seeds });
    setBusy(null);
    if (r) {
      await showAlert(`Riset AI selesai: ${r.created} keyword baru, ${r.updated} diperkaya (klaster, niat, halaman target).`);
      load();
    }
  };

  const generate = async (k: Keyword) => {
    if (!(await showConfirm(`AI akan menulis artikel + paket sosial & YouTube untuk "${k.keyword}" sebagai DRAF (±30–60 detik). Lanjut?`))) return;
    setBusy(k.id);
    const r = await seoPost<{ content: { id: string } }>("generate", { keywordId: k.id });
    setBusy(null);
    if (r) onOpenContent(r.content.id);
  };

  const setStatus = async (k: Keyword, status: string) => {
    const r = await seoPost("updateKeyword", { id: k.id, status });
    if (r) setOverrides((o) => ({ ...o, [k.id]: { ...(o[k.id] ?? {}), status } }));
  };

  const remove = async (k: Keyword) => {
    if (!(await showConfirm(`Hapus keyword "${k.keyword}"?`))) return;
    if (await seoPost("deleteKeyword", { id: k.id })) setOverrides((o) => ({ ...o, [k.id]: null }));
  };

  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return rows.filter((r) => (filter === "all" ? true : filter === "active" ? r.status !== "ignored" : r.status === filter)).filter((r) => !qq || r.keyword.includes(qq) || (r.cluster ?? "").toLowerCase().includes(qq));
  }, [rows, filter, q]);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4 space-y-3">
          <h2 className="gm-heading font-semibold">Impor data pencarian nyata</h2>
          <p className="text-xs text-neutral-500">
            Tempel atau unggah CSV <b>Search terms</b> Google Ads (Insights &amp; reports › Search terms › Download CSV), ekspor <b>Kueri</b> Search Console, atau daftar keyword (satu per baris).
          </p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="Search term,Match type,…,Clicks,Impr.&#10;usaha rental ps,…" className="w-full rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-xs text-neutral-200" />
          <div className="flex flex-wrap items-center gap-2">
            <input type="file" accept=".csv,.txt,.tsv" onChange={(e) => void onFile(e.target.files?.[0])} className="text-xs text-neutral-400" />
            <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-neutral-200">
              <option value="ads">Google Ads</option>
              <option value="gsc">Search Console</option>
              <option value="manual">Manual</option>
            </select>
            <Button onClick={doImport} disabled={!text.trim() || busy !== null}>{busy === "import" ? "Mengimpor…" : "Impor"}</Button>
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <h2 className="gm-heading font-semibold">Riset keyword dengan AI</h2>
          <p className="text-xs text-neutral-500">
            AI membaca keyword yang sudah ada (+ keyword awal di bawah, opsional), lalu mengelompokkan per klaster, menentukan niat pencarian, mencocokkan halaman target, dan mengusulkan 15–25 long-tail baru.
          </p>
          <textarea value={seeds} onChange={(e) => setSeeds(e.target.value)} rows={4} placeholder="mis. gaming center, rental ps5, smart plug tv" className="w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-neutral-200" />
          <Button onClick={doResearch} disabled={busy !== null}>{busy === "research" ? "AI sedang meriset…" : "Jalankan riset AI"}</Button>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="gm-heading mr-auto font-semibold">Daftar keyword ({shown.length})</h2>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari keyword / klaster" className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-neutral-200" />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-neutral-200">
            <option value="active">Aktif</option>
            <option value="new">Baru</option>
            <option value="planned">Direncanakan</option>
            <option value="content">Sudah ada konten</option>
            <option value="ignored">Diabaikan</option>
            <option value="all">Semua</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="text-neutral-500">
              <tr className="border-b border-white/10">
                <th className="py-2 pr-2">Keyword</th>
                <th className="py-2 pr-2">Klaster</th>
                <th className="py-2 pr-2">Niat</th>
                <th className="py-2 pr-2 text-right">Tayangan</th>
                <th className="py-2 pr-2 text-right">Klik</th>
                <th className="py-2 pr-2 text-right">Prioritas</th>
                <th className="py-2 pr-2">Target</th>
                <th className="py-2 pr-2">Status</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {shown.map((k) => (
                <tr key={k.id} className="align-top">
                  <td className="py-2 pr-2">
                    <div className="font-medium text-neutral-100">{k.keyword}</div>
                    {k.notes && <div className="text-[11px] text-neutral-500">{k.notes}</div>}
                    <div className="text-[10px] uppercase text-neutral-600">{k.source}</div>
                  </td>
                  <td className="py-2 pr-2 text-neutral-300">{k.cluster ?? "—"}</td>
                  <td className="py-2 pr-2 text-neutral-300">{INTENT_LABEL[k.intent] ?? k.intent}</td>
                  <td className="py-2 pr-2 text-right text-neutral-300">{k.impressions}</td>
                  <td className="py-2 pr-2 text-right text-neutral-300">{k.clicks}</td>
                  <td className="py-2 pr-2 text-right font-semibold text-cyan-300">{k.priority}</td>
                  <td className="py-2 pr-2">{k.targetUrl ? <a href={k.targetUrl} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">{k.targetUrl}</a> : <span className="text-neutral-500">artikel baru</span>}</td>
                  <td className="py-2 pr-2">
                    <select value={k.status} onChange={(e) => void setStatus(k, e.target.value)} className="rounded border border-white/10 bg-black/30 px-1.5 py-1 text-[11px] text-neutral-200">
                      {Object.entries(KW_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <Button variant="secondary" className="px-2 py-1 text-[11px]" disabled={busy !== null} onClick={() => void generate(k)}>
                      {busy === k.id ? "Menulis…" : "Buat konten (AI)"}
                    </Button>
                    <button type="button" onClick={() => void remove(k)} className="ml-2 text-[11px] text-rose-300 hover:underline">Hapus</button>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-neutral-500">Belum ada keyword. Impor laporan Search terms Google Ads atau jalankan riset AI.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
