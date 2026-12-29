"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { fetchJsonObject } from "@/lib/api/fetch-json";
import { showAlert } from "@/lib/ui/dialog";

interface GapRow {
  id: string;
  leadId: string;
  leadName: string;
  city: string | null;
  phone: string | null;
  status: string;
  question: string;
  createdAt: string;
}

interface GapGroup {
  question: string;
  count: number;
  latestAt: string;
  leads: { leadName: string; city: string | null }[];
}

const fmt = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Gabung pertanyaan yang sama (trim + huruf kecil) jadi satu baris + hitung berapa kali ditanya,
 * supaya gap yang paling sering muncul naik ke atas dan paling layak dilengkapi lebih dulu. */
function groupGaps(rows: GapRow[]): GapGroup[] {
  const map = new Map<string, GapGroup>();
  for (const r of rows) {
    const key = r.question.trim().toLowerCase();
    const g = map.get(key);
    if (g) {
      g.count += 1;
      if (r.createdAt > g.latestAt) g.latestAt = r.createdAt;
      if (!g.leads.some((l) => l.leadName === r.leadName)) g.leads.push({ leadName: r.leadName, city: r.city });
    } else {
      map.set(key, { question: r.question, count: 1, latestAt: r.createdAt, leads: [{ leadName: r.leadName, city: r.city }] });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || (a.latestAt < b.latestAt ? 1 : -1));
}

export default function KnowledgeGapsPage() {
  const [rows, setRows] = useState<GapRow[] | null>(null);
  // Status "memuat" diturunkan dari data (rows null = belum termuat) agar efek di bawah tidak pernah
  // memanggil setState secara sinkron — setRows baru dipanggil setelah await (asinkron).
  const loading = rows === null;

  const fetchRows = useCallback(async () => {
    const d = await fetchJsonObject("/api/platform-admin/leads/knowledge-gaps").catch(() => ({ items: [] }));
    setRows((d as { items?: GapRow[] }).items ?? []);
  }, []);
  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);
  const refresh = () => {
    setRows(null);
    void fetchRows();
  };

  const groups = useMemo(() => (rows ? groupGaps(rows) : []), [rows]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      await showAlert("Tidak bisa menyalin otomatis. Salin manual: " + text);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="gm-display text-2xl font-bold gm-gradient-title">Knowledge Gap (Bot)</h1>
        <p className="text-sm text-neutral-400 max-w-3xl mt-1">
          Pertanyaan prospek yang <strong>tidak bisa dijawab bot marketing</strong> dari fakta resmi (bot sudah mengakui &amp; meneruskan ke admin). Dikumpulkan di sini lintas lead supaya mudah ditinjau dan dilengkapi ke prompt/fakta bot. Gap yang paling sering ditanya ada di paling atas.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Card className="p-3 min-w-[9rem]">
          <div className="text-xs text-neutral-500">Total pertanyaan</div>
          <div className="text-lg font-semibold mt-1">{rows ? rows.length : "—"}</div>
        </Card>
        <Card className="p-3 min-w-[9rem]">
          <div className="text-xs text-neutral-500">Pertanyaan unik</div>
          <div className="text-lg font-semibold mt-1">{rows ? groups.length : "—"}</div>
        </Card>
        <div className="ml-auto self-center">
          <Button variant="ghost" className="text-xs" onClick={refresh}>Muat ulang</Button>
        </div>
      </div>

      <Card>
        {loading ? (
          <div className="text-sm text-neutral-500 py-6 text-center">Memuat…</div>
        ) : groups.length === 0 ? (
          <div className="text-sm text-neutral-500 py-6 text-center">Belum ada knowledge gap. Bagus — bot bisa menjawab semua pertanyaan prospek dari fakta yang ada.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500 border-b border-neutral-800">
                <th className="py-2">Pertanyaan belum terjawab</th>
                <th className="w-20 text-center">Ditanya</th>
                <th className="w-40">Terakhir</th>
                <th className="w-24">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.question} className="border-b border-neutral-900 align-top">
                  <td className="py-2">
                    <div className="text-neutral-100">{g.question}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {g.leads.slice(0, 6).map((l, i) => (
                        <Link
                          key={i}
                          href={`/platform-admin/leads?q=${encodeURIComponent(l.leadName)}`}
                          className="inline-block rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-neutral-300 hover:text-cyan-300 hover:border-cyan-400/30 transition"
                          title="Buka lead ini"
                        >
                          {l.leadName}{l.city ? ` · ${l.city}` : ""}
                        </Link>
                      ))}
                      {g.leads.length > 6 && <span className="text-[11px] text-neutral-500 self-center">+{g.leads.length - 6} lead lain</span>}
                    </div>
                  </td>
                  <td className="text-center">
                    <span className="inline-block rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">{g.count}×</span>
                  </td>
                  <td className="text-xs text-neutral-400">{fmt(g.latestAt)}</td>
                  <td>
                    <Button variant="ghost" className="text-xs" onClick={() => copy(g.question)}>Salin</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
