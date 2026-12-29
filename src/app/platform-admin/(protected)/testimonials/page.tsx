"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { Testimonial, TestimonialStatus } from "@/lib/testimonials/rules";
import type { OutletFacts } from "@/lib/testimonials/service";
import { showAlert, showPrompt } from "@/lib/ui/dialog";

type Row = Testimonial & { facts: OutletFacts; blocker: string | null };
const STATUS: Record<TestimonialStatus, { label: string; badge: string }> = {
  pending: { label: "Menunggu diperiksa", badge: "pending" },
  published: { label: "Tayang", badge: "success" },
  rejected: { label: "Tidak ditampilkan", badge: "failed" },
};
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "—");

/** Testimoni yang ditulis pemilik outlet di dashboard mereka. Admin hanya menyetujui atau menolak. */
export default function TestimonialsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/platform-admin/testimonials", { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `Gagal (${res.status})`);
      setRows(d.testimonials);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const review = async (r: Row, action: "publish" | "reject") => {
    let note: string | null = null;
    if (action === "reject") {
      note = await showPrompt("Alasan (terlihat oleh pemilik outlet, boleh kosong):");
      if (note === null) return;
    }
    setBusy(r.outletId);
    try {
      const res = await fetch("/api/platform-admin/testimonials", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outletId: r.outletId, action, seenUpdatedAt: r.updatedAt, note }) });
      if (!res.ok) await showAlert((await res.json().catch(() => ({}))).error ?? "Gagal menyimpan.");
      await load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="gm-display text-2xl font-bold text-amber-300">Testimoni</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-500">
          Ditulis pemilik outlet di dashboard mereka (menu Referral) dengan izin publikasi. Isinya tidak bisa diubah di sini. Yang disetujui tampil di beranda, halaman produk, dan halaman solusi; pemilik bisa mencabutnya kapan saja.
        </p>
      </div>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      {rows?.length === 0 && (
        <Card className="p-5 text-sm text-neutral-400">
          Belum ada testimoni. Pelanggan yang sudah berlangganan dan mencatat minimal 30 sesi mendapat ajakan di Ringkasan. Untuk meminta langsung, kirimkan tautan dashboard.nexbill.id/dashboard/referral#testimoni.
        </Card>
      )}
      {rows?.map((r) => (
        <Card key={r.outletId} className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm">
              <span className="font-semibold text-neutral-100">{r.authorName}</span>
              <span className="text-neutral-500"> · {r.city ?? "kota tidak diisi"} · </span>
              <Link href={`/platform-admin/outlets/${r.outletId}`} className="text-cyan-300 hover:underline">{r.outletName}</Link>
              {!r.showOutlet && <span className="text-amber-300"> (nama outlet disembunyikan)</span>}
            </div>
            <Badge status={STATUS[r.status].badge}>{STATUS[r.status].label}</Badge>
          </div>
          <p className="text-base leading-relaxed text-neutral-200">&ldquo;{r.text}&rdquo;</p>
          <p className="text-xs text-neutral-500">
            Izin diberikan {date(r.consentAt)} · terdaftar {date(r.customerSince)} · {r.facts.sessions.toLocaleString("id-ID")} sesi · {r.facts.paying ? "pelanggan bayar" : "belum pernah bayar"}
          </p>
          {r.adminNote && <p className="text-sm text-amber-300">Catatan: {r.adminNote}</p>}
          {r.blocker && r.status !== "published" && <p className="text-sm text-rose-400">{r.blocker}</p>}
          <div className="flex gap-2">
            {r.status !== "published" && <Button disabled={!!r.blocker || busy === r.outletId} onClick={() => review(r, "publish")}>Setujui & tayangkan</Button>}
            {r.status !== "rejected" && <Button variant="secondary" disabled={busy === r.outletId} onClick={() => review(r, "reject")}>{r.status === "published" ? "Turunkan" : "Tolak"}</Button>}
          </div>
        </Card>
      ))}
    </div>
  );
}
