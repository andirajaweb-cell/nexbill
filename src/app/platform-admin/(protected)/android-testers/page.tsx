"use client";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { fetchJsonArray } from "@/lib/api/fetch-json";
import { ANDROID_PACKAGE, PLAY_OPT_IN_URL } from "@/lib/android-beta";

interface TesterRow {
  email: string;
  name: string;
  outletName: string;
  status: string | null;
  trialStartedAt: string | null;
  googleAccount: boolean;
}

const STATUS_FILTERS = ["trial", "pending_payment", "active", "grace", "free_forever", "semua"] as const;

/**
 * Penguji uji tertutup aplikasi Android (lib/android-beta.ts). Salin email Owner lalu tempel di
 * Play Console › Pengujian › Pengujian tertutup › Penguji › daftar email. Bila memakai Google Group,
 * halaman ini hanya untuk memantau; pendaftar bergabung sendiri lewat /android-beta.
 */
export default function AndroidTestersPage() {
  const [rows, setRows] = useState<TesterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]>("trial");
  const [onlyGoogle, setOnlyGoogle] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchJsonArray<TesterRow>("/api/platform-admin/android-testers")
      .then(setRows)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  const shown = useMemo(
    () => rows.filter((r) => (filter === "semua" || r.status === filter) && (!onlyGoogle || r.googleAccount)),
    [rows, filter, onlyGoogle]
  );
  const emailList = shown.map((r) => r.email).join(", ");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(emailList);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Penguji Android (Google Play — uji tertutup)</h1>
        <p className="text-sm text-neutral-400 mt-1">
          Paket <span className="font-mono">{ANDROID_PACKAGE}</span>. Salin email di bawah, lalu tempel di Play Console › Pengujian tertutup › Penguji ›
          daftar email (dipisah koma). Pendaftar trial juga menerima panduan <span className="font-mono">/android-beta</span> lewat layar daftar & email.
          Link penguji: <a href={PLAY_OPT_IN_URL} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">{PLAY_OPT_IN_URL}</a>
        </p>
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-3 py-1 text-xs border ${filter === f ? "border-cyan-400 text-cyan-200 bg-cyan-500/10" : "border-neutral-700 text-neutral-400"}`}
            >
              {f}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-xs text-neutral-400">
            <input type="checkbox" checked={onlyGoogle} onChange={(e) => setOnlyGoogle(e.target.checked)} /> Hanya Gmail
          </label>
        </div>
        <textarea readOnly value={emailList} rows={4} className="w-full rounded-lg bg-neutral-900 border border-neutral-700 px-3 py-2 text-xs font-mono" />
        <div className="flex items-center gap-3">
          <Button className="text-xs" onClick={copy} disabled={shown.length === 0}>
            {copied ? "Tersalin ✓" : `Salin ${shown.length} email`}
          </Button>
          <span className="text-xs text-neutral-500">Email non-Gmail hanya bisa dipakai bila itu akun Google (mis. Google Workspace).</span>
        </div>
      </Card>

      <Card>
        {loading ? (
          <p className="text-sm text-neutral-500">Memuat…</p>
        ) : error ? (
          <p className="text-sm text-red-400">{error}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500 border-b border-neutral-800">
                <th className="py-2">Email</th><th>Owner</th><th>Outlet</th><th>Status</th><th>Mulai trial</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.email} className="border-b border-neutral-900">
                  <td className="py-2 font-mono text-xs">
                    {r.email} {!r.googleAccount && <span className="ml-1 rounded bg-amber-500/15 px-1.5 text-[10px] text-amber-300">bukan Gmail</span>}
                  </td>
                  <td>{r.name}</td>
                  <td className="text-neutral-400">{r.outletName}</td>
                  <td className="text-neutral-400">{r.status ?? "-"}</td>
                  <td className="text-neutral-500 text-xs">{r.trialStartedAt ? new Date(r.trialStartedAt).toLocaleDateString("id-ID") : "-"}</td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr><td colSpan={5} className="py-4 text-center text-neutral-500">Tidak ada data.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
