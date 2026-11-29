"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { fetchJsonObject } from "@/lib/api/fetch-json";

interface Row {
  key: string;
  count: number;
}
interface Data {
  config: { enabled: boolean; googleTagId: string; adsId: string; conversion: string };
  days: number;
  total: number;
  fromAds: number;
  consent: number;
  mobile: number;
  daily: { day: string; total: number; fromAds: number }[];
  pages: Row[];
  sources: Row[];
  campaigns: Row[];
}

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

function TopList({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card>
      <h2 className="gm-heading font-semibold mb-3">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-neutral-500">{empty}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.key}>
              <div className="flex justify-between gap-3 text-xs mb-1">
                <span className="text-neutral-300 truncate">{r.key}</span>
                <span className="text-neutral-200 font-medium shrink-0">{r.count}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/**
 * Konversi kunjungan situs nexbill.id (Google Ads). Hanya halaman pemasaran — kunjungan ke halaman
 * outlet/merchant (booking, lobi, struk, TV) dan aplikasi tidak pernah dihitung. Angka di sini
 * dicatat NEXBILL sendiri saat konversi dikirim; angka di Google Ads bisa sedikit berbeda (blokir
 * iklan, model Consent Mode, atribusi klik).
 */
export default function PlatformGoogleAdsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    let alive = true;
    fetchJsonObject<Data>(`/api/platform-admin/google-ads?days=${days}`).then((d) => {
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [days]);
  const maxDay = Math.max(1, ...(data?.daily ?? []).map((d) => d.total));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="gm-display text-2xl font-bold text-amber-300">Google Ads — Konversi Kunjungan</h1>
          <p className="text-sm text-neutral-500 mt-1">
            Kunjungan ke situs pemasaran nexbill.id yang dikirim sebagai konversi Google Ads (sekali per sesi browser). Halaman milik outlet/merchant dan aplikasi tidak dihitung.
          </p>
        </div>
        <div className="flex gap-1">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1.5 text-xs ${days === d ? "bg-amber-500/20 text-amber-200 border border-amber-400/40" : "bg-white/5 text-neutral-400 border border-white/10"}`}
            >
              {d} hari
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-[11px] uppercase text-neutral-500">Konversi Kunjungan</div>
          <div className="gm-display text-xl font-bold text-amber-300 mt-1">{data ? data.total.toLocaleString("id-ID") : "—"}</div>
        </Card>
        <Card>
          <div className="text-[11px] uppercase text-neutral-500">Dari Klik Iklan Google</div>
          <div className="gm-display text-xl font-bold text-emerald-300 mt-1">{data ? data.fromAds.toLocaleString("id-ID") : "—"}</div>
          <div className="text-xs text-neutral-500 mt-0.5">{data ? pct(data.fromAds, data.total) : ""}</div>
        </Card>
        <Card>
          <div className="text-[11px] uppercase text-neutral-500">Menerima Cookie</div>
          <div className="gm-display text-xl font-bold text-cyan-300 mt-1">{data ? pct(data.consent, data.total) : "—"}</div>
          <div className="text-xs text-neutral-500 mt-0.5">Sisanya dihitung Google lewat pemodelan Consent Mode</div>
        </Card>
        <Card>
          <div className="text-[11px] uppercase text-neutral-500">Dari HP</div>
          <div className="gm-display text-xl font-bold text-fuchsia-300 mt-1">{data ? pct(data.mobile, data.total) : "—"}</div>
        </Card>
      </div>

      <Card>
        <h2 className="gm-heading font-semibold mb-3">Kunjungan per Hari (WIB)</h2>
        {!data ? (
          <p className="text-sm text-neutral-500">Memuat...</p>
        ) : data.daily.length === 0 ? (
          <p className="text-sm text-neutral-500">Belum ada kunjungan tercatat pada periode ini.</p>
        ) : (
          <div className="space-y-1.5">
            {data.daily.map((d) => (
              <div key={d.day} className="grid grid-cols-[6rem_1fr_5rem] items-center gap-3 text-xs">
                <span className="text-neutral-400">{d.day}</span>
                <div className="h-2 rounded-full bg-white/5 overflow-hidden flex">
                  <div className="h-full bg-emerald-400" style={{ width: `${(d.fromAds / maxDay) * 100}%` }} />
                  <div className="h-full bg-amber-400/70" style={{ width: `${((d.total - d.fromAds) / maxDay) * 100}%` }} />
                </div>
                <span className="text-right text-neutral-200">
                  {d.total} <span className="text-emerald-300">({d.fromAds} iklan)</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <TopList title="Sumber Kunjungan" rows={data?.sources ?? []} empty="Belum ada data." />
        <TopList title="Halaman Pertama Dikunjungi" rows={data?.pages ?? []} empty="Belum ada data." />
        <TopList title="Kampanye (utm_campaign)" rows={data?.campaigns ?? []} empty="Belum ada kampanye ber-UTM." />
      </div>

      {data && (
        <Card>
          <h2 className="gm-heading font-semibold mb-2">Pemasangan Tag</h2>
          <div className="grid gap-1 text-xs text-neutral-400">
            <div>
              Status: <span className={data.config.enabled ? "text-emerald-300" : "text-rose-300"}>{data.config.enabled ? "Aktif di nexbill.id" : "Nonaktif"}</span>
            </div>
            <div>
              Google tag: <span className="font-mono text-neutral-200">{data.config.googleTagId}</span> · Akun Google Ads: <span className="font-mono text-neutral-200">{data.config.adsId}</span>
            </div>
            <div>
              Aksi konversi: <span className="font-mono text-neutral-200">{data.config.conversion}</span> (nilai Rp1 per kunjungan)
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
