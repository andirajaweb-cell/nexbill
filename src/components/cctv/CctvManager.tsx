"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Radar, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CCTV_BRAND_IDS, CCTV_BRANDS, type CctvBrand, type CctvFound } from "@/lib/cctv/protocol";
import type { CameraView } from "@/lib/cctv/service";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-cctv";
import { showConfirm } from "@/lib/ui/dialog";
import type { CctvData } from "./CctvWall";

interface FormState {
  id: string | null;
  name: string;
  brand: CctvBrand;
  relayAgentId: string;
  ip: string;
  port: string;
  username: string;
  password: string;
  channel: string;
  channelCount: string;
  mainUrl: string;
  subUrl: string;
}

const api = async (url: string, method: string, body?: unknown) => {
  const res = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `HTTP ${res.status}`);
  return out;
};

export function CctvManager({ data, onChanged }: { data: CctvData; onChanged: () => Promise<unknown> }) {
  const { t } = useDashboardLang();
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | "scan" | "list" | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn" | "bad"; text: string } | null>(null);
  const [found, setFound] = useState<(CctvFound & { relayAgentId: string })[] | null>(null);

  const ready = data.agents.filter((a) => a.capable);
  const defaultAgent = (ready.find((a) => a.online) ?? ready[0] ?? data.agents[0])?.id ?? "";
  const brandLabel = (b: CctvBrand) => (b === "custom" ? t("cctv.brand.custom", "Alamat stream sendiri (RTSP/RTMP/HTTP)") : b === "onvif" ? t("cctv.brand.onvif", "Merek lain (ONVIF)") : CCTV_BRANDS[b].label);

  const blank = (o: Partial<FormState> = {}): FormState => ({ id: null, name: "", brand: "hikvision", relayAgentId: defaultAgent, ip: "", port: "", username: "admin", password: "", channel: "1", channelCount: "1", mainUrl: "", subUrl: "", ...o });
  const edit = (c: CameraView) => {
    setNotice(null);
    setForm(blank({ id: c.id, name: c.name, brand: c.brand, relayAgentId: c.relayAgentId, ip: c.ip, port: c.port ? String(c.port) : "", username: c.username, channel: String(c.channel), mainUrl: c.mainUrl, subUrl: c.subUrl }));
  };
  const set = (patch: Partial<FormState>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const run = async (kind: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(kind);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setNotice({ tone: "bad", text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const payload = (f: FormState) => ({ name: f.name, brand: f.brand, relayAgentId: f.relayAgentId, ip: f.ip, port: f.port === "" ? null : Number(f.port), username: f.username, password: f.password, channel: Number(f.channel), mainUrl: f.mainUrl, subUrl: f.subUrl });

  const save = () =>
    form &&
    run("save", async () => {
      if (form.id) await api(`/api/cctv/cameras/${form.id}`, "PATCH", payload(form));
      else await api("/api/cctv/cameras", "POST", { ...payload(form), channelCount: Number(form.channelCount) });
      await onChanged();
      setForm(null);
      setNotice({ tone: "ok", text: t("cctv.saved", "Kamera disimpan.") });
    });
  const test = () =>
    form &&
    run("test", async () => {
      const r = (await api("/api/cctv/test", "POST", { ...payload(form), ...(form.id ? { id: form.id } : {}) })) as { codecs: string[]; advice: "ok" | "h265" | "unsupported" };
      if (r.advice === "ok") setNotice({ tone: "ok", text: t("cctv.test.ok", "Kamera terhubung dan siap ditonton.") });
      else if (r.advice === "h265") setNotice({ tone: "warn", text: t("cctv.test.h265", "Kamera terhubung, tetapi memakai H.265 yang hanya didukung sebagian browser. Ubah format videonya ke H.264 agar tampil di semua perangkat.") });
      else setNotice({ tone: "warn", text: t("cctv.test.unsupported", "Kamera terhubung, tetapi format videonya ({c}) tidak bisa diputar di browser. Ubah ke H.264 di pengaturan kamera.").replace("{c}", r.codecs.join(", ") || "?") });
    });
  const scan = () =>
    run("scan", async () => {
      const r = (await api("/api/cctv/scan", "POST")) as { found: (CctvFound & { relayAgentId: string })[]; errors: string[] };
      setFound(r.found);
      if (r.errors.length) setNotice({ tone: "bad", text: r.errors.join(" · ") });
    });
  const move = (i: number, d: -1 | 1) =>
    run("list", async () => {
      const ids = data.cameras.map((c) => c.id);
      [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
      await api("/api/cctv/cameras", "PUT", { ids });
      await onChanged();
    });
  const remove = async (c: CameraView) => {
    if (!(await showConfirm(t("cctv.deleteConfirm", "Hapus kamera \"{name}\" dari NEXBILL?").replace("{name}", c.name)))) return;
    await run("list", async () => {
      await api(`/api/cctv/cameras/${c.id}`, "DELETE");
      await onChanged();
    });
  };

  const input = "mt-1 w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm text-neutral-100";
  const label = "block text-xs text-neutral-400";
  const icon = "rounded-md p-1.5 text-neutral-400 hover:bg-white/10 hover:text-neutral-100 disabled:opacity-30";
  const def = form && form.brand !== "custom" ? CCTV_BRANDS[form.brand] : null;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="gm-heading font-semibold">{t("cctv.manage", "Kelola kamera")} ({data.cameras.length})</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!!busy || !ready.some((a) => a.online)} onClick={scan} className="inline-flex items-center gap-1.5">
            <Radar size={14} /> {busy === "scan" ? t("cctv.scanning", "Mencari...") : t("cctv.scan", "Cari kamera di jaringan")}
          </Button>
          <Button disabled={!!busy || data.agents.length === 0} onClick={() => { setNotice(null); setForm(blank()); }} className="inline-flex items-center gap-1.5">
            <Plus size={14} /> {t("cctv.add", "Tambah kamera")}
          </Button>
        </div>
      </div>

      {data.agents.length === 0 ? (
        <p className="mt-3 text-sm text-amber-300">
          {t("cctv.noAgent", "CCTV butuh NexbillAgent di PC outlet yang satu jaringan dengan kamera.")} <Link href="/dashboard/devices" className="underline">{t("cctv.openDevices", "Pasang di Kontrol Perangkat")}</Link>
        </p>
      ) : (
        ready.length === 0 && (
          <p className="mt-3 text-sm text-amber-300">
            {t("cctv.oldAgent", "NexbillAgent di outlet ini belum mendukung CCTV. Unduh versi 1.10 atau lebih baru, lalu salin semua isi zip-nya ke folder NexbillAgent.")} <Link href="/dashboard/downloads" className="underline">{t("cctv.openDownloads", "Buka Downloads")}</Link>
          </p>
        )
      )}

      {found && (
        <div className="mt-3 rounded-lg border border-white/10 p-3">
          <div className="text-xs text-neutral-400">{found.length ? t("cctv.found", "Kamera ditemukan — pilih untuk mengisi formulir:") : t("cctv.foundNone", "Tidak ada kamera ONVIF yang menjawab. Tambahkan manual dengan IP-nya, atau aktifkan ONVIF di kamera.")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {found.map((f) => (
              <button key={f.ip} type="button" onClick={() => { setNotice(null); setForm(blank({ brand: "onvif", ip: f.ip, port: f.port === 80 ? "" : String(f.port), relayAgentId: f.relayAgentId, name: f.name })); }} className="rounded-lg border border-white/10 px-3 py-1.5 text-left text-xs text-neutral-200 hover:bg-white/5">
                <div className="font-medium">{f.name || "CCTV"}</div>
                <div className="text-neutral-500">{f.ip}:{f.port}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {form && (
        <form className="mt-3 space-y-3 rounded-lg border border-cyan-400/20 p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>{t("cctv.f.name", "Nama kamera")}<input className={input} value={form.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder={t("cctv.f.namePh", "mis. Pintu depan")} /></label>
            <label className={label}>
              {t("cctv.f.brand", "Merek")}
              <select className={input} value={form.brand} onChange={(e) => { const b = e.target.value as CctvBrand; set({ brand: b, username: b === "custom" ? "" : CCTV_BRANDS[b].user, port: "" }); }}>
                {CCTV_BRAND_IDS.map((b) => <option key={b} value={b}>{brandLabel(b)}</option>)}
              </select>
            </label>
            <label className={label}>
              {t("cctv.f.agent", "PC outlet (NexbillAgent)")}
              <select className={input} value={form.relayAgentId} onChange={(e) => set({ relayAgentId: e.target.value })}>
                {data.agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.online ? "" : ` (${t("cctv.offline", "offline")})`}</option>)}
              </select>
            </label>
            {form.brand === "custom" ? (
              <>
                <label className={`${label} sm:col-span-2 lg:col-span-3`}>{t("cctv.f.mainUrl", "Alamat stream utama")}<input className={input} value={form.mainUrl} onChange={(e) => set({ mainUrl: e.target.value })} placeholder="rtsp://admin:sandi@192.168.1.10:554/stream1" spellCheck={false} /></label>
                <label className={`${label} sm:col-span-2 lg:col-span-3`}>{t("cctv.f.subUrl", "Alamat stream hemat (opsional, untuk layar split)")}<input className={input} value={form.subUrl} onChange={(e) => set({ subUrl: e.target.value })} placeholder="rtsp://admin:sandi@192.168.1.10:554/stream2" spellCheck={false} /></label>
              </>
            ) : (
              <>
                <label className={label}>{t("cctv.f.ip", "IP kamera / DVR")}<input className={input} value={form.ip} inputMode="decimal" onChange={(e) => set({ ip: e.target.value.trim() })} placeholder="192.168.1.10" /></label>
                <label className={label}>{t("cctv.f.port", "Port")}<input className={input} value={form.port} inputMode="numeric" onChange={(e) => set({ port: e.target.value.replace(/\D/g, "") })} placeholder={String(def!.port)} /></label>
                <label className={label}>{t("cctv.f.user", "Nama pengguna kamera")}<input className={input} value={form.username} autoComplete="off" onChange={(e) => set({ username: e.target.value })} /></label>
                <label className={label}>{t("cctv.f.pass", "Kata sandi kamera")}<input className={input} type="password" value={form.password} autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} placeholder={form.id ? t("cctv.f.passKeep", "Kosongkan bila tidak diubah") : ""} /></label>
                {def!.channels && <label className={label}>{t("cctv.f.channel", "Channel")}<input className={input} type="number" min={1} max={64} value={form.channel} onChange={(e) => set({ channel: e.target.value })} /></label>}
                {def!.channels && !form.id && <label className={label}>{t("cctv.f.channelCount", "Jumlah channel (DVR/NVR)")}<input className={input} type="number" min={1} max={32} value={form.channelCount} onChange={(e) => set({ channelCount: e.target.value })} /></label>}
              </>
            )}
          </div>
          {form.brand === "tplink" && <p className="text-xs text-neutral-500">{t("cctv.hint.tplink", "Pakai akun kamera yang dibuat di aplikasi Tapo: Pengaturan kamera › Lanjutan › Akun Kamera — bukan akun email.")}</p>}
          {form.brand === "ezviz" && <p className="text-xs text-neutral-500">{t("cctv.hint.ezviz", "Kata sandinya adalah kode verifikasi di stiker kamera. Matikan enkripsi gambar dan aktifkan RTSP/ONVIF di aplikasi EZVIZ.")}</p>}
          {form.brand === "v380" && <p className="text-xs text-neutral-500">{t("cctv.hint.v380", "Hanya V380 yang punya RTSP/ONVIF. Aktifkan dulu di aplikasinya; tipe yang hanya lewat cloud tidak bisa disambungkan.")}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!!busy}>{busy === "save" ? t("cctv.saving", "Menyimpan...") : t("cctv.save", "Simpan")}</Button>
            <Button type="button" variant="secondary" disabled={!!busy} onClick={test}>{busy === "test" ? t("cctv.testing", "Menghubungi kamera...") : t("cctv.test", "Tes kamera")}</Button>
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setForm(null)}>{t("cctv.cancel", "Batal")}</Button>
          </div>
        </form>
      )}

      {notice && <p role="status" className={`mt-3 text-sm ${notice.tone === "ok" ? "text-emerald-300" : notice.tone === "warn" ? "text-amber-300" : "text-rose-300"}`}>{notice.text}</p>}

      {data.cameras.length > 0 && (
        <ul className="mt-3 divide-y divide-white/5">
          {data.cameras.map((c, i) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate text-neutral-200">{c.name}</div>
                <div className="truncate text-xs text-neutral-500">{brandLabel(c.brand)}{c.ip && ` · ${c.ip}`}{c.brand !== "custom" && CCTV_BRANDS[c.brand].channels && ` · CH ${c.channel}`}</div>
              </div>
              <div className="flex shrink-0">
                <button type="button" className={icon} disabled={!!busy || i === 0} onClick={() => move(i, -1)} aria-label={t("cctv.up", "Naikkan urutan")}><ArrowUp size={15} /></button>
                <button type="button" className={icon} disabled={!!busy || i === data.cameras.length - 1} onClick={() => move(i, 1)} aria-label={t("cctv.down", "Turunkan urutan")}><ArrowDown size={15} /></button>
                <button type="button" className={icon} disabled={!!busy} onClick={() => edit(c)} aria-label={t("cctv.edit", "Ubah")}><Pencil size={15} /></button>
                <button type="button" className={icon} disabled={!!busy} onClick={() => void remove(c)} aria-label={t("cctv.delete", "Hapus")}><Trash2 size={15} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
