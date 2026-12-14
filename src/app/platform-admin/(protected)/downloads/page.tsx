"use client";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { DOWNLOAD_TOOLS, formatBytes, groupDownloads, type DownloadEntry, type DownloadTool } from "@/lib/downloads/catalog";
import { NOTE_MAX, NOTIFY_DAYS_MAX, NOTIFY_DAYS_MIN, type DownloadEntrySetting, type DownloadNotice, type DownloadSettings } from "@/lib/downloads/settings";

const TOOL_LABEL: Record<DownloadTool, string> = {
  "nexbill-tv": "NEXBILL TV (Android TV)",
  "nexbill-agent": "NexbillAgent (Windows)",
  guides: "Panduan",
  "ps3-driver": "Driver Stik PS3",
};

interface Payload {
  files: DownloadEntry[];
  settings: DownloadSettings;
  notices: DownloadNotice[];
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fileName = (p: string) => p.split("/").pop() ?? p;

/**
 * Platform Admin › Downloads (lib/downloads/settings.ts): atur menu Downloads di dashboard outlet
 * dan notifikasi rilis otomatisnya. Berkasnya sendiri berasal dari public/downloads + manifest.json
 * (ditambah lewat repo, lalu deploy) — halaman ini tidak mengunggah berkas.
 */
export default function PlatformDownloadsPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [draft, setDraft] = useState<DownloadSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const apply = (p: Payload) => {
    setData(p);
    setDraft(p.settings);
  };

  useEffect(() => {
    fetch("/api/platform-admin/downloads", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? r.statusText);
        apply(j as Payload);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const groups = useMemo(() => groupDownloads(data?.files ?? []), [data]);
  const dirty = !!data && !!draft && JSON.stringify({ n: draft.notify, e: draft.entries }) !== JSON.stringify({ n: data.settings.notify, e: data.settings.entries });

  const setEntry = (path: string, patch: Partial<DownloadEntrySetting>) =>
    setDraft((d) => {
      if (!d) return d;
      const next: DownloadEntrySetting = { ...d.entries[path], ...patch };
      if (!next.hidden) delete next.hidden;
      if (!next.silent) delete next.silent;
      if (!next.note) delete next.note;
      const entries = { ...d.entries };
      if (Object.keys(next).length) entries[path] = next;
      else delete entries[path];
      return { ...d, entries };
    });

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const r = await fetch("/api/platform-admin/downloads", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notify: draft.notify, entries: draft.entries }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      apply(j as Payload);
      setSavedMsg("Tersimpan. Dashboard outlet memakai pengaturan baru dalam ±1 menit.");
    } catch (e: unknown) {
      setSavedMsg(`Gagal menyimpan: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  if (error) return <Card className="text-sm text-red-300">Gagal memuat: {error}</Card>;
  if (!data || !draft) return <p className="text-sm text-neutral-500">Memuat...</p>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Downloads</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Isi menu <span className="text-neutral-200">Downloads</span> di dashboard outlet dan notifikasi rilis otomatisnya. Berkas berasal dari folder{" "}
          <code className="text-cyan-300">public/downloads</code>: taruh berkas baru (atau jalankan build agent / publish NEXBILL TV), jalankan{" "}
          <code className="text-cyan-300">npm run downloads:manifest</code>, commit, lalu deploy — rilisnya otomatis muncul di menu Downloads dan di notifikasi semua outlet.
        </p>
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Notifikasi otomatis</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.notify.enabled} onChange={(e) => setDraft({ ...draft, notify: { ...draft.notify, enabled: e.target.checked } })} />
            Aktif
          </label>
        </div>
        <p className="text-xs text-neutral-400">
          Rilis terbaru tiap alat (dan panduan yang diperbarui) muncul di lonceng notifikasi semua staf kecuali Dapur, selama jumlah hari di bawah sejak diunggah. Tiap staf cukup sekali menandai dibaca.
        </p>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            Tampil selama
            <input
              type="number"
              min={NOTIFY_DAYS_MIN}
              max={NOTIFY_DAYS_MAX}
              value={draft.notify.days}
              onChange={(e) => setDraft({ ...draft, notify: { ...draft.notify, days: Math.min(NOTIFY_DAYS_MAX, Math.max(NOTIFY_DAYS_MIN, Number(e.target.value) || NOTIFY_DAYS_MIN)) } })}
              className="w-20 rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1"
            />
            hari
          </label>
          {DOWNLOAD_TOOLS.map((tool) => (
            <label key={tool} className="flex items-center gap-2">
              <input type="checkbox" checked={draft.notify.tools[tool]} disabled={!draft.notify.enabled} onChange={(e) => setDraft({ ...draft, notify: { ...draft.notify, tools: { ...draft.notify.tools, [tool]: e.target.checked } } })} />
              {TOOL_LABEL[tool]}
            </label>
          ))}
        </div>
        <div className="rounded-lg border border-neutral-800 bg-black/20 p-3 text-xs">
          <div className="mb-1 font-medium text-neutral-300">Notifikasi yang aktif sekarang (pengaturan tersimpan)</div>
          {data.notices.length === 0 ? (
            <span className="text-neutral-500">Tidak ada — belum ada rilis dalam rentang hari di atas, atau notifikasi dimatikan.</span>
          ) : (
            <ul className="list-disc space-y-0.5 pl-5 text-neutral-300">
              {data.notices.map((n) => (
                <li key={n.key}>
                  {TOOL_LABEL[n.tool]} {n.version ? `versi ${n.version}` : `· ${fileName(n.path)}`} — diunggah {fmtDate(n.uploadedAt)}
                  {n.note ? ` — “${n.note}”` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {groups.map((g) => (
        <Card key={g.tool} className="space-y-2">
          <h2 className="text-base font-semibold">{TOOL_LABEL[g.tool]}</h2>
          <div className="divide-y divide-neutral-800">
            {g.versions.flatMap((v) =>
              v.files.map((f) => {
                const e = draft.entries[f.path] ?? {};
                return (
                  <div key={f.path} className={`grid gap-2 py-2.5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] ${e.hidden ? "opacity-60" : ""}`}>
                    <div className="min-w-0 text-sm">
                      <div className="font-medium text-neutral-100">
                        {f.version ? `Versi ${f.version}` : fileName(f.path)}
                        {f.variant ? ` · ${f.variant.toUpperCase()}` : ""}
                        {e.hidden && <span className="ml-2 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">disembunyikan</span>}
                      </div>
                      <div className="text-xs text-neutral-500">
                        {fmtDate(f.uploadedAt)} · {formatBytes(f.size)} ·{" "}
                        <a href={f.path} target="_blank" rel="noopener noreferrer" className="font-mono text-cyan-300 hover:underline">
                          {fileName(f.path)}
                        </a>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-4 text-xs">
                        <label className="flex items-center gap-1.5">
                          <input type="checkbox" checked={!!e.hidden} onChange={(ev) => setEntry(f.path, { hidden: ev.target.checked })} />
                          Sembunyikan dari menu Downloads
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input type="checkbox" checked={!!e.silent} onChange={(ev) => setEntry(f.path, { silent: ev.target.checked })} />
                          Tanpa notifikasi
                        </label>
                      </div>
                    </div>
                    <textarea
                      value={e.note ?? ""}
                      maxLength={NOTE_MAX}
                      rows={2}
                      placeholder="Catatan rilis (opsional) — tampil di menu Downloads & isi notifikasi"
                      onChange={(ev) => setEntry(f.path, { note: ev.target.value })}
                      className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-xs"
                    />
                  </div>
                );
              })
            )}
          </div>
        </Card>
      ))}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-neutral-800 bg-[#05070f]/95 py-3">
        <Button onClick={save} disabled={saving || !dirty}>
          {saving ? "Menyimpan..." : "Simpan pengaturan"}
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setDraft(data.settings)}>
            Batalkan perubahan
          </Button>
        )}
        {savedMsg && <span className="text-xs text-neutral-400">{savedMsg}</span>}
        {data.settings.updatedAt && (
          <span className="ml-auto text-xs text-neutral-500">
            Terakhir diubah {fmtDate(data.settings.updatedAt)}
            {data.settings.updatedBy ? ` oleh ${data.settings.updatedBy}` : ""}
          </span>
        )}
      </div>
    </div>
  );
}
