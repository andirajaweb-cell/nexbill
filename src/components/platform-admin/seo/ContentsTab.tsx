"use client";
import { useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { CHANNEL_LABEL, CONTENT_STATUS_LABEL, DIST_STATUS_LABEL, fmtDate, scoreTone, seoPost, useSeoView } from "./api";
import { ArticleCreate } from "./ArticleCreate";
import { ArticleMediaPanel } from "./ArticleMediaPanel";
import { MarkdownArticle } from "@/components/seo/MarkdownArticle";
import { ENRICHED_FIELD_LABEL, type EnrichedField } from "@/lib/seo/article-rules";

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
  /** Salinan artikel bawaan (kode) — slug terkunci, "hapus" = sembunyikan, bisa dikembalikan ke versi kode. */
  isStatic?: boolean;
}

interface StaticArticleRow {
  slug: string;
  title: string;
  topic: string;
  updatedAt: string;
  overrideStatus: string | null;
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
  const [preview, setPreview] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const load = async () => reload();
  /**
   * Sisipkan baris media sebagai paragraf sendiri di posisi kursor (atau di akhir artikel). Mengembalikan isi
   * artikel yang baru supaya panel Media bisa langsung menyimpannya (state React belum ter-update saat itu).
   */
  const insertAtCursor = (line: string): string => {
    const body = form.bodyMd;
    const el = bodyRef.current;
    // Kursor terakhir di textarea tetap tercatat walau fokus pindah ke dialog; tanpa textarea (mode pratinjau) → akhir artikel.
    const pos = el ? Math.min(el.selectionStart ?? body.length, body.length) : body.length;
    const lineEnd = body.indexOf("\n", pos);
    const at = lineEnd === -1 ? body.length : lineEnd;
    const before = body.slice(0, at).replace(/\s+$/, "");
    const after = body.slice(at).replace(/^\s+/, "");
    const next = `${before}${before ? "\n\n" : ""}${line}${after ? `\n\n${after}` : "\n"}`;
    setPreview(false);
    setForm((f) => ({ ...f, bodyMd: next }));
    return next;
  };

  const c = d.content;
  const issues = parse<{ level: string; message: string }[]>(c.seoIssuesJson, []);

  /** bodyOverride: isi artikel terbaru dari panel Media (sisipkan/ubah alt) yang belum masuk state. */
  const save = async (silent = false, bodyOverride?: string) => {
    setBusy("save");
    const r = await seoPost("updateContent", { id, patch: { ...form, ...(bodyOverride !== undefined ? { bodyMd: bodyOverride } : {}), faq, social, youtube: yt } });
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
  /** Lengkapi meta, FAQ, sosial & YouTube dari isi artikel (hanya yang kosong; bila semua sudah ada, tawarkan buat ulang). */
  const enrich = async () => {
    if (!(await save(true))) return;
    setBusy("enrich");
    let r = await seoPost<{ filled: EnrichedField[] }>("enrichArticle", { id });
    if (r && r.filled.length === 0) {
      setBusy(null);
      if (!(await showConfirm("Meta, FAQ, paket sosial, dan YouTube sudah terisi semua. Buat ulang semuanya dengan AI (isian lama ditimpa)?"))) return;
      setBusy("enrich");
      r = await seoPost<{ filled: EnrichedField[] }>("enrichArticle", { id, force: true });
    }
    setBusy(null);
    if (r) {
      await load();
      onChanged();
      await showAlert(`AI melengkapi: ${r.filled.map((f) => ENRICHED_FIELD_LABEL[f]).join(", ") || "—"}. Cek tab Media sosial & YouTube sebelum terbit.`);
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
  const isStatic = d.isStatic === true;
  const restore = async () => {
    if (!(await showConfirm(`Kembalikan "${form.title}" ke versi bawaan? Semua perubahan di salinan ini (isi, meta, FAQ, paket sosial) dibuang dan artikel versi asli tampil lagi di website.`))) return;
    if (await seoPost("restoreStaticArticle", { id })) {
      onChanged();
      onClose();
    }
  };
  const remove = async () => {
    if (isStatic) {
      if (c.status === "archived") return;
      if (!(await showConfirm(`Sembunyikan "${form.title}" dari nexbill.id/artikel? Artikel bawaan tidak dihapus permanen — bisa ditampilkan lagi lewat "Kembalikan versi bawaan".`))) return;
      if (await seoPost("deleteContent", { id })) {
        await load();
        onChanged();
      }
      return;
    }
    const live = c.status === "published";
    const msg = live
      ? `"${form.title}" sedang tayang. Arsipkan (turun dari website, antrean sosial dibatalkan) lalu hapus permanen?`
      : `Hapus "${form.title}" permanen? Tindakan ini tidak bisa dibatalkan.`;
    if (!(await showConfirm(msg))) return;
    if (live && !(await seoPost("unpublish", { id }))) return;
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

      {isStatic && (
        <div className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-3 text-xs text-amber-100">
          {c.status === "published"
            ? "Artikel bawaan — versi yang Anda edit ini yang tampil di website (menggantikan versi asli). "
            : c.status === "archived"
              ? "Artikel bawaan ini DISEMBUNYIKAN dari website. Terbitkan untuk menampilkan versi editan, atau kembalikan versi bawaan. "
              : "Artikel bawaan — website masih menampilkan versi asli sampai salinan ini Anda terbitkan. "}
          Slug tidak bisa diubah supaya tautan &amp; peringkat Google tetap.
        </div>
      )}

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
            <label className="block text-xs text-neutral-400">Slug URL (nexbill.id/artikel/…)<input value={form.slug} onChange={set("slug")} disabled={isStatic} className={`${inputCls} disabled:opacity-60`} /></label>
            <label className="block text-xs text-neutral-400">Meta title <Counter value={form.metaTitle} min={30} max={60} /><input value={form.metaTitle} onChange={set("metaTitle")} className={inputCls} /></label>
            <label className="block text-xs text-neutral-400">Meta description <Counter value={form.metaDescription} min={70} max={160} /><textarea value={form.metaDescription} onChange={set("metaDescription")} rows={2} className={inputCls} /></label>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Isi artikel (markdown: ## subjudul, - daftar, **tebal**, [teks](/path), ![alt](url) gambar/video)</span>
                <button type="button" onClick={() => setPreview((v) => !v)} className="text-cyan-300 hover:underline">{preview ? "Kembali edit" : "Pratinjau"}</button>
              </div>
              {preview ? (
                <div className="max-h-[640px] overflow-y-auto rounded-lg border border-white/10 bg-black/40 p-4">
                  <MarkdownArticle md={form.bodyMd} />
                </div>
              ) : (
                <textarea ref={bodyRef} value={form.bodyMd} onChange={set("bodyMd")} rows={22} className={`${inputCls} font-mono text-xs leading-relaxed`} />
              )}
            </div>
            <ArticleMediaPanel
              contentId={id}
              body={form.bodyMd}
              setBody={(bodyMd) => setForm((f) => ({ ...f, bodyMd }))}
              insertAtCursor={insertAtCursor}
              persist={(bodyOverride) => save(true, bodyOverride)}
              published={c.status === "published"}
              afterPersist={() => {
                void load();
                onChanged();
              }}
            />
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
        <Button variant="secondary" onClick={enrich} disabled={busy !== null}>{busy === "enrich" ? "AI melengkapi…" : "Lengkapi dengan AI"}</Button>
        <Button variant="secondary" onClick={improve} disabled={busy !== null}>{busy === "improve" ? "AI memperbaiki…" : "Perbaiki dengan AI"}</Button>
        {c.status === "published" && <Button variant="danger" onClick={unpublish} disabled={busy !== null}>Arsipkan</Button>}
        {isStatic ? (
          <>
            {c.status !== "archived" && <Button variant="ghost" onClick={remove} disabled={busy !== null}>Sembunyikan dari website</Button>}
            <Button variant="ghost" onClick={restore} disabled={busy !== null}>Kembalikan versi bawaan</Button>
          </>
        ) : (
          <Button variant="ghost" onClick={remove} disabled={busy !== null}>{c.status === "published" ? "Arsipkan & hapus" : "Hapus artikel"}</Button>
        )}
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

const STATUS_FILTERS = [
  ["", "Semua"],
  ["draft", "Draf"],
  ["published", "Terbit"],
  ["archived", "Diarsipkan"],
  ["static", "Bawaan situs"],
] as const;

/** Satu baris daftar: artikel di seo_contents, atau artikel bawaan (kode) yang belum pernah diedit. */
interface ListRow {
  key: string;
  id: string | null;
  slug: string;
  title: string;
  status: string; // draft | published | archived | live (bawaan, tayang versi kode)
  seoScore: number | null;
  date: string;
  isStatic: boolean;
}

const ROW_STATUS_LABEL: Record<string, string> = { ...CONTENT_STATUS_LABEL, live: "Tayang (asli)" };

export function ContentsTab({ openId, setOpenId }: { openId: string | null; setOpenId: (id: string | null) => void }) {
  const [data, load] = useSeoView<{ contents: ContentRow[] }>("contents");
  const [statics, loadStatics] = useSeoView<{ articles: StaticArticleRow[] }>("staticArticles");
  const [creating, setCreating] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const reloadAll = () => {
    load();
    loadStatics();
  };

  const staticSlugs = new Set((statics?.articles ?? []).map((a) => a.slug));
  const dbRows: ListRow[] = (data?.contents ?? []).map((r) => ({
    key: r.id,
    id: r.id,
    slug: r.slug,
    title: r.title,
    status: r.status,
    seoScore: r.seoScore,
    date: r.publishedAt ?? r.updatedAt,
    isStatic: staticSlugs.has(r.slug),
  }));
  const dbSlugs = new Set(dbRows.map((r) => r.slug));
  const staticRows: ListRow[] = (statics?.articles ?? [])
    .filter((a) => !dbSlugs.has(a.slug))
    .map((a) => ({ key: `static:${a.slug}`, id: null, slug: a.slug, title: a.title, status: "live", seoScore: null, date: a.updatedAt, isStatic: true }));
  const all = [...dbRows, ...staticRows];
  const match = (r: ListRow, k: string) => (k === "static" ? r.isStatic : k === "published" ? r.status === "published" || r.status === "live" : r.status === k);
  const rows = all.filter((r) => (!status || match(r, status)) && (!q.trim() || `${r.title} ${r.slug}`.toLowerCase().includes(q.trim().toLowerCase())));

  /** Artikel bawaan: buat salinan (draf untuk diedit / diarsipkan untuk disembunyikan). */
  const override = async (r: ListRow, mode: "edit" | "hide") => {
    if (mode === "hide" && !(await showConfirm(`Sembunyikan "${r.title}" dari nexbill.id/artikel? Bisa ditampilkan lagi kapan saja.`))) return;
    setBusySlug(r.slug);
    const res = await seoPost<{ content: { id: string } }>("createStaticOverride", { slug: r.slug, mode });
    setBusySlug(null);
    if (!res) return;
    reloadAll();
    if (mode === "edit") setOpenId(res.content.id);
  };
  const restoreRow = async (r: ListRow) => {
    if (!r.id || !(await showConfirm(`Tampilkan lagi "${r.title}" versi bawaan? Salinan editannya dibuang.`))) return;
    if (await seoPost("restoreStaticArticle", { id: r.id })) {
      if (openId === r.id) setOpenId(null);
      reloadAll();
    }
  };
  const removeRow = async (r: ListRow) => {
    if (!r.id) return;
    if (r.isStatic) {
      if (!(await showConfirm(`Sembunyikan "${r.title}" dari nexbill.id/artikel? Bisa ditampilkan lagi kapan saja.`))) return;
      if (await seoPost("deleteContent", { id: r.id })) reloadAll();
      return;
    }
    const live = r.status === "published";
    if (!(await showConfirm(live ? `"${r.title}" sedang tayang. Arsipkan lalu hapus permanen?` : `Hapus "${r.title}" permanen?`))) return;
    if (live && !(await seoPost("unpublish", { id: r.id }))) return;
    if (await seoPost("deleteContent", { id: r.id })) {
      if (openId === r.id) setOpenId(null);
      reloadAll();
    }
  };
  const actionCls = "text-[11px] hover:underline disabled:opacity-50";

  return (
    <div className="space-y-4">
      {creating && (
        <ArticleCreate
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            reloadAll();
            setOpenId(id);
          }}
        />
      )}
      {openId && <Editor key={openId} id={openId} onClose={() => setOpenId(null)} onChanged={reloadAll} />}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="gm-heading font-semibold">Artikel ({all.length})</h2>
          {!creating && <Button onClick={() => setCreating(true)}>+ Artikel baru</Button>}
        </div>
        <p className="mb-3 text-xs text-neutral-500">
          Semua artikel di nexbill.id/artikel. Tulis manual, unggah berkas Word/Markdown/HTML, atau tulis dengan AI. Artikel baru berstatus Draf sampai Anda menekan Setujui &amp; terbitkan.
          Artikel <b>bawaan situs</b> bisa diedit (tersimpan sebagai salinan; versi asli tetap tampil sampai salinan diterbitkan), disembunyikan, atau dikembalikan ke versi asli.
        </p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari judul / slug…" className="w-56 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-neutral-100" />
          {STATUS_FILTERS.map(([k, label]) => (
            <button key={k || "all"} type="button" onClick={() => setStatus(k)} className={`rounded-full px-2.5 py-1 text-xs ${status === k ? "bg-cyan-500/20 text-cyan-200" : "bg-white/5 text-neutral-400 hover:text-neutral-200"}`}>
              {label} ({k ? all.filter((r) => match(r, k)).length : all.length})
            </button>
          ))}
        </div>
        <div className="divide-y divide-white/5">
          {rows.map((r) => (
            <div key={r.key} className={`flex w-full flex-wrap items-center gap-3 py-2.5 text-sm hover:bg-white/[0.02] ${r.id && openId === r.id ? "bg-white/[0.03]" : ""}`}>
              <button
                type="button"
                onClick={() => (r.id ? setOpenId(r.id) : void override(r, "edit"))}
                disabled={busySlug === r.slug}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-3 text-left"
              >
                <span className="min-w-0 flex-1 truncate text-neutral-100">
                  {r.isStatic && <span className="mr-2 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">BAWAAN</span>}
                  {r.title}
                </span>
                <span className={`text-xs font-semibold ${r.seoScore === null ? "text-neutral-500" : scoreTone(r.seoScore)}`}>{r.seoScore ?? "—"}</span>
                <span className="w-24 text-xs text-neutral-400">{ROW_STATUS_LABEL[r.status] ?? r.status}</span>
                <span className="w-36 text-right text-[11px] text-neutral-500">{fmtDate(r.date)}</span>
              </button>
              <span className="flex items-center gap-3">
                {(r.status === "published" || r.status === "live") && (
                  <a href={`/artikel/${r.slug}`} target="_blank" rel="noopener noreferrer" className={`${actionCls} text-cyan-300`}>Lihat ↗</a>
                )}
                {r.isStatic && !r.id && (
                  <>
                    <button type="button" onClick={() => void override(r, "edit")} disabled={busySlug === r.slug} className={`${actionCls} text-cyan-300`}>Edit</button>
                    <button type="button" onClick={() => void override(r, "hide")} disabled={busySlug === r.slug} className={`${actionCls} text-rose-300`}>Sembunyikan</button>
                  </>
                )}
                {r.isStatic && r.id && (
                  <>
                    {r.status !== "archived" && <button type="button" onClick={() => void removeRow(r)} className={`${actionCls} text-rose-300`}>Sembunyikan</button>}
                    <button type="button" onClick={() => void restoreRow(r)} className={`${actionCls} text-amber-200`}>{r.status === "archived" ? "Tampilkan lagi" : "Versi asli"}</button>
                  </>
                )}
                {!r.isStatic && (
                  <button type="button" onClick={() => void removeRow(r)} className={`${actionCls} text-rose-300`} aria-label={`Hapus ${r.title}`}>Hapus</button>
                )}
              </span>
            </div>
          ))}
          {rows.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">{all.length ? "Tidak ada artikel yang cocok." : "Belum ada artikel. Tekan \"+ Artikel baru\"."}</p>}
        </div>
      </Card>
    </div>
  );
}
