"use client";
import { useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert } from "@/lib/ui/dialog";
import { seoPost } from "./api";

/**
 * Buat artikel baru di Platform Admin › AI SEO › Artikel — tiga cara, semuanya menghasilkan DRAF yang
 * langsung dibuka di editor (audit SEO, "Lengkapi dengan AI", "Perbaiki dengan AI", lalu Terbitkan):
 *   1. Tulis manual (markdown terbatas),
 *   2. Unggah berkas .docx / .md / .txt / .html,
 *   3. Tulis dengan AI dari topik (paket lengkap: artikel + FAQ + sosial + YouTube).
 */
type Mode = "manual" | "upload" | "ai";

const inputCls = "w-full rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-neutral-100";
const MAX_BYTES = 2 * 1024 * 1024;

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result ?? "");
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(new Error("Berkas tidak bisa dibaca."));
    r.readAsDataURL(file);
  });
}

export function ArticleCreate({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("upload");
  const [busy, setBusy] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [title, setTitle] = useState("");
  const [bodyMd, setBodyMd] = useState("");
  const [topic, setTopic] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [enrich, setEnrich] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Setelah draf dibuat: (opsional) lengkapi meta/FAQ/sosial/YouTube dengan AI, lalu buka di editor. */
  const finish = async (id: string) => {
    if (enrich && mode !== "ai") {
      const r = await seoPost<{ filled: string[] }>("enrichArticle", { id });
      if (!r) await showAlert("Draf tersimpan, tapi AI belum bisa melengkapinya. Coba tombol \"Lengkapi dengan AI\" di editor.");
    }
    onCreated(id);
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (mode === "manual") {
        const r = await seoPost<{ content: { id: string } }>("createArticle", { title, bodyMd, keyword });
        if (r) await finish(r.content.id);
      } else if (mode === "upload") {
        if (!file) return void (await showAlert("Pilih berkas artikel dulu."));
        if (file.size > MAX_BYTES) return void (await showAlert("Berkas terlalu besar (maks. 2 MB)."));
        const r = await seoPost<{ content: { id: string } }>("uploadArticle", { filename: file.name, dataBase64: await fileToBase64(file), keyword });
        if (r) await finish(r.content.id);
      } else {
        const r = await seoPost<{ content: { id: string } }>("writeArticleAi", { topic, keyword });
        if (r) onCreated(r.content.id);
      }
    } finally {
      setBusy(false);
    }
  };

  const busyLabel = mode === "ai" ? "AI menulis artikel… (±1 menit)" : enrich ? "Menyimpan & melengkapi dengan AI…" : "Menyimpan…";

  return (
    <Card className="space-y-4 border-cyan-500/25 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="gm-heading font-semibold">Artikel baru</h2>
          <p className="text-xs text-neutral-500">Hasilnya selalu DRAF — tidak tayang sebelum Anda menekan &ldquo;Setujui &amp; terbitkan&rdquo; di editor.</p>
        </div>
        <Button variant="ghost" onClick={onClose}>Tutup</Button>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-white/10 text-sm">
        {(
          [
            ["upload", "Unggah berkas"],
            ["manual", "Tulis manual"],
            ["ai", "Tulis dengan AI"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setMode(k)} className={`px-3 py-2 ${mode === k ? "border-b-2 border-cyan-400 text-cyan-200" : "text-neutral-400 hover:text-neutral-200"}`}>
            {label}
          </button>
        ))}
      </div>

      <label className="block text-xs text-neutral-400">
        Keyword utama {mode === "ai" ? "(opsional bila topik diisi)" : "(opsional, disarankan)"}
        <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="mis. aplikasi kasir rental ps" className={inputCls} />
        <span className="text-[11px] text-neutral-500">Dipakai untuk audit SEO dan dicatat di tab Keyword supaya posisinya ikut dipantau.</span>
      </label>

      {mode === "upload" && (
        <div className="space-y-2">
          <div className="rounded-lg border border-dashed border-white/15 p-4 text-center">
            <input ref={fileRef} type="file" accept=".docx,.md,.markdown,.txt,.html,.htm" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>Pilih berkas</Button>
            <p className="mt-2 text-xs text-neutral-300">{file ? `${file.name} · ${Math.ceil(file.size / 1024)} KB` : "Belum ada berkas dipilih"}</p>
            <p className="mt-1 text-[11px] text-neutral-500">Word (.docx), Markdown (.md), teks (.txt), atau HTML — maks. 2 MB. Judul diambil dari &ldquo;Title&rdquo;/&ldquo;Heading 1&rdquo; atau baris pertama; subjudul, daftar, tebal/miring, dan tautan dipertahankan. Gambar tidak ikut; tabel Markdown ikut, tabel dari Word/HTML menjadi teks biasa.</p>
          </div>
        </div>
      )}

      {mode === "manual" && (
        <div className="space-y-3">
          <label className="block text-xs text-neutral-400">Judul (H1)<input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></label>
          <label className="block text-xs text-neutral-400">
            Isi artikel (markdown: ## subjudul, ### sub-subjudul, - daftar, 1. daftar bernomor, **tebal**, [teks](/path))
            <textarea value={bodyMd} onChange={(e) => setBodyMd(e.target.value)} rows={16} className={`${inputCls} font-mono text-xs leading-relaxed`} />
          </label>
        </div>
      )}

      {mode === "ai" && (
        <label className="block text-xs text-neutral-400">
          Topik / sudut artikel
          <textarea value={topic} onChange={(e) => setTopic(e.target.value)} rows={3} placeholder="mis. Cara menghitung modal & balik modal rental PS5 untuk pemula" className={inputCls} />
          <span className="text-[11px] text-neutral-500">AI menulis artikel 1.000–1.500 kata + FAQ + paket media sosial & YouTube, hanya dari lembar fakta NEXBILL. Tetap baca & cek angka sebelum terbit.</span>
        </label>
      )}

      {mode !== "ai" && (
        <label className="flex items-center gap-2 text-xs text-neutral-300">
          <input type="checkbox" checked={enrich} onChange={(e) => setEnrich(e.target.checked)} />
          Lengkapi otomatis dengan AI: meta title & description, FAQ, paket media sosial & YouTube (isi artikel tidak diubah)
        </label>
      )}

      <Button onClick={submit} disabled={busy}>{busy ? busyLabel : mode === "upload" ? "Unggah jadi draf" : mode === "manual" ? "Simpan draf" : "Tulis dengan AI"}</Button>
    </Card>
  );
}
