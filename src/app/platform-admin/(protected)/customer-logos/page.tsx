"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MIN_PUBLIC_LOGOS, NOTICE_DAYS, type LogoStatus } from "@/lib/customer-logos/rules";
import { showAlert } from "@/lib/ui/dialog";

interface Row {
  id: string;
  name: string;
  logoUrl: string | null;
  status: LogoStatus;
  liveAt: string | null;
  adminHidden: boolean;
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

/** Pelanggan aktif yang logonya tampil di nexbill.id. Aturan: lib/customer-logos/rules.ts. */
export default function CustomerLogosPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/platform-admin/customer-logos", { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `Gagal (${res.status})`);
      setRows((d.logos as Row[]).sort((a, b) => STATUS[a.status].order - STATUS[b.status].order));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const setHidden = async (r: Row, hidden: boolean) => {
    setBusy(r.id);
    try {
      const res = await fetch("/api/platform-admin/customer-logos", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, hidden }) });
      if (!res.ok) await showAlert((await res.json().catch(() => ({}))).error ?? "Gagal menyimpan.");
      await load();
    } finally {
      setBusy(null);
    }
  };
  const live = rows?.filter((r) => r.status === "live").length ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="gm-display text-2xl font-bold text-amber-300">Logo Pelanggan</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-500">
          Pelanggan yang membayar langganan tampil otomatis di nexbill.id, {NOTICE_DAYS} hari setelah pemiliknya melihat pemberitahuan di dashboard. Pemilik bisa mematikannya kapan saja, dan pilihan itu tidak bisa ditimpa di sini. Cabang digabung ke outlet pusat.
        </p>
      </div>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      {rows && live < MIN_PUBLIC_LOGOS && (
        <Card className="p-4 text-sm text-amber-300">
          Baru {live} logo yang siap. Bagian ini muncul di nexbill.id setelah ada minimal {MIN_PUBLIC_LOGOS}.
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
              <Badge status={STATUS[r.status].badge}>{STATUS[r.status].label}</Badge>
              <Button variant="secondary" disabled={busy === r.id} onClick={() => setHidden(r, !r.adminHidden)}>{r.adminHidden ? "Tampilkan lagi" : "Sembunyikan"}</Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
