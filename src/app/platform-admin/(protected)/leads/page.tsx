"use client";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { clsx } from "clsx";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { fetchJsonArray, fetchJsonObject } from "@/lib/api/fetch-json";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import {
  LEAD_ACTIVITY_LABEL,
  LEAD_BASE,
  LEAD_CLOSED_STATUSES,
  LEAD_FUNNEL,
  LEAD_LOST_STATUSES,
  LEAD_PRIORITIES,
  LEAD_PRIORITY_LABEL,
  LEAD_STATUSES,
  LEAD_STATUS_LABEL,
  LEAD_TEMPERATURES,
  LEAD_TEMPERATURE_LABEL,
  distanceKm,
  type LeadActivityType,
  type LeadPriority,
  type LeadStatus,
  type LeadTemperature,
  type PlaceResult,
} from "@/lib/leads/constants";
import { leadWaNumber } from "@/lib/leads/wa-template";
import { scoreLead, SCORE_BAND_LABEL, type LeadScore, type ScoreBand } from "@/lib/leads/lead-score";
import { WaComposer, WaTemplatesTab } from "./wa-templates";
import { BOT_OFF_TAG, BOT_ON_TAG, botSwitchedOff, MARKETING_BOT_NAME } from "@/lib/leads/wa-marketing-rules";

const inputCls = "w-full rounded-lg bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm";

const STATUS_COLOR: Record<LeadStatus, string> = {
  baru: "text-sky-300 border-sky-400/30 bg-sky-500/10",
  dihubungi: "text-cyan-300 border-cyan-400/30 bg-cyan-500/10",
  follow_up: "text-amber-300 border-amber-400/30 bg-amber-500/10",
  demo: "text-violet-300 border-violet-400/30 bg-violet-500/10",
  trial: "text-fuchsia-300 border-fuchsia-400/30 bg-fuchsia-500/10",
  closing: "text-emerald-300 border-emerald-400/30 bg-emerald-500/10",
  tidak_tertarik: "text-neutral-400 border-white/10 bg-white/5",
  tutup: "text-rose-300/80 border-rose-400/20 bg-rose-500/5 line-through decoration-rose-400/40",
};

const PRIORITY_COLOR: Record<LeadPriority, string> = {
  A: "text-amber-300 border-amber-400/40 bg-amber-500/15",
  B: "text-sky-300 border-sky-400/30 bg-sky-500/10",
  C: "text-neutral-400 border-white/10 bg-white/5",
};

const TEMPERATURE_COLOR: Record<LeadTemperature, string> = {
  hot: "text-rose-300 border-rose-400/40 bg-rose-500/15",
  warm: "text-amber-300 border-amber-400/30 bg-amber-500/10",
  cold: "text-slate-300 border-slate-400/30 bg-slate-500/10",
};

type SortKey = "skor" | "terbaru" | "prioritas" | "jarak" | "ulasan";
const SORT_LABEL: Record<SortKey, string> = {
  skor: "Skor (tertinggi dulu)",
  terbaru: "Terakhir diubah",
  prioritas: "Prioritas (A dulu)",
  jarak: `Jarak dari ${LEAD_BASE.name} (rute kunjungan)`,
  ulasan: "Jumlah ulasan",
};

// Pesan WA sekarang disusun dari Template WA per tahap (tab "Template WA", lihat ./wa-templates.tsx).

interface Lead {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  waNumber: string | null;
  website: string | null;
  mapsUrl: string | null;
  rating: number | null;
  reviewCount: number | null;
  lat: number | null;
  lng: number | null;
  contactName: string | null;
  priority: LeadPriority | null;
  temperature: LeadTemperature | null;
  area: string | null;
  currentBilling: string | null;
  unitCount: number | null;
  painPoints: string | null;
  acquisitionAngle: string | null;
  nextAction: string | null;
  status: LeadStatus;
  nextFollowUpDate: string | null;
  lastContactedAt: string | null;
  notes: string | null;
  source: "google_maps" | "manual" | "whatsapp" | "website";
  searchQuery: string | null;
  convertedOutletId: string | null;
  /** Status usaha dari Google Maps: OPERATIONAL / CLOSED_TEMPORARILY / CLOSED_PERMANENTLY. */
  businessStatus: string | null;
  updatedAt?: string;
  /** Balasan WA dari lead ke nomor bot CRM yang belum dibuka admin (migrasi 0026). */
  inboundUnread?: boolean;
  lastInboundAt?: string | null;
  createdAt: string;
}

interface WaQueueItem {
  id: string;
  status: "pending" | "sending" | "failed";
  templateTitle: string | null;
  body: string;
  error: string | null;
  createdAt: string;
}

interface Activity {
  id: string;
  type: LeadActivityType;
  content: string;
  createdByName: string | null;
  createdAt: string;
}

interface ListData {
  leads: Lead[];
  counts: Record<LeadStatus, number>;
  dueCount: number;
  /** Lead yang ditandai Google "tutup permanen" tapi di CRM belum berstatus Tutup / Tidak Ada. */
  googleClosedCount?: number;
  cities: string[];
  areas: string[];
}

/** Label status usaha dari Google Maps (kolom business_status) — hanya bila bukan "buka". */
function googleStatusLabel(s: string | null | undefined): string | null {
  if (s === "CLOSED_PERMANENTLY") return "Google: tutup permanen";
  if (s === "CLOSED_TEMPORARILY") return "Google: tutup sementara";
  return null;
}

type SearchResult = PlaceResult & { existingLeadId: string | null };

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Gagal (${res.status})`);
  return data;
}

function PriorityBadge({ priority }: { priority: LeadPriority | null }) {
  if (!priority) return <span className="inline-grid place-items-center w-6 h-6 rounded-md border border-dashed border-white/15 text-[11px] text-neutral-600" title="Prioritas belum dinilai">?</span>;
  return <span className={clsx("inline-grid place-items-center w-6 h-6 rounded-md border text-xs font-bold", PRIORITY_COLOR[priority])} title={LEAD_PRIORITY_LABEL[priority]}>{priority}</span>;
}

const SCORE_COLOR: Record<ScoreBand, string> = {
  tinggi: "text-emerald-300 border-emerald-400/40 bg-emerald-500/15",
  sedang: "text-amber-300 border-amber-400/40 bg-amber-500/10",
  rendah: "text-neutral-300 border-white/15 bg-white/5",
  selesai: "text-neutral-500 border-white/10 bg-transparent",
};
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function ScoreBadge({ score }: { score: LeadScore }) {
  const why = score.reasons.map((r) => (r.points ? `${signed(r.points)} ${r.label}` : r.label)).join("\n") || "Belum ada data untuk dinilai";
  return (
    <span title={`${SCORE_BAND_LABEL[score.band]}\n${why}`} className={clsx("inline-block min-w-[2.25rem] rounded-md border px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums", SCORE_COLOR[score.band])}>
      {score.band === "selesai" ? "—" : score.score}
    </span>
  );
}

/** Rincian skor di detail lead — poin & alasannya. */
function ScoreBreakdown({ lead }: { lead: Lead }) {
  const s = scoreLead(lead, Date.now());
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      <ScoreBadge score={s} />
      <span className="text-neutral-300">{SCORE_BAND_LABEL[s.band]}</span>
      {s.reasons.map((r) => (
        <span key={r.label} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-neutral-400">
          {r.label}
          {r.points !== 0 && <span className={r.points > 0 ? "text-emerald-300" : "text-rose-300"}> {signed(r.points)}</span>}
        </span>
      ))}
      {s.reasons.length === 0 && <span className="text-neutral-500">Belum ada data untuk dinilai. Isi suhu, jumlah unit, atau kendala.</span>}
    </div>
  );
}

function TemperaturePill({ temperature }: { temperature: LeadTemperature | null }) {
  if (!temperature) return null;
  return <span className={clsx("inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide", TEMPERATURE_COLOR[temperature])}>{LEAD_TEMPERATURE_LABEL[temperature]}</span>;
}

function StatusPill({ status }: { status: LeadStatus }) {
  return <span className={clsx("inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", STATUS_COLOR[status])}>{LEAD_STATUS_LABEL[status]}</span>;
}

// useSearchParams (?q=nama dari halaman Knowledge Gap) butuh batas Suspense di App Router.
export default function PlatformLeadsPage() {
  return (
    <Suspense fallback={null}>
      <PlatformLeads />
    </Suspense>
  );
}

function PlatformLeads() {
  const [tab, setTab] = useState<"crm" | "templates" | "search">("crm");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="gm-display text-2xl font-bold text-amber-300">Leads & CRM</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Cari calon pelanggan NEXBILL (rental PS, warnet, game center) dari Google Maps, simpan sebagai prospek, lalu tindak lanjuti lewat pipeline: Baru → Dihubungi → Follow Up → Demo → Trial → Closing. Beri prioritas A/B/C dan suhu HOT/WARM/COLD, lalu urutkan per jarak untuk rute kunjungan.
        </p>
      </div>

      <div className="flex gap-1 sm:gap-2 border-b border-white/10 overflow-x-auto">
        {([
          ["crm", "Pipeline CRM"],
          ["templates", "Template WA"],
          ["search", "Cari di Google Maps"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={clsx("shrink-0 whitespace-nowrap px-3 sm:px-4 py-2 text-sm -mb-px border-b-2 transition", tab === key ? "border-amber-400 text-amber-300" : "border-transparent text-neutral-500 hover:text-neutral-300")}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "crm" ? <CrmTab /> : tab === "templates" ? <WaTemplatesTab /> : <SearchTab onImported={() => setTab("crm")} />}
    </div>
  );
}

/* ============================== PENCARIAN GOOGLE MAPS ============================== */

function SearchTab({ onImported }: { onImported: () => void }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [keyword, setKeyword] = useState("rental ps");
  const [location, setLocation] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [activeLocation, setActiveLocation] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchJsonObject<{ configured: boolean }>("/api/platform-admin/leads/search").then((d) => setConfigured(d?.configured ?? false));
  }, []);

  const runSearch = async (textQuery: string, pageToken?: string) => {
    setBusy(true);
    setError(null);
    try {
      const data = await send("/api/platform-admin/leads/search", "POST", { textQuery, pageToken });
      const fresh = data.results as SearchResult[];
      setResults((prev) => (pageToken ? [...prev, ...fresh] : fresh));
      setNextPageToken(data.nextPageToken);
      // Otomatis pilih hasil yang belum ada di CRM.
      setSelected((prev) => {
        const next = new Set(pageToken ? prev : []);
        for (const r of fresh) if (!r.existingLeadId) next.add(r.placeId);
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = [keyword.trim(), location.trim()].filter(Boolean).join(" di ");
    if (!q) return;
    setActiveQuery(q);
    setActiveLocation(location.trim());
    runSearch(q);
  };

  const toggle = (placeId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(placeId)) next.delete(placeId);
      else next.add(placeId);
      return next;
    });

  const importSelected = async () => {
    const places = results.filter((r) => selected.has(r.placeId) && !r.existingLeadId);
    if (places.length === 0) return;
    setBusy(true);
    try {
      const data = await send("/api/platform-admin/leads/import", "POST", { places, searchQuery: activeQuery, area: activeLocation });
      await showAlert(`${data.inserted} prospek tersimpan ke CRM${data.skipped ? `, ${data.skipped} dilewati karena sudah ada` : ""}.`);
      onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (configured === null) return <p className="text-sm text-neutral-500">Memuat...</p>;

  if (!configured) {
    return (
      <Card className="space-y-2 text-sm text-neutral-300">
        <h2 className="gm-heading font-semibold text-amber-300">Google Maps belum tersambung</h2>
        <p>Pencarian memakai Google Places API resmi (bukan scraping), jadi butuh API key:</p>
        <ol className="list-decimal pl-5 space-y-1 text-neutral-400">
          <li>Buka <span className="font-mono text-neutral-300">console.cloud.google.com</span>, buat/pilih project, aktifkan billing.</li>
          <li>APIs &amp; Services → Library → aktifkan <b>Places API (New)</b>.</li>
          <li>Credentials → Create API key → batasi (API restrictions) hanya ke Places API (New).</li>
          <li>Isi <span className="font-mono text-neutral-300">GOOGLE_MAPS_API_KEY</span> di environment Vercel (dan <span className="font-mono">.env</span> lokal), lalu redeploy.</li>
        </ol>
        <p className="text-xs text-neutral-500">Biaya: setiap halaman hasil (maks. 20 tempat) = 1 request SKU &quot;Text Search Enterprise&quot;; ada kuota gratis bulanan dari Google, setelahnya ± US$35 per 1.000 request.</p>
      </Card>
    );
  }

  const newCount = results.filter((r) => selected.has(r.placeId) && !r.existingLeadId).length;

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
          <div className="sm:col-span-2">
            <label className="text-xs text-neutral-500">Kata kunci</label>
            <input className={inputCls} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="rental ps / game center / warnet" />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs text-neutral-500">Lokasi</label>
            <input className={inputCls} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="mis. Bekasi Timur, Kota Bandung" />
          </div>
          <Button type="submit" disabled={busy}>{busy && results.length === 0 ? "Mencari..." : "Cari"}</Button>
        </form>
        <p className="text-[11px] text-neutral-500 mt-2">Google membatasi 60 hasil per pencarian (3 halaman). Untuk kota besar, cari per kecamatan agar lebih lengkap.</p>
      </Card>

      {error && <p className="text-sm text-rose-400">{error}</p>}

      {results.length > 0 && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-neutral-400">
              {results.length} hasil untuk <span className="text-neutral-200">&quot;{activeQuery}&quot;</span> · {newCount} dipilih
            </div>
            <Button onClick={importSelected} disabled={busy || newCount === 0}>Simpan {newCount} ke CRM</Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-neutral-500 border-b border-white/10">
                  <th className="py-2 pr-2 w-8"></th>
                  <th className="py-2 pr-3">Nama</th>
                  <th className="py-2 pr-3">Kota</th>
                  <th className="py-2 pr-3">Telepon</th>
                  <th className="py-2 pr-3">Rating</th>
                  <th className="py-2">Link</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.placeId} className={clsx("border-b border-white/5 align-top", r.existingLeadId && "opacity-50")}>
                    <td className="py-2 pr-2">
                      <input type="checkbox" disabled={!!r.existingLeadId} checked={selected.has(r.placeId) && !r.existingLeadId} onChange={() => toggle(r.placeId)} />
                    </td>
                    <td className="py-2 pr-3">
                      <div className="text-neutral-100">{r.name}</div>
                      <div className="text-[11px] text-neutral-500">{r.category ?? "—"}{r.businessStatus && r.businessStatus !== "OPERATIONAL" ? ` · ${r.businessStatus === "CLOSED_PERMANENTLY" ? "Tutup permanen" : "Tutup sementara"}` : ""}</div>
                      {r.existingLeadId && <div className="text-[11px] text-amber-400">Sudah ada di CRM</div>}
                    </td>
                    <td className="py-2 pr-3 text-neutral-400">{r.city ?? "—"}</td>
                    <td className="py-2 pr-3 text-neutral-300 whitespace-nowrap">
                      {r.phone ?? "—"}
                      {r.waNumber && <div className="text-[11px] text-emerald-400">WhatsApp ✓</div>}
                    </td>
                    <td className="py-2 pr-3 text-neutral-300 whitespace-nowrap">{r.rating != null ? `★ ${r.rating} (${r.reviewCount ?? 0})` : "—"}</td>
                    <td className="py-2 whitespace-nowrap space-x-2 text-[12px]">
                      {r.mapsUrl && <a href={r.mapsUrl} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline">Maps</a>}
                      {r.website && <a href={r.website} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline">Web</a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {nextPageToken && (
            <Button variant="secondary" onClick={() => runSearch(activeQuery, nextPageToken)} disabled={busy}>
              {busy ? "Memuat..." : "Muat 20 hasil berikutnya"}
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}

/* ============================== PIPELINE CRM ============================== */

function CrmTab() {
  const [data, setData] = useState<ListData | null>(null);
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [city, setCity] = useState("");
  // ?q=nama — dibuka dari halaman Knowledge Gap.
  const [q, setQ] = useState(useSearchParams().get("q") ?? "");
  const [due, setDue] = useState(false);
  const [priority, setPriority] = useState<LeadPriority | "">("");
  const [temperature, setTemperature] = useState<LeadTemperature | "">("");
  const [area, setArea] = useState("");
  const [sort, setSort] = useState<SortKey>("skor");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [waLead, setWaLead] = useState<Lead | null>(null);
  const [onlyReplies, setOnlyReplies] = useState(false);

  const query = new URLSearchParams({
    ...(status && { status }),
    ...(city && { city }),
    ...(q.trim() && { q: q.trim() }),
    ...(due && { due: "1" }),
    ...(priority && { priority }),
    ...(temperature && { temperature }),
    ...(area && { area }),
  }).toString();

  const load = useCallback(() => fetchJsonObject<ListData>(`/api/platform-admin/leads?${query}`).then(setData), [query]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const changeStatus = async (lead: Lead, next: LeadStatus) => {
    try {
      await send(`/api/platform-admin/leads/${lead.id}`, "PATCH", { status: next });
      await load();
    } catch (e) {
      showAlert(e instanceof Error ? e.message : String(e));
    }
  };

  const [marking, setMarking] = useState(false);
  const markGoogleClosed = async () => {
    const n = data?.googleClosedCount ?? 0;
    if (!n) return;
    if (!(await showConfirm(`Pindahkan ${n} prospek yang menurut Google Maps sudah tutup permanen ke daftar "Tutup / Tidak Ada"? Pesan WA yang masih antre untuk mereka dibatalkan. Status bisa dikembalikan kapan saja.`))) return;
    setMarking(true);
    try {
      const r = await send(`/api/platform-admin/leads/mark-closed`, "POST", {});
      const res = r as { marked?: number; waCancelled?: number } | null;
      await load();
      await showAlert(`${res?.marked ?? 0} prospek dipindah ke "Tutup / Tidak Ada"${res?.waCancelled ? `, ${res.waCancelled} pesan WA antre dibatalkan` : ""}.`);
    } catch (e) {
      showAlert(e instanceof Error ? e.message : String(e));
    } finally {
      setMarking(false);
    }
  };

  // "Semua" = prospek aktif; usaha yang tutup/tidak ada punya daftar sendiri.
  const total = data ? LEAD_STATUSES.filter((s) => s !== "tutup").reduce((a, s) => a + (data.counts[s] ?? 0), 0) : 0;
  const closedView = status === "tutup";
  const todayStr = today();

  // Server orders by updatedAt; the other orders are applied here (the list is a few hundred rows at most).
  const leads = useMemo(() => {
    const rows = (data?.leads ?? []).map((l) => ({ ...l, distance: distanceKm(l.lat, l.lng), score: scoreLead(l, Date.now()) }));
    const rank = (p: LeadPriority | null) => (p ? LEAD_PRIORITIES.indexOf(p) : LEAD_PRIORITIES.length);
    if (sort === "skor") rows.sort((a, b) => b.score.score - a.score.score || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    else if (sort === "prioritas") rows.sort((a, b) => rank(a.priority) - rank(b.priority) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0));
    else if (sort === "jarak") rows.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    else if (sort === "ulasan") rows.sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0));
    return onlyReplies ? rows.filter((l) => l.inboundUnread) : rows;
  }, [data, sort, onlyReplies]);
  // Dihitung dari daftar yang sedang dimuat (sesuai filter aktif lainnya).
  const replyCount = (data?.leads ?? []).filter((l) => l.inboundUnread).length;

  // Funnel: how many leads reached each stage (at it or beyond), and the share that got past the previous one.
  const funnel = useMemo(() => {
    if (!data) return [];
    return LEAD_FUNNEL.map((s, i) => {
      const reached = LEAD_FUNNEL.slice(i).reduce((sum, st) => sum + data.counts[st], 0);
      const prev = i === 0 ? null : LEAD_FUNNEL.slice(i - 1).reduce((sum, st) => sum + data.counts[st], 0);
      return { status: s, reached, rate: prev ? Math.round((reached / prev) * 100) : null };
    });
  }, [data]);

  return (
    <div className="space-y-4">
      {data && (
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
          <button onClick={() => { setStatus(""); setDue(false); }} className={clsx("rounded-xl border p-3 text-left transition", !status && !due ? "border-amber-400/50 bg-amber-500/10" : "border-white/10 bg-white/[0.02] hover:bg-white/5")}>
            <div className="text-[10px] uppercase tracking-wide text-neutral-500">Semua aktif</div>
            <div className="text-xl font-bold text-neutral-100">{total}</div>
          </button>
          {LEAD_STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => { setStatus(s); setDue(false); }}
              title={s === "tutup" ? "Usaha yang sudah tutup, tidak ditemukan, atau nomornya mati — tidak ikut dihubungi" : undefined}
              className={clsx(
                "rounded-xl border p-3 text-left transition",
                status === s ? "border-amber-400/50 bg-amber-500/10" : s === "tutup" ? "border-rose-400/20 bg-rose-500/[0.04] hover:bg-rose-500/10" : "border-white/10 bg-white/[0.02] hover:bg-white/5"
              )}
            >
              <div className={clsx("text-[10px] uppercase tracking-wide truncate", s === "tutup" ? "text-rose-300/80" : "text-neutral-500")}>{LEAD_STATUS_LABEL[s].replace(" (Jadi Pelanggan)", "")}</div>
              <div className="text-xl font-bold text-neutral-100">{data.counts[s] ?? 0}</div>
            </button>
          ))}
        </div>
      )}

      {data && (closedView || (data.googleClosedCount ?? 0) > 0) && (
        <div className="rounded-xl border border-rose-400/20 bg-rose-500/[0.05] p-3 text-sm flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px] text-neutral-300">
            {closedView ? (
              <>
                <span className="font-semibold text-rose-200">Daftar usaha tutup / tidak ada lagi ({data.counts.tutup ?? 0}).</span>{" "}
                Tidak tampil di daftar aktif, tidak masuk Jatuh Tempo Follow Up, dan tidak bisa dikirimi WA. Bila ternyata masih buka, ganti statusnya — prospek kembali ke daftar aktif.
              </>
            ) : (
              <>
                <span className="font-semibold text-rose-200">{data.googleClosedCount} prospek</span> ditandai Google Maps &quot;tutup permanen&quot; tapi masih ada di daftar aktif.
              </>
            )}
          </div>
          {(data.googleClosedCount ?? 0) > 0 && (
            <Button variant="secondary" onClick={markGoogleClosed} disabled={marking}>
              {marking ? "Memindahkan..." : `Pindahkan ${data.googleClosedCount} ke Tutup / Tidak Ada`}
            </Button>
          )}
        </div>
      )}

      {data && total > 0 && (
        <div className="overflow-x-auto">
          <div className="flex items-stretch gap-1 min-w-max text-[11px]">
            <div className="pr-2 self-center text-neutral-500 uppercase tracking-wide">Konversi</div>
            {funnel.map((f, i) => (
              <div key={f.status} className="flex items-center gap-1">
                {i > 0 && <span className="text-neutral-600">→</span>}
                <div className="rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                  <div className="text-neutral-500">{LEAD_STATUS_LABEL[f.status].replace(" (Jadi Pelanggan)", "")}</div>
                  <div className="text-neutral-100 font-semibold tabular-nums">
                    {f.reached}
                    {f.rate != null && <span className={clsx("ml-1.5 font-normal", f.rate >= 50 ? "text-emerald-400" : f.rate >= 20 ? "text-amber-300" : "text-rose-300")}>{f.rate}%</span>}
                  </div>
                </div>
              </div>
            ))}
            <div className="pl-2 self-center text-neutral-500">
              {LEAD_LOST_STATUSES.map((s) => `${LEAD_STATUS_LABEL[s]}: ${data.counts[s] ?? 0}`).join(" · ")}
            </div>
          </div>
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[180px]">
            <label className="text-xs text-neutral-500">Cari</label>
            <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="nama, alamat, telepon, kontak" />
          </div>
          <div className="w-44">
            <label className="text-xs text-neutral-500">Kota</label>
            <select className={inputCls} value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">Semua kota</option>
              {data?.cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="w-32">
            <label className="text-xs text-neutral-500">Prioritas</label>
            <select className={inputCls} value={priority} onChange={(e) => setPriority(e.target.value as LeadPriority | "")}>
              <option value="">Semua</option>
              {LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div className="w-32">
            <label className="text-xs text-neutral-500">Suhu</label>
            <select className={inputCls} value={temperature} onChange={(e) => setTemperature(e.target.value as LeadTemperature | "")}>
              <option value="">Semua</option>
              {LEAD_TEMPERATURES.map((t) => <option key={t} value={t}>{LEAD_TEMPERATURE_LABEL[t]}</option>)}
            </select>
          </div>
          {!!data?.areas.length && (
            <div className="w-48">
              <label className="text-xs text-neutral-500">Area</label>
              <select className={inputCls} value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">Semua area</option>
                {data.areas.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          )}
          <div className="w-56">
            <label className="text-xs text-neutral-500">Urutkan</label>
            <select className={inputCls} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
            </select>
          </div>
          <Button variant={due ? "primary" : "secondary"} onClick={() => { setDue(!due); setStatus(""); }}>
            Jatuh Tempo Follow Up{data ? ` (${data.dueCount})` : ""}
          </Button>
          {(replyCount > 0 || onlyReplies) && (
            <Button variant={onlyReplies ? "primary" : "secondary"} onClick={() => setOnlyReplies(!onlyReplies)} title="Lead yang membalas WhatsApp bot dan belum dibuka">
              Balasan WA Baru ({replyCount})
            </Button>
          )}
          <a href={`/api/platform-admin/leads/export?${query}`} className="rounded-lg px-3 py-2 text-sm font-medium bg-white/5 border border-white/10 text-neutral-100 hover:bg-white/10">Export Excel</a>
          <Button variant="secondary" onClick={() => setShowAdd(true)}>+ Lead Manual</Button>
        </div>
      </Card>

      <Card>
        {!data ? (
          <p className="text-sm text-neutral-500">Memuat...</p>
        ) : leads.length === 0 ? (
          <p className="text-sm text-neutral-500">
            {closedView
              ? "Belum ada usaha yang ditandai Tutup / Tidak Ada. Ganti status prospek ke \"Tutup / Tidak Ada\" bila usahanya sudah tidak ada saat dikunjungi atau nomornya mati."
              : total === 0
                ? "Belum ada prospek. Mulai dari tab \"Cari di Google Maps\" atau tambah lead manual."
                : "Tidak ada prospek yang cocok dengan filter."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-neutral-500 border-b border-white/10">
                  <th className="py-2 pr-2 w-8" title="Prioritas">Pr.</th>
                  <th className="py-2 pr-2 w-14" title="Skor 0–100: niat, keaktifan, jumlah unit, dan kebutuhan">Skor</th>
                  <th className="py-2 pr-3">Usaha</th>
                  <th className="py-2 pr-3">Area / Kota</th>
                  <th className="py-2 pr-3 text-right">Jarak</th>
                  <th className="py-2 pr-3">Kontak</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Follow Up</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => {
                  const overdue = !!l.nextFollowUpDate && l.nextFollowUpDate <= todayStr && !LEAD_CLOSED_STATUSES.includes(l.status);
                  return (
                    <tr key={l.id} className={clsx("border-b border-white/5 align-top hover:bg-white/[0.02]", l.status === "tutup" && "opacity-60")}>
                      <td className="py-2 pr-2"><PriorityBadge priority={l.priority} /></td>
                      <td className="py-2 pr-2"><ScoreBadge score={l.score} /></td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <button onClick={() => setOpenId(l.id)} className="text-left text-neutral-100 hover:text-amber-300">{l.name}</button>
                          <TemperaturePill temperature={l.temperature} />
                          {l.inboundUnread && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 whitespace-nowrap"
                              title={l.lastInboundAt ? `Balasan WA masuk ${fmtDateTime(l.lastInboundAt)}` : "Balasan WA baru"}
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> Balasan baru
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {l.source === "whatsapp" && <span className="text-emerald-300">Chat WA masuk · </span>}
                          {l.source === "website" && <span className="text-cyan-300">Daftar di website · </span>}
                          {l.category ?? (l.source === "manual" ? "Input manual" : "—")}
                          {l.rating != null && ` · ★ ${l.rating} (${l.reviewCount ?? 0})`}
                          {l.currentBilling && ` · billing: ${l.currentBilling}`}
                          {googleStatusLabel(l.businessStatus) && <span className="text-rose-300/80"> · {googleStatusLabel(l.businessStatus)}</span>}
                          {l.status === "tutup" && l.updatedAt && <span> · diperbarui {fmtDateTime(l.updatedAt)}</span>}
                        </div>
                        {l.nextAction && <div className="text-[11px] text-cyan-300/80">→ {l.nextAction}</div>}
                      </td>
                      <td className="py-2 pr-3 text-neutral-400">
                        {l.area ?? l.city ?? "—"}
                        {l.area && l.city && <div className="text-[11px] text-neutral-600">{l.city}</div>}
                      </td>
                      <td className="py-2 pr-3 text-right text-neutral-400 tabular-nums whitespace-nowrap">{l.distance != null ? `${l.distance} km` : "—"}</td>
                      <td className="py-2 pr-3 text-neutral-300 whitespace-nowrap">
                        {l.contactName && <div className="text-[11px] text-neutral-400">{l.contactName}</div>}
                        {l.phone ?? "—"}
                      </td>
                      <td className="py-2 pr-3">
                        <select value={l.status} onChange={(e) => changeStatus(l, e.target.value as LeadStatus)} className="rounded-md bg-neutral-900 border border-neutral-700 px-2 py-1 text-xs">
                          {LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}
                        </select>
                      </td>
                      <td className={clsx("py-2 pr-3 whitespace-nowrap", overdue ? "text-rose-300 font-medium" : "text-neutral-400")}>
                        {l.nextFollowUpDate ?? "—"}
                        {overdue && <div className="text-[10px]">jatuh tempo</div>}
                      </td>
                      <td className="py-2 whitespace-nowrap space-x-2 text-[12px]">
                        {l.status !== "tutup" && leadWaNumber(l.waNumber, l.phone) && (
                          <button onClick={() => setWaLead(l)} className="text-emerald-400 hover:underline" title="Kirim WA dengan template sesuai tahap">WA</button>
                        )}
                        {l.mapsUrl && <a href={l.mapsUrl} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline">Maps</a>}
                        <button onClick={() => setOpenId(l.id)} className="text-amber-300 hover:underline">Detail</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {waLead && (
        <WaComposer
          leadId={waLead.id}
          status={waLead.status}
          waNumber={leadWaNumber(waLead.waNumber, waLead.phone)}
          lead={waLead}
          onClose={() => setWaLead(null)}
          onSent={load}
        />
      )}
      {openId && <LeadDetail id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
      {showAdd && <AddLeadModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
    </div>
  );
}

/* ============================== DETAIL LEAD ============================== */

function LeadDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [outlets, setOutlets] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [act, setAct] = useState<{ type: LeadActivityType; content: string; nextFollowUpDate: string }>({ type: "whatsapp", content: "", nextFollowUpDate: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const [waQueue, setWaQueue] = useState<WaQueueItem[]>([]);

  function apply(d: { lead: Lead; activities: Activity[]; waQueue?: WaQueueItem[] } | null) {
    if (!d) return;
    setLead(d.lead);
    setActivities(d.activities);
    setWaQueue(d.waQueue ?? []);
    // Membuka detail = balasan WA dari lead dianggap sudah dibaca.
    if (d.lead.inboundUnread) {
      void fetch(`/api/platform-admin/leads/${d.lead.id}/read`, { method: "POST" }).then(() => onChanged());
    }
    setForm({
      name: d.lead.name,
      contactName: d.lead.contactName ?? "",
      phone: d.lead.phone ?? "",
      city: d.lead.city ?? "",
      address: d.lead.address ?? "",
      status: d.lead.status,
      nextFollowUpDate: d.lead.nextFollowUpDate ?? "",
      notes: d.lead.notes ?? "",
      convertedOutletId: d.lead.convertedOutletId ?? "",
      priority: d.lead.priority ?? "",
      temperature: d.lead.temperature ?? "",
      area: d.lead.area ?? "",
      currentBilling: d.lead.currentBilling ?? "",
      unitCount: d.lead.unitCount != null ? String(d.lead.unitCount) : "",
      painPoints: d.lead.painPoints ?? "",
      acquisitionAngle: d.lead.acquisitionAngle ?? "",
      nextAction: d.lead.nextAction ?? "",
    });
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => fetchJsonObject<{ lead: Lead; activities: Activity[]; waQueue?: WaQueueItem[] }>(`/api/platform-admin/leads/${id}`).then(apply), [id]);

  const waQueueAction = async (qid: string, action: "retry" | "cancel") => {
    try {
      await send(`/api/platform-admin/wa-bot/outbox/${qid}`, "POST", { action });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    load();
    fetchJsonArray<{ id: string; name: string }>("/api/platform-admin/outlets").then(setOutlets);
  }, [load]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await send(`/api/platform-admin/leads/${id}`, "PATCH", form);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const logActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!act.content.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await send(`/api/platform-admin/leads/${id}/activities`, "POST", {
        type: act.type,
        content: act.content,
        ...(act.nextFollowUpDate && { nextFollowUpDate: act.nextFollowUpDate }),
      });
      setAct({ ...act, content: "", nextFollowUpDate: "" });
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Saklar bot marketing per lead = catatan bertanda #bot-off / #bot-on (tanpa kolom DB baru). */
  const setBot = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await send(`/api/platform-admin/leads/${id}/activities`, "POST", {
        type: "catatan",
        content: on ? `Bot marketing dinyalakan lagi ${BOT_ON_TAG}` : `Bot marketing dimatikan — admin menangani sendiri ${BOT_OFF_TAG}`,
      });
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await showConfirm(`Hapus prospek "${lead?.name}" beserta seluruh riwayat aktivitasnya?`, { tone: "danger" }))) return;
    await send(`/api/platform-admin/leads/${id}`, "DELETE");
    onChanged();
    onClose();
  };

  const field = (key: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="text-xs text-neutral-500">{label}</label>
      <input className={inputCls} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <Card className="p-5 space-y-5">
          {!lead ? (
            <p className="text-sm text-neutral-500">Memuat detail...</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-semibold text-neutral-100">{lead.name}</div>
                  <div className="text-xs text-neutral-500">
                    {lead.category ?? "—"}
                    {lead.rating != null && ` · ★ ${lead.rating} (${lead.reviewCount ?? 0} ulasan)`}
                    {" · "}
                    {lead.source === "google_maps" ? `Google Maps: "${lead.searchQuery ?? "-"}"` : lead.source === "whatsapp" ? "Chat WhatsApp masuk (bot marketing)" : lead.source === "website" ? "Daftar di website" : "Input manual"}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[12px]">
                    {(lead.waNumber || lead.phone) && (
                      <button type="button" onClick={() => setComposer(true)} className="text-emerald-400 hover:underline">
                        Kirim WhatsApp (Template)
                      </button>
                    )}
                    {lead.phone && <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="text-cyan-400 hover:underline">Telepon</a>}
                    {lead.mapsUrl && <a href={lead.mapsUrl} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline">Google Maps</a>}
                    {lead.website && <a href={lead.website} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline">Website</a>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={lead.status} />
                  <Button variant="ghost" onClick={onClose}>Tutup</Button>
                </div>
              </div>

              <ScoreBreakdown lead={lead} />

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {field("name", "Nama Usaha")}
                {field("contactName", "Nama Pemilik / Kontak")}
                {field("phone", "Telepon")}
                {field("city", "Kota")}
                <div className="sm:col-span-2">{field("address", "Alamat")}</div>
                <div>
                  <label className="text-xs text-neutral-500">Status</label>
                  <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    {LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}
                  </select>
                </div>
                {field("nextFollowUpDate", "Follow Up Berikutnya", { type: "date" })}
                <div>
                  <label className="text-xs text-neutral-500">Tautkan ke Outlet NEXBILL</label>
                  <select className={inputCls} value={form.convertedOutletId} onChange={(e) => setForm({ ...form, convertedOutletId: e.target.value })}>
                    <option value="">— belum jadi pelanggan —</option>
                    {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-3 border-t border-white/10 pt-3 mt-1">
                  <h3 className="gm-heading font-semibold text-sm">Kualifikasi</h3>
                  <p className="text-[11px] text-neutral-500">Kosongkan jika belum diketahui. Suhu HOT hanya kalau merchant sudah menunjukkan minat langsung.</p>
                </div>
                <div>
                  <label className="text-xs text-neutral-500">Prioritas</label>
                  <select className={inputCls} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    <option value="">— belum dinilai —</option>
                    {LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{LEAD_PRIORITY_LABEL[p]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-neutral-500">Suhu Lead</label>
                  <select className={inputCls} value={form.temperature} onChange={(e) => setForm({ ...form, temperature: e.target.value })}>
                    <option value="">— belum dinilai —</option>
                    {LEAD_TEMPERATURES.map((t) => <option key={t} value={t}>{LEAD_TEMPERATURE_LABEL[t]}</option>)}
                  </select>
                </div>
                {field("area", "Area / Klaster", { placeholder: "mis. Majalaya/Solokanjeruk" })}
                {field("currentBilling", "Billing Dipakai Sekarang", { placeholder: "mis. stopwatch, aplikasi X, belum ada" })}
                {field("unitCount", "Jumlah Unit PS", { type: "number", min: 0, inputMode: "numeric" })}
                <div className="text-[11px] text-neutral-500 self-end pb-2">
                  {(() => {
                    const km = distanceKm(lead.lat, lead.lng);
                    return km != null ? `± ${km} km dari ${LEAD_BASE.name}` : "Lokasi belum ada koordinat";
                  })()}
                </div>
                <div className="sm:col-span-3">
                  <label className="text-xs text-neutral-500">Pain Point</label>
                  <textarea className={inputCls} rows={2} value={form.painPoints} onChange={(e) => setForm({ ...form, painPoints: e.target.value })} placeholder="mis. tutup shift manual 1 jam, sering selisih kas, owner tidak bisa pantau dari rumah" />
                </div>
                <div className="sm:col-span-3">{field("acquisitionAngle", "Angle Akuisisi", { placeholder: "mis. multi-outlet dari 1 akun + laporan per cabang" })}</div>
                <div className="sm:col-span-3">{field("nextAction", "Next Action", { placeholder: "mis. kunjungi Sabtu sore, bawa demo di HP" })}</div>
                <div className="sm:col-span-3">
                  <label className="text-xs text-neutral-500">Catatan</label>
                  <textarea className={inputCls} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="mis. 6 unit PS4, masih pakai stopwatch, tertarik fitur TV otomatis" />
                </div>
                <div className="sm:col-span-3 flex justify-between">
                  <Button variant="danger" onClick={remove} disabled={busy}>Hapus Prospek</Button>
                  <Button onClick={save} disabled={busy}>{busy ? "Menyimpan..." : "Simpan Perubahan"}</Button>
                </div>
              </div>

              {waQueue.length > 0 && (
                <div className="border-t border-white/10 pt-4 space-y-2">
                  <h3 className="gm-heading font-semibold text-sm">Antrean Bot WhatsApp</h3>
                  {waQueue.map((q) => (
                    <div key={q.id} className="rounded-lg border border-white/10 px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={clsx(
                            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            q.status === "failed" ? "text-rose-300 bg-rose-500/10" : "text-sky-300 bg-sky-500/10"
                          )}
                        >
                          {q.status === "failed" ? "Gagal" : q.status === "sending" ? "Mengirim" : "Menunggu bot"}
                        </span>
                        <span className="text-xs text-neutral-400">{q.templateTitle ? `Template "${q.templateTitle}"` : "Pesan bebas"}</span>
                        <span className="flex-1" />
                        <span className="text-[11px] text-neutral-500">{fmtDateTime(q.createdAt)}</span>
                      </div>
                      <div className="mt-1 text-xs text-neutral-400 line-clamp-2 whitespace-pre-line">{q.body}</div>
                      {q.error && <div className="mt-1 text-xs text-rose-300">{q.error}</div>}
                      {q.status !== "sending" && (
                        <div className="mt-1.5 flex gap-3 text-xs">
                          {q.status === "failed" && <button className="text-amber-300 hover:underline" onClick={() => void waQueueAction(q.id, "retry")}>Kirim ulang</button>}
                          <button className="text-rose-400 hover:underline" onClick={() => void waQueueAction(q.id, "cancel")}>Batalkan</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {lead.source === "whatsapp" && (
                <BotMarketingPanel activities={activities} status={lead.status} busy={busy} onToggle={(on) => void setBot(on)} />
              )}

              <div className="border-t border-white/10 pt-4 space-y-3">
                <h3 className="gm-heading font-semibold text-sm">Catat Aktivitas Follow Up</h3>
                <form onSubmit={logActivity} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
                  <div className="sm:col-span-1">
                    <label className="text-xs text-neutral-500">Jenis</label>
                    <select className={inputCls} value={act.type} onChange={(e) => setAct({ ...act, type: e.target.value as LeadActivityType })}>
                      {(["whatsapp", "telepon", "kunjungan", "demo", "email", "catatan"] as const).map((t) => <option key={t} value={t}>{LEAD_ACTIVITY_LABEL[t]}</option>)}
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-xs text-neutral-500">Hasil / catatan</label>
                    <input className={inputCls} value={act.content} onChange={(e) => setAct({ ...act, content: e.target.value })} placeholder="mis. Sudah kirim brosur, minta dihubungi lagi minggu depan" />
                  </div>
                  <div className="sm:col-span-1">
                    <label className="text-xs text-neutral-500">Follow up lagi</label>
                    <input type="date" className={inputCls} value={act.nextFollowUpDate} onChange={(e) => setAct({ ...act, nextFollowUpDate: e.target.value })} />
                  </div>
                  <Button type="submit" disabled={busy || !act.content.trim()}>Catat</Button>
                </form>

                {activities.length === 0 ? (
                  <p className="text-sm text-neutral-500">Belum ada aktivitas.</p>
                ) : (
                  <ol className="space-y-2">
                    {activities.map((a) => (
                      <li key={a.id} className="border-l-2 border-white/10 pl-3">
                        <div className="text-[11px] text-neutral-500">
                          <span className={a.type === "status" ? "text-amber-300" : "text-cyan-300"}>{LEAD_ACTIVITY_LABEL[a.type]}</span>
                          {" · "}{fmtDateTime(a.createdAt)}{a.createdByName && ` · ${a.createdByName}`}
                        </div>
                        <div className="text-sm text-neutral-200">{a.content}</div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </>
          )}
        </Card>
      </div>
      {composer && lead && (
        <WaComposer
          leadId={lead.id}
          status={lead.status}
          waNumber={leadWaNumber(lead.waNumber, lead.phone)}
          // Pakai isian form terbaru (mis. nama kontak yang baru diketik) supaya sapaan langsung benar.
          lead={{
            name: form.name || lead.name,
            contactName: form.contactName ?? lead.contactName,
            city: form.city ?? lead.city,
            area: form.area ?? lead.area,
            unitCount: form.unitCount ? Number(form.unitCount) : lead.unitCount,
            currentBilling: form.currentBilling ?? lead.currentBilling,
            painPoints: form.painPoints ?? lead.painPoints,
          }}
          onClose={() => setComposer(false)}
          onSent={() => {
            void load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/* ============================== TAMBAH LEAD MANUAL ============================== */

function AddLeadModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: "", contactName: "", phone: "", city: "", area: "", address: "", priority: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await send("/api/platform-admin/leads", "POST", form);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const input = (key: keyof typeof form, label: string, placeholder = "") => (
    <div>
      <label className="text-xs text-neutral-500">{label}</label>
      <input className={inputCls} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={placeholder} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
        <Card className="p-5">
          <form onSubmit={submit} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="gm-heading font-semibold">Tambah Lead Manual</h2>
              <Button type="button" variant="ghost" onClick={onClose}>Tutup</Button>
            </div>
            {error && <p className="text-xs text-rose-400">{error}</p>}
            {input("name", "Nama Usaha *", "mis. Rental PS Galaxy")}
            <div className="grid grid-cols-2 gap-2">
              {input("contactName", "Nama Pemilik / Kontak")}
              {input("phone", "Telepon / WA", "08xxx")}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {input("city", "Kota")}
              {input("area", "Area / Klaster", "mis. Majalaya/Solokanjeruk")}
            </div>
            {input("address", "Alamat")}
            <div>
              <label className="text-xs text-neutral-500">Prioritas</label>
              <select className={inputCls} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="">— belum dinilai —</option>
                {LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{LEAD_PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
            {input("notes", "Catatan", "mis. kenalan dari grup FB pengusaha rental PS")}
            <Button type="submit" disabled={busy || !form.name.trim()}>{busy ? "Menyimpan..." : "Simpan"}</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

/** Status bot marketing WhatsApp untuk lead sumber "whatsapp" + saklar per lead. */
function BotMarketingPanel({ activities, status, busy, onToggle }: { activities: Activity[]; status: string; busy: boolean; onToggle: (on: boolean) => void }) {
  const off = botSwitchedOff(activities.map((a) => ({ ...a, createdBy: null })));
  const replies = activities.filter((a) => a.createdByName === MARKETING_BOT_NAME && a.type === "whatsapp").length;
  const statusOk = ["baru", "dihubungi", "follow_up"].includes(status);
  const state = off ? "Dimatikan untuk lead ini" : !statusOk ? "Diam — status sudah lanjut (ditangani admin)" : "Aktif — menjawab otomatis";
  return (
    <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-emerald-200">🤖 Bot marketing WhatsApp</div>
          <div className="text-xs text-neutral-400">
            {state} · {replies} balasan bot
          </div>
        </div>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => onToggle(off)}>
          {off ? "Nyalakan bot" : "Matikan bot untuk lead ini"}
        </Button>
      </div>
      <p className="mt-2 text-[11px] text-neutral-500">
        Bot otomatis diam 24 jam setiap kali admin membalas (dari halaman ini atau langsung dari HP nomor WhatsApp NEXBILL), dan berhenti saat status jadi Demo/Trial/Closing atau Tidak Tertarik.
      </p>
    </div>
  );
}
