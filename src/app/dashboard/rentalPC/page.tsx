"use client";
/*
 * Modul PC Gaming / Warnet (Fase 1) — papan unit PC terpisah dari Rental PS (/dashboard/rental),
 * TAPI memakai mesin billing/sesi yang SAMA: unit = baris rental_units dengan unitKind "pc",
 * sesi = rental_sessions. Jadi F&B, booking, member, dan laporan ikut otomatis. Dipasang di menu
 * hanya bila flag PC_RENTAL_ENABLED aktif (Pengaturan › Feature Management).
 *
 * NEXBILL PC Agent (flag PC_RENTAL_LOCK_AGENT): "Cari PC" + pasangkan PC ke seat, lalu tombol Kunci /
 * Samakan / Pesan / Restart / Matikan per seat (pc-agent-controls.tsx). Mulai/jeda/lanjut/tambah/selesai
 * sesi otomatis mengunci & membuka PC lewat adapter pc_agent_relay — papan ini tidak mengirimnya sendiri.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Monitor, Plus, Play, Square, Pause, RotateCcw, Clock, Settings, Search, Layers } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { fetchJsonArray, fetchJsonObject } from "@/lib/api/fetch-json";
import { usePollingWhenVisible } from "@/lib/api/use-polling";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import { buildPcStartBody, buildPcUnitCreate, filterUnitsByKind, normalizeZone, packagesForPc, pcSpecLabel, zonesOf, type PcPackageCandidate, type PcStartChoice } from "@/lib/rental-pc/rules";
import "@/lib/i18n/dict-rental-pc";
import "@/lib/i18n/dict-pc-agent";
import { PcScanPanel, PcSeatControls, type PcSeat } from "./pc-agent-controls";
import { PcRatePanel } from "./pc-rate-panel";
import "@/lib/i18n/dict-pc-rate";

interface Unit {
  id: string;
  name: string;
  unitKind?: string | null;
  pcSpec?: string | null;
  hourlyRate: number;
  status: string;
  zone?: string | null;
  billingRoundingMinutes?: number | null;
}
interface Session {
  id: string;
  rentalUnitId: string;
  startedAt: string;
  endedAt: string | null;
  plannedMinutes: number | null;
  status: string;
  pausedAt: string | null;
  accumulatedPauseMs: number;
  extendedMinutes: number;
  customerName: string | null;
}
interface Bill {
  total?: number;
  grandTotal?: number;
}

/** Detik berjalan sesi: now − startedAt − jeda terakumulasi (mirror server). */
function elapsedSec(s: Session, now: number): number {
  const paused = s.pausedAt ? now - Date.parse(s.pausedAt) : 0;
  return Math.max(0, Math.floor((now - Date.parse(s.startedAt) - s.accumulatedPauseMs - paused) / 1000));
}
function fmtClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${pad(m)}:${pad(ss)}`;
}

export default function RentalPcPage() {
  const { t } = useDashboardLang();
  const { formatMoney } = useCurrency();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [bills, setBills] = useState<Record<string, Bill>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // NEXBILL PC Agent (flag PC_RENTAL_LOCK_AGENT): seat yang sudah dipasangkan ke PC, dan panel "Cari PC".
  const [lockEnabled, setLockEnabled] = useState(false);
  const [seats, setSeats] = useState<PcSeat[]>([]);
  const [showScan, setShowScan] = useState(false);
  // Tarif & Zona (tugas #5): panel pengaturan + filter zona di papan.
  const [showRates, setShowRates] = useState(false);
  const [happyHourEnabled, setHappyHourEnabled] = useState(false);
  const [zoneFilter, setZoneFilter] = useState("");
  // Pilihan mulai: main bebas, durasi preset, atau paket (promo rental_package untuk semua/PC).
  const [presets, setPresets] = useState<{ minutes: number; label: string; isActive?: boolean }[]>([]);
  const [packages, setPackages] = useState<PcPackageCandidate[]>([]);
  const [startPicker, setStartPicker] = useState<string | null>(null);

  // Jam dinding untuk timer semua kartu — satu interval, bukan satu per kartu.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(async () => {
    const [unitRows, sessionRows] = await Promise.all([
      fetchJsonArray<Unit>("/api/rental-units"),
      fetchJsonArray<Session>("/api/rental-sessions"),
    ]);
    const pcUnits = filterUnitsByKind(unitRows, "pc");
    setUnits(pcUnits);
    const pcIds = new Set(pcUnits.map((u) => u.id));
    const active = sessionRows.filter((s) => (s.status === "running" || s.status === "paused") && pcIds.has(s.rentalUnitId));
    setSessions(active);
    const billEntries = await Promise.all(
      active.map(async (s) => [s.id, (await fetchJsonObject<Bill>(`/api/rental-sessions/${s.id}/bill`)) ?? {}] as const)
    );
    setBills(Object.fromEntries(billEntries));
    const pcDevices = await fetchJsonObject<{ enabled: boolean; seats: PcSeat[] }>("/api/rental-pc/devices");
    setLockEnabled(!!pcDevices?.enabled);
    setSeats(pcDevices?.seats ?? []);
  }, []);

  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    fetchJsonObject<{ flags: { key: string; effectiveEnabled: boolean }[] }>("/api/feature-flags")
      .then((d) => {
        const on = !!d?.flags.find((f) => f.key === "PC_RENTAL_ENABLED")?.effectiveEnabled;
        setHappyHourEnabled(!!d?.flags.find((f) => f.key === "PC_RENTAL_HAPPY_HOUR")?.effectiveEnabled);
        setEnabled(on);
        if (on) {
          void load();
          // Durasi & paket jarang berubah — diambil sekali, bukan tiap polling.
          void fetchJsonArray<{ minutes: number; label: string; isActive?: boolean }>("/api/rental-duration-presets").then((r) => setPresets(r.filter((p) => p.isActive !== false)));
          void fetchJsonArray<PcPackageCandidate>("/api/promos").then((r) => setPackages(packagesForPc(r)));
        }
      })
      .catch(() => setEnabled(false));
  }, [load]);

  // Polling ringan saat modul aktif.
  // Berhenti saat tab tidak dilihat, langsung menyegarkan saat dibuka lagi.
  usePollingWhenVisible(load, 8000, enabled === true);

  const seatOf = useMemo(() => new Map(seats.map((s) => [s.unitId, s])), [seats]);

  const sessionOf = useMemo(() => {
    const m = new Map<string, Session>();
    for (const s of sessions) m.set(s.rentalUnitId, s);
    return m;
  }, [sessions]);

  const act = async (key: string, fn: () => Promise<Response>) => {
    setBusy(key);
    try {
      const res = await fn();
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(body.error ?? t("rentalPc.actionFailed", "Perintah gagal."));
      await load();
    } finally {
      setBusy(null);
    }
  };

  const startSession = async (u: Unit, choice: PcStartChoice) => {
    setStartPicker(null);
    await act(`start:${u.id}`, () =>
      fetch("/api/rental-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPcStartBody(u.id, choice)),
      })
    );
  };
  const stopSession = async (s: Session, u: Unit) => {
    if (!(await showConfirm(t("rentalPc.stopConfirm", "Hentikan sesi di {name} dan hitung tagihan?").replace("{name}", u.name)))) return;
    await act(`stop:${s.id}`, () => fetch(`/api/rental-sessions/${s.id}/stop`, { method: "POST" }));
  };
  const pauseResume = (s: Session) =>
    act(`pause:${s.id}`, () => fetch(`/api/rental-sessions/${s.id}/${s.status === "paused" ? "resume" : "pause"}`, { method: "POST" }));
  const extend = async (s: Session) => {
    const v = await showPrompt(t("rentalPc.extendPrompt", "Tambah berapa menit?"), { defaultValue: "30" });
    const mins = Number(v);
    if (!v || !Number.isFinite(mins) || mins <= 0) return;
    await act(`extend:${s.id}`, () =>
      fetch(`/api/rental-sessions/${s.id}/extend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ additionalMinutes: Math.round(mins) }),
      })
    );
  };

  const addUnit = async () => {
    const name = await showPrompt(t("rentalPc.addNamePrompt", "Nama unit PC (mis. PC 01):"));
    if (!name) return;
    const spec = (await showPrompt(t("rentalPc.addSpecPrompt", "Spesifikasi PC (mis. Ryzen 5 · RTX 3060 · 16GB) — opsional:"))) ?? "";
    const rateStr = await showPrompt(t("rentalPc.addRatePrompt", "Tarif per jam (angka, mis. 8000):"), { defaultValue: "8000" });
    const built = buildPcUnitCreate({ name, pcSpec: spec, hourlyRate: Number(rateStr) });
    if (!built.ok) return showAlert(built.error);
    await act("add", () =>
      fetch("/api/rental-units", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(built.value) })
    );
  };

  if (enabled === null) return <p className="p-4 text-sm text-neutral-500">{t("rentalPc.loading", "Memuat…")}</p>;

  if (!enabled) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("rentalPc.title", "PC Gaming / Warnet")} />
        <Card className="space-y-2">
          <div className="flex items-start gap-3">
            <Monitor size={20} className="mt-0.5 text-cyan-400" />
            <div>
              <p className="text-sm text-neutral-200">{t("rentalPc.disabledTitle", "Modul PC Gaming / Warnet belum aktif.")}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {t("rentalPc.disabledBody", "Aktifkan di Pengaturan › Feature Management untuk mengelola seat PC dengan timer, tarif, F&B, booking, member, dan laporan — terpisah dari papan Rental PS.")}
              </p>
              <Link href="/dashboard/settings" className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:underline">
                <Settings size={13} /> {t("rentalPc.openSettings", "Buka Pengaturan")}
              </Link>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const zones = zonesOf(units);
  const inZone = (u: Unit) => !zoneFilter || normalizeZone(u.zone) === zoneFilter;
  const available = units.filter((u) => !sessionOf.has(u.id) && u.status !== "maintenance" && inZone(u));
  const occupied = units.filter((u) => sessionOf.has(u.id) && inZone(u));
  const zoneBadge = (u: Unit) =>
    u.zone ? <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">{u.zone}</span> : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("rentalPc.title", "PC Gaming / Warnet")}
        subtitle={t("rentalPc.subtitle", "Papan seat PC — timer, tarif, dan tagihan. Memakai mesin billing yang sama dengan Rental PS, jadi F&B, booking, member, dan laporan ikut otomatis.")}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setShowRates((v) => !v)} className="text-xs">
              <Layers size={14} /> {t("pcRate.open", "Tarif & Zona")}
            </Button>
            {lockEnabled && (
              <Button variant="secondary" onClick={() => setShowScan((v) => !v)} className="text-xs">
                <Search size={14} /> {t("pcAgent.scan", "Cari PC")}
              </Button>
            )}
            <Button onClick={addUnit} disabled={busy === "add"} className="text-xs">
              <Plus size={14} /> {t("rentalPc.addUnit", "Tambah PC")}
            </Button>
          </div>
        }
      />

      {showRates && (
        <PcRatePanel
          key={units.map((u) => u.id).join(",")}
          units={units}
          happyHourEnabled={happyHourEnabled}
          onSaved={() => void load()}
          onClose={() => setShowRates(false)}
        />
      )}

      {zones.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {["", ...zones].map((z) => (
            <button
              key={z || "all"}
              type="button"
              onClick={() => setZoneFilter(z)}
              className={`rounded-full px-2.5 py-1 text-[11px] ${zoneFilter === z ? "bg-cyan-500/20 text-cyan-200" : "bg-neutral-800 text-neutral-400 hover:text-neutral-200"}`}
            >
              {z || t("pcRate.allZones", "Semua zona")}
            </button>
          ))}
        </div>
      )}

      {lockEnabled && showScan && (
        <PcScanPanel seats={units.map((u) => ({ id: u.id, name: u.name }))} onPaired={() => void load()} onClose={() => setShowScan(false)} />
      )}

      {units.length === 0 && (
        <Card className="text-sm text-neutral-400">{t("rentalPc.empty", "Belum ada unit PC. Tekan \"Tambah PC\" untuk membuat seat pertama.")}</Card>
      )}

      {occupied.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{t("rentalPc.running", "Sedang dipakai")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {occupied.map((u) => {
              const s = sessionOf.get(u.id)!;
              const sec = elapsedSec(s, now);
              const planned = (s.plannedMinutes ?? 0) + s.extendedMinutes;
              const leftSec = planned > 0 ? planned * 60 - sec : null;
              const bill = bills[s.id] ?? {};
              const total = bill.grandTotal ?? bill.total ?? 0;
              return (
                <Card key={u.id} className={`space-y-2 ${s.status === "paused" ? "border-amber-500/30" : "border-emerald-500/30"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium text-neutral-100">
                        <Monitor size={15} className="text-cyan-400" /> {u.name} {zoneBadge(u)}
                      </div>
                      <div className="truncate text-[11px] text-neutral-500">{pcSpecLabel(u.pcSpec, t("rentalPc.genericSpec", "PC gaming"))}</div>
                      {s.customerName && <div className="text-[11px] text-neutral-400">{s.customerName}</div>}
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.status === "paused" ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/15 text-emerald-300"}`}>
                      {s.status === "paused" ? t("rentalPc.paused", "DIJEDA") : t("rentalPc.active", "AKTIF")}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-2xl tabular-nums text-neutral-50">{fmtClock(sec)}</span>
                    <span className="text-sm font-semibold text-cyan-300">{formatMoney(total)}</span>
                  </div>
                  {leftSec !== null && (
                    <div className={`text-[11px] ${leftSec <= 300 ? "text-rose-400" : "text-neutral-500"}`}>
                      {leftSec >= 0
                        ? t("rentalPc.timeLeft", "Sisa {t}").replace("{t}", fmtClock(leftSec))
                        : t("rentalPc.overBy", "Lewat {t}").replace("{t}", fmtClock(-leftSec))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button variant="secondary" className="text-xs py-1" disabled={!!busy} onClick={() => pauseResume(s)}>
                      {s.status === "paused" ? <><RotateCcw size={13} /> {t("rentalPc.resume", "Lanjut")}</> : <><Pause size={13} /> {t("rentalPc.pause", "Jeda")}</>}
                    </Button>
                    <Button variant="secondary" className="text-xs py-1" disabled={!!busy} onClick={() => extend(s)}>
                      <Clock size={13} /> {t("rentalPc.extend", "Tambah")}
                    </Button>
                    <Button className="text-xs py-1" disabled={!!busy} onClick={() => stopSession(s, u)}>
                      <Square size={13} /> {t("rentalPc.stop", "Selesai")}
                    </Button>
                  </div>
                  {lockEnabled && <PcSeatControls seat={seatOf.get(u.id)} unitName={u.name} onChanged={() => void load()} />}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {available.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{t("rentalPc.availableHead", "Tersedia")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.map((u) => (
              <Card key={u.id} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium text-neutral-100">
                      <Monitor size={15} className="text-neutral-400" /> {u.name} {zoneBadge(u)}
                    </div>
                    <div className="truncate text-[11px] text-neutral-500">{pcSpecLabel(u.pcSpec, t("rentalPc.genericSpec", "PC gaming"))}</div>
                    <div className="text-[11px] text-neutral-400">{formatMoney(u.hourlyRate)}{t("rentalPc.perHour", "/jam")}</div>
                  </div>
                  <Button className="shrink-0 text-xs py-1" disabled={!!busy} onClick={() => setStartPicker(startPicker === u.id ? null : u.id)}>
                    <Play size={13} /> {t("rentalPc.start", "Mulai")}
                  </Button>
                </div>
                {startPicker === u.id && (
                  <div className="flex flex-wrap gap-1.5 border-t border-neutral-800 pt-2">
                    <button type="button" disabled={!!busy} onClick={() => startSession(u, { kind: "open" })} className="rounded-md border border-cyan-500/40 px-2 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/10">
                      {t("rentalPc.startOpen", "Main bebas")}
                    </button>
                    {presets.map((p) => (
                      <button key={p.minutes} type="button" disabled={!!busy} onClick={() => startSession(u, { kind: "minutes", minutes: p.minutes })} className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-800">
                        {p.label}
                      </button>
                    ))}
                    {packages.map((p) => (
                      <button key={p.id} type="button" disabled={!!busy} onClick={() => startSession(u, { kind: "package", promoId: p.id })} className="rounded-md border border-amber-500/40 px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-500/10">
                        {p.name} · {formatMoney(p.packagePrice ?? 0)}
                      </button>
                    ))}
                  </div>
                )}
                {lockEnabled && <PcSeatControls seat={seatOf.get(u.id)} unitName={u.name} onChanged={() => void load()} />}
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
