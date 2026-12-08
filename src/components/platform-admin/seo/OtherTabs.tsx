"use client";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { CHANNEL_LABEL, DIST_STATUS_LABEL, OUTREACH_KIND_LABEL, OUTREACH_STATUS_LABEL, fmtDate, seoPost, useSeoView } from "./api";

const inputCls = "w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-neutral-100";

/* ------------------------------------------------------------------ distribusi --------------- */

interface DistItem {
  id: string;
  title: string;
  channel: string;
  status: string;
  scheduledAt: string | null;
  externalUrl: string | null;
  error: string | null;
  attempts: number;
  updatedAt: string;
}

export function DistributionTab() {
  const [data, load] = useSeoView<{ items: DistItem[] }>("distribution");
  const items = data?.items ?? [];
  const retry = async (id: string) => {
    if (await seoPost("retryDistribution", { id })) load();
  };
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="gm-heading font-semibold">Antrean & riwayat distribusi</h2>
        <Button variant="secondary" onClick={() => void load()}>Muat ulang</Button>
      </div>
      <p className="mb-3 text-xs text-neutral-500">Website langsung tayang saat diterbitkan. Kanal sosial & YouTube berstatus Antre sampai diambil n8n (Dikirim), lalu n8n melaporkan Terposting/Gagal.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="text-neutral-500">
            <tr className="border-b border-white/10">
              <th className="py-2 pr-2">Konten</th>
              <th className="py-2 pr-2">Kanal</th>
              <th className="py-2 pr-2">Status</th>
              <th className="py-2 pr-2">Jadwal</th>
              <th className="py-2 pr-2">Diperbarui</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {items.map((x) => (
              <tr key={x.id} className="align-top">
                <td className="py-2 pr-2 text-neutral-200">{x.title}</td>
                <td className="py-2 pr-2">{CHANNEL_LABEL[x.channel] ?? x.channel}</td>
                <td className={`py-2 pr-2 ${x.status === "failed" ? "text-rose-300" : x.status === "posted" ? "text-emerald-300" : "text-neutral-300"}`}>
                  {DIST_STATUS_LABEL[x.status] ?? x.status}
                  {x.error && <div className="text-[11px] text-rose-300/80">{x.error}</div>}
                </td>
                <td className="py-2 pr-2 text-neutral-400">{x.scheduledAt ? fmtDate(x.scheduledAt) : "segera"}</td>
                <td className="py-2 pr-2 text-neutral-500">{fmtDate(x.updatedAt)}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  {x.externalUrl && <a href={x.externalUrl} target="_blank" rel="noopener noreferrer" className="mr-2 text-cyan-300 hover:underline">Buka ↗</a>}
                  {(x.status === "failed" || x.status === "skipped") && <button type="button" onClick={() => void retry(x.id)} className="text-amber-300 hover:underline">Ulangi</button>}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-neutral-500">Belum ada distribusi. Terbitkan konten dari tab Konten.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ outreach ----------------- */

interface Outreach {
  id: string;
  targetName: string;
  targetUrl: string | null;
  contact: string | null;
  kind: string;
  status: string;
  pitchSubject: string | null;
  pitchBody: string | null;
  backlinkUrl: string | null;
  notes: string | null;
  updatedAt: string;
}

function OutreachRow({ o, onSaved, onDeleted }: { o: Outreach; onSaved: () => void; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(o);
  const save = async (patch: Partial<Outreach> = {}) => {
    const item = { ...f, ...patch };
    if (await seoPost("saveOutreach", { item })) {
      setF(item);
      onSaved();
    }
  };
  const del = async () => {
    if ((await showConfirm(`Hapus "${o.targetName}"?`)) && (await seoPost("deleteOutreach", { id: o.id }))) onDeleted();
  };
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => setOpen((v) => !v)} className="min-w-0 flex-1 truncate text-left text-neutral-100 hover:text-cyan-300">{o.targetName}</button>
        <span className="text-xs text-neutral-500">{OUTREACH_KIND_LABEL[o.kind] ?? o.kind}</span>
        <select value={f.status} onChange={(e) => void save({ status: e.target.value })} className="rounded border border-white/10 bg-black/30 px-1.5 py-1 text-[11px] text-neutral-200">
          {Object.entries(OUTREACH_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {open && (
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          <label className="text-xs text-neutral-400">URL target<input value={f.targetUrl ?? ""} onChange={(e) => setF({ ...f, targetUrl: e.target.value })} className={inputCls} /></label>
          <label className="text-xs text-neutral-400">Kontak (email/WA/akun)<input value={f.contact ?? ""} onChange={(e) => setF({ ...f, contact: e.target.value })} className={inputCls} /></label>
          <label className="text-xs text-neutral-400 md:col-span-2">Judul pesan<input value={f.pitchSubject ?? ""} onChange={(e) => setF({ ...f, pitchSubject: e.target.value })} className={inputCls} /></label>
          <label className="text-xs text-neutral-400 md:col-span-2">
            <span className="flex justify-between">Isi pitch <button type="button" onClick={() => void navigator.clipboard?.writeText(`${f.pitchSubject ?? ""}\n\n${f.pitchBody ?? ""}`)} className="text-cyan-300">Salin</button></span>
            <textarea value={f.pitchBody ?? ""} onChange={(e) => setF({ ...f, pitchBody: e.target.value })} rows={6} className={inputCls} />
          </label>
          <label className="text-xs text-neutral-400">URL backlink (bila berhasil)<input value={f.backlinkUrl ?? ""} onChange={(e) => setF({ ...f, backlinkUrl: e.target.value })} className={inputCls} /></label>
          <label className="text-xs text-neutral-400">Catatan<input value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} className={inputCls} /></label>
          <div className="flex gap-2 md:col-span-2">
            <Button onClick={() => void save()}>Simpan</Button>
            <Button variant="ghost" onClick={del}>Hapus</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function OutreachTab() {
  const [data, load] = useSeoView<{ items: Outreach[] }>("outreach");
  const items = data?.items ?? [];
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const ideas = async () => {
    setBusy(true);
    const r = await seoPost<{ created: number }>("outreachIdeas", { topic });
    setBusy(false);
    if (r) {
      await showAlert(`${r.created} ide outreach + draf pitch ditambahkan. Verifikasi target dan kirim manual — modul ini tidak pernah mengirim pesan otomatis.`);
      load();
    }
  };
  const addManual = async () => {
    if (await seoPost("saveOutreach", { item: { targetName: topic || "Target baru", status: "idea" } })) load();
  };
  const won = items.filter((i) => i.status === "won").length;
  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <h2 className="gm-heading font-semibold">Backlink outreach (white-hat)</h2>
        <p className="text-xs text-neutral-500">AI mengusulkan jenis target yang relevan (media UMKM, komunitas rental PS, kanal YouTube, direktori software) beserta draf pitch. Anda memverifikasi target dan mengirim sendiri — tanpa beli link, tanpa spam.</p>
        <div className="flex flex-wrap gap-2">
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topik / artikel, mis. cara memulai usaha rental PS" className="min-w-[260px] flex-1 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-neutral-100" />
          <Button onClick={ideas} disabled={busy}>{busy ? "AI menyusun…" : "Ide + pitch dari AI"}</Button>
          <Button variant="secondary" onClick={addManual}>Tambah manual</Button>
        </div>
      </Card>
      <Card className="p-4">
        <h2 className="gm-heading mb-1 font-semibold">Pipeline ({items.length}) · {won} backlink didapat</h2>
        <div className="divide-y divide-white/5">
          {items.map((o) => <OutreachRow key={o.id} o={o} onSaved={() => void load()} onDeleted={() => void load()} />)}
          {items.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">Belum ada outreach.</p>}
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ monitoring --------------- */

interface Metric {
  query: string;
  date: string;
  source: string;
  position: number | null;
  previousPosition: number | null;
  impressions: number;
  clicks: number;
}

export function MonitoringTab() {
  const [data, load] = useSeoView<{ items: Metric[] }>("metrics");
  const items = data?.items ?? [];
  const [text, setText] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [source, setSource] = useState("gsc");
  const doImport = async () => {
    const r = await seoPost<{ rows: number }>("importMetrics", { text, date, source });
    if (r) {
      await showAlert(`${r.rows} baris tersimpan untuk ${date}.`);
      setText("");
      load();
    }
  };
  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <h2 className="gm-heading font-semibold">Impor data posisi</h2>
        <p className="text-xs text-neutral-500">Search Console › Performance › Search results › Export › CSV (file Queries), atau laporan Search terms Ads. Bisa juga otomatis dari n8n lewat <code>POST /api/seo/metrics</code> (lihat tab Pengaturan).</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="Top queries,Clicks,Impressions,CTR,Position" className="w-full rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-xs text-neutral-200" />
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} className="text-xs text-neutral-400" />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-neutral-200" />
          <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-neutral-200">
            <option value="gsc">Search Console</option>
            <option value="ads">Google Ads</option>
          </select>
          <Button onClick={doImport} disabled={!text.trim()}>Impor</Button>
        </div>
      </Card>
      <Card className="p-4">
        <h2 className="gm-heading mb-3 font-semibold">Posisi & trafik per kueri</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="text-neutral-500">
              <tr className="border-b border-white/10">
                <th className="py-2 pr-2">Kueri</th>
                <th className="py-2 pr-2 text-right">Posisi</th>
                <th className="py-2 pr-2 text-right">Perubahan</th>
                <th className="py-2 pr-2 text-right">Tayangan</th>
                <th className="py-2 pr-2 text-right">Klik</th>
                <th className="py-2 pr-2">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {items.map((m) => {
                const delta = m.position != null && m.previousPosition != null ? m.previousPosition - m.position : null;
                return (
                  <tr key={m.query}>
                    <td className="py-2 pr-2 text-neutral-200">{m.query}</td>
                    <td className="py-2 pr-2 text-right font-semibold text-neutral-100">{m.position ?? "—"}</td>
                    <td className={`py-2 pr-2 text-right ${delta == null ? "text-neutral-500" : delta > 0 ? "text-emerald-300" : delta < 0 ? "text-rose-300" : "text-neutral-400"}`}>
                      {delta == null ? "—" : delta > 0 ? `▲ ${delta.toFixed(1)}` : delta < 0 ? `▼ ${Math.abs(delta).toFixed(1)}` : "="}
                    </td>
                    <td className="py-2 pr-2 text-right text-neutral-300">{m.impressions}</td>
                    <td className="py-2 pr-2 text-right text-neutral-300">{m.clicks}</td>
                    <td className="py-2 pr-2 text-neutral-500">{m.date} · {m.source === "gsc" ? "Search Console" : "Ads"}</td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-neutral-500">Belum ada data. Impor ekspor Search Console untuk mulai memantau posisi.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ pengaturan --------------- */

export function SettingsTab() {
  const code = "rounded bg-black/40 px-1.5 py-0.5 font-mono text-[12px] text-emerald-300";
  return (
    <Card className="p-4 space-y-4 text-sm text-neutral-300">
      <h2 className="gm-heading font-semibold">Pengaturan & integrasi n8n</h2>
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          Jalankan migrasi <span className={code}>supabase/migrations/0042_seo_automation.sql</span> di Supabase SQL Editor (sekali).
        </li>
        <li>
          Di Vercel isi env: <span className={code}>ANTHROPIC_API_KEY</span> (sudah dipakai fitur AI lain), <span className={code}>SEO_N8N_TOKEN</span> (acak, min. 32 karakter, mis. <span className={code}>openssl rand -hex 32</span>), dan opsional <span className={code}>AI_SEO_MODEL</span> untuk model penulisan yang lebih kuat. Redeploy.
        </li>
        <li>
          Di n8n (VPS) impor workflow <span className={code}>deploy/n8n/workflows/seo-social-publisher.json</span>, isi token yang sama di kredensial Header Auth, lalu hubungkan node Facebook/Instagram (Meta Graph API), YouTube, TikTok, dan X dengan akun NEXBILL Anda.
        </li>
        <li>
          n8n mengambil antrean tiap 15 menit: <span className={code}>GET https://dashboard.nexbill.id/api/seo/queue</span> dengan header <span className={code}>Authorization: Bearer SEO_N8N_TOKEN</span>, memposting, lalu melapor ke <span className={code}>POST /api/seo/queue/&lt;id&gt;</span> dengan <span className={code}>{`{"status":"posted","externalUrl":"…"}`}</span>.
        </li>
        <li>
          Opsional monitoring otomatis: workflow n8n terjadwal yang membaca Search Console lalu mengirim <span className={code}>POST /api/seo/metrics</span> dengan <span className={code}>{`{"date":"YYYY-MM-DD","rows":[{"query":"…","clicks":1,"impressions":10,"position":7.2}]}`}</span>.
        </li>
      </ol>
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200 space-y-1">
        <p>• Konten AI selalu Draf sampai disetujui admin — mencegah penalti Google untuk konten massal tanpa review.</p>
        <p>• Outreach tidak pernah dikirim otomatis; kirim sendiri setelah memverifikasi target.</p>
        <p>• Unggahan YouTube & TikTok butuh file video — n8n menerima judul, deskripsi, tag, dan naskahnya.</p>
      </div>
    </Card>
  );
}
