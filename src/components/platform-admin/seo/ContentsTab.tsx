"use client";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { CHANNEL_LABEL, CONTENT_STATUS_LABEL, DIST_STATUS_LABEL, fmtDate, scoreTone, seoPost, useSeoView } from "./api";

interface ContentRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  seoScore: number;
  publishedAt: string | null;
  updatedAt: string;
}

interface Social {
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  x?: string;
  hashtags?: string[];
}
interface Youtube {
  title?: string;
  description?: string;
  tags?: string[];
  shortScript?: string;
  longOutline?: string[];
  thumbnailText?: string;
}
interface Detail {
  content: ContentRow & { metaTitle: string | null; metaDescription: string | null; bodyMd: string; faqJson: string | null; socialJson: string | null; youtubeJson: string | null; seoIssuesJson: string | null; approvedBy: string | null };
  keyword: { keyword: string } | null;
  distribution: { id: string; channel: string; status: string; externalUrl: string | null; error: string | null; scheduledAt: string | null }[];
}

const SOCIAL = ["instagram", "facebook", "tiktok", "youtube", "x"];
const parse = <T,>(raw: string | null, fb: T): T => {
  try {
    return raw ? (JSON.parse(raw) as T) : fb;
  } catch {
    return fb;
  }
};
const inputCls = "w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-neutral-100";

function Counter({ value, min, max }: { value: string; min: number; max: number }) {
  const n = value.length;
  return <span className={`text-[11px] ${n >= min && n <= max ? "text-emerald-400" : "text-amber-400"}`}>{n} karakter (ideal {min}–{max})</span>;
}

function Editor({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, reload] = useSeoView<Detail>("content", `&id=${encodeURIComponent(id)}`);
  if (!d) return <Card className="p-4 text-sm text-neutral-400">Memuat konten…</Card>;
  // key: form diisi ulang dari server setiap kali konten tersimpan (updatedAt berubah).
  return <EditorForm key={d.content.updatedAt} d={d} id={id} reload={reload} onClose={onClose} onChanged={onChanged} />;
}

function EditorForm({ d, id, reload, onClose, onChanged }: { d: Detail; id: string; reload: () => void; onClose: () => void; onChanged: () => void }) {
  const [form, setForm] = useState(() => ({ title: d.content.title, slug: d.content.slug, metaTitle: d.content.metaTitle ?? "", metaDescription: d.content.metaDescription ?? "", bodyMd: d.content.bodyMd }));
  const [faq, setFaq] = useState<{ q: string; a: string }[]>(() => parse(d.content.faqJson, []));
  const [social, setSocial] = useState<Social>(() => parse(d.content.socialJson, {}));
  const [yt, setYt] = useState<Youtube>(() => parse(d.content.youtubeJson, {}));
  const [channels, setChannels] = useState<string[]>(["instagram", "facebook", "youtube"]);
  const [schedule, setSchedule] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"artikel" | "sosial" | "youtube">("artikel");
  const load = async () => reload();

  const c = d.content;
  const issues = parse<{ level: string; message: string }[]>(c.seoIssuesJson, []);

  const save = async (silent = false) => {
    setBusy("save");
    const r = await seoPost("updateContent", { id, patch: { ...form, faq, social, youtube: yt } });
    setBusy(null);
    if (r) {
      await load();
      onChanged();
      if (!silent) await showAlert("Tersimpan. Skor SEO dihitung ulang.");
    }
    return !!r;
  };
  const improve = async () => {
    if (!(await save(true))) return;
    setBusy("improve");
    const r = await seoPost("improve", { id });
    setBusy(null);
    if (r) {
      await load();
      onChanged();
      await showAlert("AI memperbaiki artikel berdasarkan catatan audit. Cek ulang sebelum terbit.");
    }
  };
  const publish = async () => {
    if (!(await save(true))) return;
    const msg = `Terbitkan "${form.title}" di nexbill.id/artikel/${form.slug}${channels.length ? ` dan antrekan ke ${channels.map((x) => CHANNEL_LABEL[x]).join(", ")}` : ""}? Pastikan isi sudah Anda baca.`;
    if (!(await showConfirm(msg))) return;
    setBusy("publish");
    const r = await seoPost("publish", { id, channels, scheduledAt: schedule ? new Date(schedule).toISOString() : null });
    setBusy(null);
    if (r) {
      await load();
      onChanged();
    }
  };
  const unpublish = async () => {
    if (!(await showConfirm("Arsipkan konten? Artikel tidak tampil lagi di website dan antrean sosial yang belum terkirim dibatalkan."))) return;
    if (await seoPost("unpublish", { id })) {
      await load();
      onChanged();
    }
  };
  const remove = async () => {
    if (!(await showConfirm("Hapus draf ini permanen?"))) return;
    if (await seoPost("deleteContent", { id })) {
      onChanged();
      onClose();
    }
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const copy = async (t: string) => {
    await navigator.clipboard?.writeText(t).catch(() => {});
  };

  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs text-neutral-500">Keyword: {d.keyword?.keyword ?? "—"} · Status: {CONTENT_STATUS_LABEL[c.status] ?? c.status}{c.approvedBy ? ` · diterbitkan oleh ${c.approvedBy}` : ""}</div>
          <div className={`text-lg font-bold ${scoreTone(c.seoScore)}`}>Skor SEO {c.seoScore}/100</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.status === "published" && <a href={`/artikel/${c.slug}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-white/15 px-3 py-2 text-xs text-neutral-200 hover:border-cyan-400/40">Lihat di website ↗</a>}
          <Button variant="ghost" onClick={onClose}>Tutup</Button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-white/10 text-sm">
        {(["artikel", "sosial", "youtube"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-2 ${tab === t ? "border-b-2 border-cyan-400 text-cyan-200" : "text-neutral-400"}`}>
            {t === "artikel" ? "Artikel website" : t === "sosial" ? "Media sosial" : "YouTube"}
          </button>
        ))}
      </div>

      {tab === "artikel" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="space-y-3">
            <label className="block text-xs text-neutral-400">Judul (H1)<input value={form.title} onChange={set("title")} className={inputCls} /></label>
            <label className="block text-xs text-neutral-400">Slug URL (nexbill.id/artikel/…)<input value={form.slug} onChange={set("slug")} className={inputCls} /></label>
            <label className="block text-xs text-neutral-400">Meta title <Counter value={form.metaTitle} min={30} max={60} /><input value={form.metaTitle} onChange={set("metaTitle")} className={inputCls} /></label>
            <label className="block text-xs text-neutral-400">Meta description <Counter value={form.metaDescription} min={70} max={160} /><textarea value={form.metaDescription} onChange={set("metaDescription")} rows={2} className={inputCls} /></label>
            <label className="block text-xs text-neutral-400">Isi artikel (markdown: ## subjudul, - daftar, **tebal**, [teks](/path))<textarea value={form.bodyMd} onChange={set("bodyMd")} rows={22} className={`${inputCls} font-mono text-xs leading-relaxed`} /></label>
            <div className="space-y-2">
              <div className="text-xs text-neutral-400">FAQ</div>
              {faq.map((f, i) => (
                <div key={i} className="grid gap-1 rounded-lg border border-white/10 p-2">
                  <input value={f.q} onChange={(e) => setFaq((p) => p.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} placeholder="Pertanyaan" className={inputCls} />
                  <textarea value={f.a} onChange={(e) => setFaq((p) => p.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} rows={2} placeholder="Jawaban" className={inputCls} />
                  <button type="button" onClick={() => setFaq((p) => p.filter((_, j) => j !== i))} className="justify-self-end text-[11px] text-rose-300">Hapus</button>
                </div>
              ))}
              <button type="button" onClick={() => setFaq((p) => [...p, { q: "", a: "" }])} className="text-xs text-cyan-300">+ Tambah FAQ</button>
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-neutral-300">Audit on-page</div>
            <ul className="space-y-1.5 text-xs">
              {issues.map((i) => (
                <li key={i.message} className={i.level === "ok" ? "text-emerald-300" : i.level === "error" ? "text-rose-300" : "text-amber-300"}>
                  {i.level === "ok" ? "✓" : i.level === "error" ? "✕" : "!"} {i.message}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-neutral-500">Skor dihitung ulang setiap disimpan. Cek fakta & angka sebelum terbit — AI bisa keliru.</p>
          </div>
        </div>
      )}

      {tab === "sosial" && (
        <div className="grid gap-3 md:grid-cols-2">
          {(["instagram", "facebook", "tiktok", "x"] as const).map((k) => (
            <label key={k} className="block text-xs text-neutral-400">
              <span className="flex justify-between">{CHANNEL_LABEL[k]} <button type="button" onClick={() => void copy(social[k] ?? "")} className="text-cyan-300">Salin</button></span>
              <textarea value={social[k] ?? ""} onChange={(e) => setSocial((s) => ({ ...s, [k]: e.target.value }))} rows={k === "instagram" || k === "facebook" ? 7 : 3} className={inputCls} />
            </label>
          ))}
          <label className="block text-xs text-neutral-400 md:col-span-2">Hashtag (pisahkan spasi)
            <input value={(social.hashtags ?? []).join(" ")} onChange={(e) => setSocial((s) => ({ ...s, hashtags: e.target.value.split(/\s+/).filter(Boolean) }))} className={inputCls} />
          </label>
          <p className="text-[11px] text-neutral-500 md:col-span-2">Link artikel ditambahkan otomatis ke setiap posting saat diantrekan ke n8n.</p>
        </div>
      )}

      {tab === "youtube" && (
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-xs text-neutral-400">Judul video<input value={yt.title ?? ""} onChange={(e) => setYt((y) => ({ ...y, title: e.target.value }))} className={inputCls} /></label>
          <label className="block text-xs text-neutral-400">Teks thumbnail<input value={yt.thumbnailText ?? ""} onChange={(e) => setYt((y) => ({ ...y, thumbnailText: e.target.value }))} className={inputCls} /></label>
          <label className="block text-xs text-neutral-400 md:col-span-2">Deskripsi<textarea value={yt.description ?? ""} onChange={(e) => setYt((y) => ({ ...y, description: e.target.value }))} rows={5} className={inputCls} /></label>
          <label className="block text-xs text-neutral-400">Tag (pisahkan koma)<input value={(yt.tags ?? []).join(", ")} onChange={(e) => setYt((y) => ({ ...y, tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) }))} className={inputCls} /></label>
          <div />
          <label className="block text-xs text-neutral-400">
            <span className="flex justify-between">Naskah Shorts / TikTok 45–60 detik <button type="button" onClick={() => void copy(yt.shortScript ?? "")} className="text-cyan-300">Salin</button></span>
            <textarea value={yt.shortScript ?? ""} onChange={(e) => setYt((y) => ({ ...y, shortScript: e.target.value }))} rows={9} className={inputCls} />
          </label>
          <label className="block text-xs text-neutral-400">Outline video panjang (satu poin per baris)
            <textarea value={(yt.longOutline ?? []).join("\n")} onChange={(e) => setYt((y) => ({ ...y, longOutline: e.target.value.split("\n").filter((l) => l.trim()) }))} rows={9} className={inputCls} />
          </label>
          <p className="text-[11px] text-neutral-500 md:col-span-2">YouTube butuh file video: n8n menerima judul, deskripsi, tag, dan naskah — rekam/generate videonya, lalu unggah lewat node YouTube di n8n.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
        <Button onClick={() => void save()} disabled={busy !== null}>{busy === "save" ? "Menyimpan…" : "Simpan"}</Button>
        <Button variant="secondary" onClick={improve} disabled={busy !== null}>{busy === "improve" ? "AI memperbaiki…" : "Perbaiki dengan AI"}</Button>
        {c.status !== "published" && <Button variant="ghost" onClick={remove} disabled={busy !== null}>Hapus draf</Button>}
        {c.status === "published" && <Button variant="danger" onClick={unpublish} disabled={busy !== null}>Arsipkan</Button>}
      </div>

      <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-3 space-y-2">
        <div className="text-sm font-semibold text-cyan-200">{c.status === "published" ? "Distribusi tambahan" : "Setujui & terbitkan"}</div>
        <div className="flex flex-wrap gap-3 text-xs text-neutral-300">
          <span className="text-neutral-500">Website: otomatis ·</span>
          {SOCIAL.map((ch) => (
            <label key={ch} className="flex items-center gap-1.5">
              <input type="checkbox" checked={channels.includes(ch)} onChange={(e) => setChannels((p) => (e.target.checked ? [...p, ch] : p.filter((x) => x !== ch)))} />
              {CHANNEL_LABEL[ch]}
            </label>
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
          Jadwal posting sosial (kosong = segera):
          <input type="datetime-local" value={schedule} onChange={(e) => setSchedule(e.target.value)} className="rounded border border-white/10 bg-black/30 px-2 py-1 text-neutral-200" />
        </label>
        <Button onClick={publish} disabled={busy !== null}>{busy === "publish" ? "Menerbitkan…" : c.status === "published" ? "Antrekan kanal terpilih" : "Setujui & terbitkan"}</Button>
      </div>

      {d.distribution.length > 0 && (
        <div className="text-xs">
          <div className="mb-1 font-semibold text-neutral-300">Status distribusi</div>
          <ul className="space-y-1">
            {d.distribution.map((x) => (
              <li key={x.id} className="flex flex-wrap gap-2 text-neutral-400">
                <span className="w-20 text-neutral-200">{CHANNEL_LABEL[x.channel] ?? x.channel}</span>
                <span>{DIST_STATUS_LABEL[x.status] ?? x.status}</span>
                {x.scheduledAt && <span>· jadwal {fmtDate(x.scheduledAt)}</span>}
                {x.externalUrl && <a href={x.externalUrl} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">buka ↗</a>}
                {x.error && <span className="text-rose-300">{x.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function ContentsTab({ openId, setOpenId }: { openId: string | null; setOpenId: (id: string | null) => void }) {
  const [data, load] = useSeoView<{ contents: ContentRow[] }>("contents");
  const rows = data?.contents ?? [];

  return (
    <div className="space-y-4">
      {openId && <Editor key={openId} id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
      <Card className="p-4">
        <h2 className="gm-heading mb-3 font-semibold">Konten ({rows.length})</h2>
        <p className="mb-3 text-xs text-neutral-500">Konten baru dibuat dari tab Keyword (tombol &ldquo;Buat konten (AI)&rdquo;). Semua konten AI berstatus Draf sampai Anda menekan Setujui &amp; terbitkan.</p>
        <div className="divide-y divide-white/5">
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => setOpenId(r.id)} className={`flex w-full flex-wrap items-center gap-3 py-2.5 text-left text-sm hover:bg-white/[0.02] ${openId === r.id ? "bg-white/[0.03]" : ""}`}>
              <span className="min-w-0 flex-1 truncate text-neutral-100">{r.title}</span>
              <span className={`text-xs font-semibold ${scoreTone(r.seoScore)}`}>{r.seoScore}</span>
              <span className="w-20 text-xs text-neutral-400">{CONTENT_STATUS_LABEL[r.status] ?? r.status}</span>
              <span className="w-36 text-right text-[11px] text-neutral-500">{fmtDate(r.publishedAt ?? r.updatedAt)}</span>
            </button>
          ))}
          {rows.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">Belum ada konten.</p>}
        </div>
      </Card>
    </div>
  );
}
