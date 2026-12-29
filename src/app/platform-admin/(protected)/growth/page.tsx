"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { currentMonthWib, growthChannelLabel, SPEND_CHANNELS, type SpendChannel } from "@/lib/growth/rules";
import type { GrowthData } from "@/lib/growth/service";
import { showAlert } from "@/lib/ui/dialog";

const inputCls = "w-full rounded-lg bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm text-neutral-100";
const num = (n: number) => n.toLocaleString("id-ID");
const rp = (n: number | null) => (n == null ? "—" : `Rp${num(n)}`);
const pct = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("id-ID")}%`);
/** Pertama kali asal pendaftar tersimpan (G1) — sebelum ini channel trial selalu "Belum diketahui". */
const SOURCE_SINCE = "2026-12";

/** Growth Center: dari pengunjung sampai pelanggan bayar, per sumber, per bulan pendaftaran. */
export default function GrowthPage() {
  const [thisMonth] = useState(() => currentMonthWib(Date.now()));
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<GrowthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [spend, setSpend] = useState<Partial<Record<SpendChannel, string>>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (m: string) => {
    try {
      const res = await fetch(`/api/platform-admin/growth?month=${m}`, { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `Gagal (${res.status})`);
      setData(d);
      setSpend(Object.fromEntries(Object.entries((d as GrowthData).spend).map(([k, v]) => [k, String(v)])));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load(month);
  }, [load, month]);

  const saveSpend = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/platform-admin/growth", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month, spend }) });
      if (!res.ok) await showAlert((await res.json().catch(() => ({}))).error ?? "Gagal menyimpan.");
      else await load(month);
    } finally {
      setBusy(false);
    }
  };

  const t = data?.total;
  const steps = data && t
    ? [
        { label: "Pengunjung", value: t.visitors, note: "sesi di nexbill.id" },
        { label: "Lead masuk", value: t.leads, note: `${pct(data.rates.visitorToLead)} dari pengunjung` },
        { label: "Daftar trial", value: t.trials, note: `${pct(data.rates.leadToTrial)} lead mendaftar` },
        { label: "Mulai dipakai", value: t.activated, note: `${pct(data.rates.trialToActive)} trial memulai sesi` },
        { label: "Bayar", value: t.paid, note: `${pct(data.rates.trialToPaid)} dari trial yang selesai` },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="gm-display text-2xl font-bold text-amber-300">Growth Center</h1>
          <p className="mt-1 max-w-3xl text-sm text-neutral-500">Dari pengunjung sampai pelanggan bayar. Trial dan pembayaran dihitung berdasarkan bulan usaha itu mendaftar.</p>
        </div>
        <label className="text-xs text-neutral-500">
          Bulan
          <input type="month" className={inputCls} value={month} max={thisMonth} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </label>
      </div>

      {error && <p className="text-sm text-rose-400">{error}</p>}
      {!data && !error && <p className="text-sm text-neutral-500">Memuat…</p>}

      {data && t && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {steps.map((s) => (
              <Card key={s.label} className="p-3">
                <div className="text-xs text-neutral-500">{s.label}</div>
                <div className="gm-display mt-1 text-xl font-bold text-neutral-100">{num(s.value)}</div>
                <div className="mt-0.5 text-[11px] text-neutral-500">{s.note}</div>
              </Card>
            ))}
          </div>
          {t.running > 0 && <p className="text-xs text-neutral-400">{t.running} trial masih berjalan dan belum dihitung sebagai berhasil atau gagal, jadi angka Bayar bulan ini masih bisa naik.</p>}

          <Card>
            <h2 className="gm-heading mb-3 font-semibold">Per sumber</h2>
            {data.rows.length === 0 ? (
              <p className="text-sm text-neutral-500">Belum ada data di bulan ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 text-right text-[11px] uppercase text-neutral-500">
                      <th className="py-2 pr-3 text-left">Sumber</th>
                      {["Pengunjung", "Lead", "Trial", "Dipakai", "Bayar", "Biaya iklan", "Biaya/trial", "Biaya/pelanggan"].map((h) => <th key={h} className="px-3">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.rows, { ...t, channel: "total", label: "Total" }].map((r) => (
                      <tr key={r.channel} className={`border-b border-white/5 text-right ${r.channel === "total" ? "font-semibold text-neutral-100" : "text-neutral-300"}`}>
                        <td className="py-2 pr-3 text-left">{r.label}</td>
                        <td className="px-3">{num(r.visitors)}</td>
                        <td className="px-3">{num(r.leads)}</td>
                        <td className="px-3">{num(r.trials)}</td>
                        <td className="px-3">{num(r.activated)}</td>
                        <td className="px-3 text-emerald-300">{num(r.paid)}</td>
                        <td className="px-3">{rp(r.spend)}</td>
                        <td className="px-3">{rp(r.costPerTrial)}</td>
                        <td className="px-3">{rp(r.costPerPaid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-[11px] text-neutral-500">
              Lead = chat WhatsApp masuk + pendaftar website (hasil pencarian Google Maps tidak dihitung). Sumber lead WhatsApp baru diketahui setelah ia mendaftar.
              {month <= SOURCE_SINCE && " Pendaftar sebelum pencatatan sumber aktif masuk \"Belum diketahui\"."}
            </p>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="space-y-3">
              <h2 className="gm-heading font-semibold">Biaya iklan bulan ini</h2>
              {SPEND_CHANNELS.map((c) => (
                <label key={c} className="block text-xs text-neutral-500">
                  {growthChannelLabel(c)} (Rp)
                  <input inputMode="numeric" className={inputCls} value={spend[c] ?? ""} onChange={(e) => setSpend({ ...spend, [c]: e.target.value.replace(/\D/g, "") })} placeholder="0" />
                </label>
              ))}
              <Button onClick={saveSpend} disabled={busy}>{busy ? "Menyimpan…" : "Simpan biaya"}</Button>
            </Card>
            <Card className="space-y-2 text-sm">
              <h2 className="gm-heading font-semibold">Kenapa tidak jadi</h2>
              <Row label="Trial berakhir tanpa bayar" value={data.lost.total} />
              <Row label="· belum pernah memulai sesi" value={data.lost.neverStarted} />
              <Row label="· sudah dipakai, lalu berhenti" value={data.lost.usedThenLeft} />
              <Row label="Lead menyatakan tidak tertarik" value={data.leadsDeclined} />
              <Link href="/platform-admin/knowledge-gaps" className="flex justify-between text-cyan-300 hover:underline">
                <span>Pertanyaan belum terjawab (semua waktu)</span>
                <span>{num(data.openQuestions)}</span>
              </Link>
            </Card>
            <Card className="space-y-2 text-sm">
              <h2 className="gm-heading font-semibold">Follow-up otomatis</h2>
              <Row label="Pendaftar setuju email panduan" value={data.nurture.emailConsent} />
              <Row label="Email panduan terkirim" value={data.nurture.emailsSent} />
              <Row label="Berhenti berlangganan email" value={data.nurture.emailStopped} />
              <Row label="Prospek setuju dikabari lagi" value={data.nurture.waConsent} />
              <Row label="Follow-up WhatsApp terkirim" value={data.nurture.waSent} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-3 text-neutral-400">
      <span>{label}</span>
      <span className="font-medium tabular-nums text-neutral-100">{num(value)}</span>
    </div>
  );
}
