"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import { seoPost, useSeoView } from "./api";

/**
 * Panel Media di editor artikel (Platform Admin › AI SEO › Artikel):
 *  - Unggah gambar/video (langsung ke Supabase Storage lewat URL bertanda tangan — tanpa batas 4,5 MB Vercel)
 *  - Buat gambar dengan AI (Google Gemini)
 *  - Sisipkan ke isi artikel di posisi kursor, ubah alt/keterangan, ganti berkas, hapus
 *  - Sisipkan video YouTube
 * Semua aksi yang mengubah isi artikel (Sisipkan, Ubah alt, Ganti, Hapus) LANGSUNG tersimpan — termasuk isian
 * editor lain yang belum disimpan. Pada artikel yang sudah terbit, perubahan tampil di website ±5 menit kemudian.
 * Berkas yang baru diunggah ditawarkan langsung untuk disisipkan: unggah saja tidak membuatnya tampil di artikel.
 */

interface MediaItem {
  name: string;
  path: string;
  url: string;
  kind: "image" | "video";
  size: number | null;
  createdAt: string | null;
}

const ASPECTS = [
  ["16:9", "Lebar 16:9 (sampul artikel)"],
  ["4:3", "4:3"],
  ["1:1", "Persegi 1:1"],
  ["3:4", "Potret 3:4"],
  ["9:16", "Vertikal 9:16 (Story/Shorts)"],
] as const;

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime";
const fmtSize = (n: number | null) => (n === null ? "" : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Baris ![alt](url "keterangan") untuk URL ini di isi artikel. */
const lineRe = (url: string) => new RegExp(`^[ \\t]*!\\[([^\\]]*)\\]\\(\\s*${escRe(url)}(?:\\s+"([^"]*)")?\\s*\\)[ \\t]*$`, "m");
const mdLine = (url: string, alt: string, caption: string) => {
  const a = alt.replace(/[[\]\n]/g, " ").trim();
  const c = caption.replace(/["\n]/g, " ").trim();
  return `![${a}](${url}${c ? ` "${c}"` : ""})`;
};
const altFromName = (name: string) =>
  name
    .replace(/^\d{14}-[a-z0-9]{4}-/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/^ai-/, "")
    .replace(/-/g, " ")
    .trim();

/** PUT berkas ke URL unggah bertanda tangan Supabase, dengan progres. */
function putFile(url: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Unggah gagal (${xhr.status}): ${xhr.responseText.slice(0, 160)}`)));
    xhr.onerror = () => reject(new Error("Unggah gagal — periksa koneksi internet."));
    xhr.send(file);
  });
}

export function ArticleMediaPanel({
  contentId,
  body,
  setBody,
  insertAtCursor,
  persist,
  afterPersist,
  published = false,
}: {
  contentId: string;
  /** Artikel sudah terbit → perubahan langsung tampil di website. */
  published?: boolean;
  body: string;
  setBody: (next: string) => void;
  /** Sisipkan di posisi kursor; mengembalikan isi artikel yang baru. */
  insertAtCursor: (line: string) => string;
  /** Simpan isian editor (opsional dengan isi artikel terbaru) — dipanggil sebelum/sesudah aksi media. */
  persist: (bodyOverride?: string) => Promise<boolean>;
  afterPersist: () => void;
}) {
  const [data, reload] = useSeoView<{ items: MediaItem[]; geminiConfigured: boolean }>("media", `&id=${encodeURIComponent(contentId)}`);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState<string>("16:9");
  const uploadRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<MediaItem | null>(null);
  const items = data?.items ?? [];

  /** Minta URL bertanda tangan lalu unggah satu berkas; hasil = URL publik. */
  const uploadOne = async (file: File, label: string): Promise<string | null> => {
    const r = await seoPost<{ uploadUrl: string; url: string }>("mediaUploadUrl", { id: contentId, filename: file.name, contentType: file.type, size: file.size });
    if (!r) return null;
    try {
      await putFile(r.uploadUrl, file, (pct) => setProgress(`${label} ${pct}%`));
      return r.url;
    } catch (e) {
      await showAlert(e instanceof Error ? e.message : "Unggah gagal.");
      return null;
    }
  };

  /** Sisipkan baris-baris media lalu langsung simpan artikel. */
  const commitInsert = async (lines: string[]) => {
    if (!lines.length) return;
    const next = insertAtCursor(lines.join("\n\n"));
    if (await persist(next)) {
      afterPersist();
      await showAlert(`${lines.length > 1 ? `${lines.length} media` : "Media"} disisipkan & artikel tersimpan.${published ? " Tampil di website dalam ±5 menit." : " Tampil di website setelah artikel diterbitkan."}`);
    }
  };

  const onUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const list = Array.from(files).slice(0, 10);
    const done: { file: File; url: string }[] = [];
    for (let i = 0; i < list.length; i++) {
      const url = await uploadOne(list[i], `Mengunggah ${list.length > 1 ? `${i + 1}/${list.length} ` : ""}${list[i].name}…`);
      if (url) done.push({ file: list[i], url });
    }
    setProgress(null);
    setBusy(false);
    if (uploadRef.current) uploadRef.current.value = "";
    reload();
    if (!done.length) return;
    // Unggah saja belum membuat media tampil di artikel — tawarkan langsung disisipkan.
    if (done.length === 1) {
      const f = done[0];
      const item: MediaItem = { name: f.file.name, path: "", url: f.url, kind: f.file.type.startsWith("video/") ? "video" : "image", size: f.file.size, createdAt: null };
      if (await showConfirm("Berkas terunggah ke pustaka media. Sisipkan ke artikel sekarang (di posisi kursor terakhir)?", { confirmLabel: "Sisipkan" })) {
        await insert(item, altFromName(f.file.name));
      }
      return;
    }
    if (await showConfirm(`${done.length} berkas terunggah. Sisipkan semuanya ke artikel sekarang (di posisi kursor terakhir)? Teks alt diambil dari nama berkas — bisa diubah lewat "Ubah alt".`, { confirmLabel: "Sisipkan semua" })) {
      await commitInsert(done.map((f) => mdLine(f.url, altFromName(f.file.name), "")));
    }
  };

  const insert = async (m: MediaItem, defaultAlt?: string) => {
    const alt = await showPrompt(m.kind === "image" ? "Teks alt gambar (deskripsi singkat isi gambar — penting untuk SEO & pembaca tunanetra):" : "Judul video (untuk pembaca layar):", {
      title: "Sisipkan ke artikel",
      defaultValue: defaultAlt ?? altFromName(m.name),
      required: true,
      confirmLabel: "Lanjut",
    });
    if (alt === null) return;
    const caption = await showPrompt("Keterangan di bawah media (opsional, boleh dikosongkan):", { title: "Sisipkan ke artikel", confirmLabel: "Sisipkan" });
    if (caption === null) return;
    await commitInsert([mdLine(m.url, alt, caption)]);
  };

  const editMeta = async (m: MediaItem) => {
    const match = lineRe(m.url).exec(body);
    if (!match) return insert(m);
    const alt = await showPrompt("Teks alt:", { title: "Ubah alt & keterangan", defaultValue: match[1], required: true, confirmLabel: "Lanjut" });
    if (alt === null) return;
    const caption = await showPrompt("Keterangan (kosongkan untuk menghapus):", { title: "Ubah alt & keterangan", defaultValue: match[2] ?? "", confirmLabel: "Terapkan" });
    if (caption === null) return;
    const next = body.replace(lineRe(m.url), mdLine(m.url, alt, caption));
    setBody(next);
    if (await persist(next)) afterPersist();
  };

  const remove = async (m: MediaItem) => {
    const used = body.includes(m.url);
    const ok = await showConfirm(
      used ? `Hapus "${m.name}"? Media ini dipakai di isi artikel — barisnya ikut dihapus dan perubahan langsung tersimpan.` : `Hapus "${m.name}" dari pustaka media?`,
      { tone: "danger", confirmLabel: "Hapus" }
    );
    if (!ok) return;
    if (used && !(await persist())) return;
    setBusy(true);
    const r = await seoPost("deleteMedia", { id: contentId, url: m.url });
    setBusy(false);
    if (!r) return;
    reload();
    if (used) afterPersist();
  };

  const startReplace = (m: MediaItem) => {
    replaceTarget.current = m;
    replaceRef.current?.click();
  };
  const onReplace = async (files: FileList | null) => {
    const m = replaceTarget.current;
    const file = files?.[0];
    if (replaceRef.current) replaceRef.current.value = "";
    if (!m || !file) return;
    if (!(await persist())) return;
    setBusy(true);
    const url = await uploadOne(file, `Mengganti ${m.name}…`);
    setProgress(null);
    if (url) {
      const r = await seoPost("replaceMedia", { id: contentId, oldUrl: m.url, newUrl: url });
      if (r) afterPersist();
    }
    setBusy(false);
    reload();
  };

  const generate = async () => {
    setBusy(true);
    setProgress("Gemini sedang membuat gambar… (±10–40 detik)");
    const r = await seoPost<{ media: { url: string; path: string } }>("generateImage", { id: contentId, prompt, aspect });
    setProgress(null);
    setBusy(false);
    if (!r) return;
    reload();
    const item: MediaItem = { name: r.media.path.split("/").pop() ?? "gambar-ai", path: r.media.path, url: r.media.url, kind: "image", size: null, createdAt: null };
    if (await showConfirm("Gambar AI tersimpan di pustaka media. Sisipkan ke artikel sekarang?", { confirmLabel: "Sisipkan" })) await insert(item, prompt.slice(0, 120));
  };

  const addYoutube = async () => {
    const url = await showPrompt("Tautan video YouTube (youtube.com/watch?v=… atau youtu.be/…):", { title: "Sisipkan video YouTube", required: true, confirmLabel: "Lanjut" });
    if (!url) return;
    if (!/^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?|shorts\/|embed\/)|youtu\.be\/)/.test(url.trim())) {
      await showAlert("Tautan YouTube tidak dikenali.");
      return;
    }
    const title = await showPrompt("Judul video:", { title: "Sisipkan video YouTube", required: true, confirmLabel: "Sisipkan" });
    if (!title) return;
    await commitInsert([mdLine(url.trim(), title, "")]);
  };

  return (
    <div className="space-y-3 rounded-lg border border-white/10 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-neutral-300">Media artikel ({items.length})</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => uploadRef.current?.click()} disabled={busy}>Unggah gambar/video</Button>
          <Button variant="secondary" onClick={() => setAiOpen((v) => !v)} disabled={busy}>Buat gambar dengan AI</Button>
          <Button variant="ghost" onClick={() => void addYoutube()} disabled={busy}>+ YouTube</Button>
        </div>
        <input ref={uploadRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => void onUpload(e.target.files)} />
        <input ref={replaceRef} type="file" accept={ACCEPT} hidden onChange={(e) => void onReplace(e.target.files)} />
      </div>
      <p className="text-[11px] text-neutral-500">
        Gambar JPG/PNG/WebP/GIF/AVIF maks. 8 MB, video MP4/WebM/MOV maks. 50 MB (video panjang lebih baik lewat YouTube). Letakkan kursor di isi artikel, lalu tekan Sisipkan. Gambar pertama dipakai sebagai gambar pratinjau saat artikel dibagikan.
      </p>

      {aiOpen && (
        <div className="space-y-2 rounded-lg border border-violet-400/25 bg-violet-500/5 p-3">
          {data && !data.geminiConfigured && (
            <p className="text-xs text-amber-300">GEMINI_API_KEY belum diisi di Vercel — buat kunci di Google AI Studio, isi di Environment Variables, lalu redeploy.</p>
          )}
          <label className="block text-xs text-neutral-400">
            Deskripsikan gambarnya (bahasa Indonesia boleh)
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Contoh: ruang rental PlayStation yang rapi dengan 4 TV dan sofa, suasana sore, pelanggan remaja bermain"
              className="w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-neutral-100"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <select value={aspect} onChange={(e) => setAspect(e.target.value)} className="rounded border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-neutral-200">
              {ASPECTS.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <Button onClick={() => void generate()} disabled={busy || prompt.trim().length < 5}>Buat gambar</Button>
          </div>
          <p className="text-[11px] text-neutral-500">Gambar dibuat tanpa logo/merek/teks. Periksa hasilnya sebelum disisipkan — AI bisa keliru menggambar detail perangkat.</p>
        </div>
      )}

      {progress && <div className="text-xs text-cyan-300">{progress}</div>}

      {items.some((m) => !body.includes(m.url)) && (
        <p className="rounded border border-amber-400/30 bg-amber-400/5 px-2 py-1.5 text-xs text-amber-200">
          {items.filter((m) => !body.includes(m.url)).length} media belum dipakai di isi artikel, jadi belum tampil di website. Letakkan kursor di isi artikel, lalu tekan &ldquo;Sisipkan&rdquo; pada media tersebut.
        </p>
      )}

      {items.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((m) => {
            const used = body.includes(m.url);
            return (
              <div key={m.path} className="space-y-1 rounded-lg border border-white/10 bg-black/20 p-1.5">
                <div className="relative aspect-video overflow-hidden rounded bg-black">
                  {m.kind === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element -- pratinjau berkas Supabase
                    <img src={m.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <video src={m.url} preload="metadata" muted className="h-full w-full object-cover" />
                  )}
                  {used && <span className="absolute left-1 top-1 rounded bg-emerald-500/80 px-1.5 text-[10px] font-semibold text-black">Dipakai</span>}
                  {m.kind === "video" && <span className="absolute right-1 top-1 rounded bg-black/70 px-1.5 text-[10px] text-white">Video</span>}
                </div>
                <div className="truncate text-[10px] text-neutral-500" title={m.name}>{altFromName(m.name) || m.name} {fmtSize(m.size)}</div>
                <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px]">
                  <button type="button" onClick={() => void (used ? editMeta(m) : insert(m))} disabled={busy} className="text-cyan-300 hover:underline">{used ? "Ubah alt" : "Sisipkan"}</button>
                  {used && <button type="button" onClick={() => void insert(m)} disabled={busy} className="text-cyan-300 hover:underline">Sisipkan lagi</button>}
                  <button type="button" onClick={() => startReplace(m)} disabled={busy} className="text-amber-200 hover:underline">Ganti</button>
                  <button type="button" onClick={() => void remove(m)} disabled={busy} className="text-rose-300 hover:underline">Hapus</button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-neutral-500">{data ? "Belum ada media. Unggah berkas atau buat gambar dengan AI." : "Memuat media…"}</p>
      )}
    </div>
  );
}
