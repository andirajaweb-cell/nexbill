"use client";
import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LoadError } from "@/components/platform-admin/LoadError";
import { useAdminData } from "@/components/platform-admin/use-admin-data";
import { MIN_PUBLIC_LOGOS, NOTICE_DAYS, type LogoStatus } from "@/lib/customer-logos/rules";
import { showAlert, showConfirm } from "@/lib/ui/dialog";

interface Row {
  id: string;
  name: string;
  logoUrl: string | null;
  status: LogoStatus;
  liveAt: string | null;
  adminHidden: boolean;
  pinnedAt: string | null;
  pinnedBy: string | null;
}
interface Data {
  logos: Row[];
  others: { id: string; name: string; hasLogo: boolean }[];
}
const STATUS: Record<LogoStatus, { label: string; badge: string; order: number }> = {
  live: { label: "Tayang", badge: "success", order: 0 },
  waiting: { label: "Menunggu", badge: "pending", order: 1 },
  not_noticed: { label: "Pemilik belum melihat pemberitahuan", badge: "pending", order: 2 },
  no_logo: { label: "Belum ada logo", badge: "pending", order: 3 },
  admin_hidden: { label: "Disembunyikan admin", badge: "failed", order: 4 },
  owner_hidden: { label: "Dimatikan pemilik", badge: "failed", order: 5 },
  not_paying: { label: "Tidak berlangganan", badge: "failed", order: 6 },
};

const inputCls = "mt-1 w-full rounded-lg bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm text-neutral-100";

/** Pelanggan aktif yang logonya tampil di nexbill.id. Aturan: lib/customer-logos/rules.ts. */
export default function CustomerLogosPage() {
  const { data, error, reload } = useAdminData<Data>("/api/platform-admin/customer-logos");
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const [q, setQ] = useState("");
  const rows = data ? [...data.logos].sort((a, b) => Number(!!b.pinnedAt) - Number(!!a.pinnedAt) || STATUS[a.status].order - STATUS[b.status].order) : null;
  const matches = (data?.others ?? []).filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase()));

  const patch = async (id: string, body: object): Promise<boolean> => {
    setBusy(id);
    try {
      const res = await fetch("/api/platform-admin/customer-logos", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
      if (!res.ok) await showAlert((await res.json().catch(() => ({}))).error ?? "Gagal menyimpan.");
      await reload();
      return res.ok;
    } catch {
      await showAlert("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      return false;
    } finally {
      setBusy(null);
    }
  };
  const pin = async (id: string, name: string): Promise<boolean> =>
    (await showConfirm(`Tampilkan logo dan nama "${name}" di nexbill.id sekarang?\n\nLanjutkan hanya bila ini outlet Anda sendiri, atau pemiliknya sudah memberi izin langsung. Pernyataan ini dicatat atas nama Anda.`, { title: "Wajib tampil", confirmLabel: "Ya, sudah diizinkan" })) &&
    patch(id, { pinned: true, permission: true });

  const live = rows?.filter((r) => r.status === "live").length ?? 0;
  const anyPinned = !!rows?.some((r) => r.pinnedAt && r.status === "live");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="gm-display text-2xl font-bold text-amber-300">Logo Pelanggan</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-500">
          Pelanggan yang membayar langganan tampil otomatis di nexbill.id, {NOTICE_DAYS} hari setelah pemiliknya melihat pemberitahuan di dashboard. Pemilik bisa mematikannya kapan saja, dan pilihan itu tidak bisa ditimpa di sini. Cabang digabung ke outlet pusat. Outlet &ldquo;Wajib tampil&rdquo; langsung tampil di urutan pertama.
        </p>
      </div>
      {error && <LoadError message={error} onRetry={reload} />}
      {!data && !error && <p className="text-sm text-neutral-500">Memuat…</p>}
      {rows && !anyPinned && live < MIN_PUBLIC_LOGOS && (
        <Card className="p-4 text-sm text-amber-300">
          Baru {live} logo yang siap. Bagian ini muncul di nexbill.id setelah ada minimal {MIN_PUBLIC_LOGOS}, atau begitu ada satu outlet &ldquo;Wajib tampil&rdquo;.
        </Card>
      )}
      {rows?.length === 0 && <Card className="p-5 text-sm text-neutral-400">Belum ada pelanggan yang membayar langganan.</Card>}
      {!!rows?.length && (
        <Card className="divide-y divide-white/5 p-0">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.logoUrl ? <img src={r.logoUrl} alt="" loading="lazy" className="h-12 w-12 rounded-lg bg-white object-contain p-1" /> : <div className="h-12 w-12 rounded-lg border border-dashed border-white/15" />}
              <Link href={`/platform-admin/outlets/${r.id}`} className="min-w-0 flex-1 text-sm font-medium text-neutral-100 hover:underline">{r.name}</Link>
              {r.status === "waiting" && r.liveAt && <span className="text-xs text-neutral-500">tayang {new Date(r.liveAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</span>}
              {r.pinnedAt && <Badge status="available">Wajib tampil</Badge>}
              <Badge status={STATUS[r.status].badge}>{STATUS[r.status].label}</Badge>
              {r.status !== "owner_hidden" && (
                <Button variant="secondary" disabled={busy === r.id} onClick={() => (r.pinnedAt ? patch(r.id, { pinned: false }) : pin(r.id, r.name))}>{r.pinnedAt ? "Lepas wajib tampil" : "Wajib tampil"}</Button>
              )}
              <Button variant="secondary" disabled={busy === r.id} onClick={() => patch(r.id, { hidden: !r.adminHidden })}>{r.adminHidden ? "Tampilkan lagi" : "Sembunyikan"}</Button>
            </div>
          ))}
        </Card>
      )}
      {!!data?.others.length && (
        <Card className="space-y-3 p-4">
          <div>
            <h2 className="gm-heading font-semibold">Tambah outlet yang belum membayar</h2>
            <p className="mt-0.5 text-sm text-neutral-500">Untuk outlet Anda sendiri, akun gratis, atau trial yang pemiliknya sudah memberi izin langsung.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 basis-52 text-xs text-neutral-500">
              Cari nama
              <input className={inputCls} value={q} onChange={(e) => { setQ(e.target.value); setPick(""); }} placeholder="mis. Xtream" />
            </label>
            <label className="min-w-0 flex-1 basis-64 text-xs text-neutral-500">
              Outlet
              <select className={inputCls} value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">{matches.length ? `Pilih outlet (${matches.length})` : "Tidak ada yang cocok"}</option>
                {matches.map((o) => <option key={o.id} value={o.id}>{o.name}{o.hasLogo ? "" : " — belum ada logo"}</option>)}
              </select>
            </label>
            <Button
              disabled={!pick || !!busy}
              onClick={async () => {
                const o = data.others.find((x) => x.id === pick);
                if (o && (await pin(o.id, o.name))) {
                  setPick("");
                  setQ("");
                }
              }}
            >
              Wajib tampil
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
