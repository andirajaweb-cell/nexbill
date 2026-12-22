"use client";
/*
 * NEXBILL PC Agent di papan PC Gaming (tugas #9, PC-AGENT-DESIGN.md §3 & §7):
 *   - PcScanPanel : "Cari PC" → PC yang menjawab di LAN outlet → pilih seat + ketik kode di layar PC → Pasangkan.
 *   - PcSeatControls : lencana PC per seat + Kunci / Samakan / Pesan / Restart / Matikan / Cek.
 * Semua perintah lewat API NEXBILL → Relay Hub → NexbillAgent kasir → PC (kunci perangkat tidak pernah ke browser).
 */
import { useState, type ReactNode } from "react";
import { Lock, LockOpen, MessageSquare, Power, RefreshCw, Search, RotateCw, Link2, X, Activity, KeyRound } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-pc-agent";

export interface PcSeat {
  unitId: string;
  deviceId: string;
  pcName: string;
  ip: string;
  relayAgentId: string | null;
  agentName: string | null;
  agentOnline: boolean;
  agentCapable: boolean;
}

interface FoundPc {
  pcId: string;
  name: string;
  version: string;
  port: number;
  paired: boolean;
  ip: string;
  relayAgentId: string;
  boundUnitId: string | null;
}

interface ScanResult {
  found: FoundPc[];
  outdatedAgents: { id: string; name: string; agentVersion: string | null }[];
  noAgentOnline: boolean;
  errors: string[];
}

interface SeatRef {
  id: string;
  name: string;
}

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

/** Sisa waktu sebagai J:MM (netral bahasa). */
function fmtMinutes(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

export function PcScanPanel({ seats, onPaired, onClose }: { seats: SeatRef[]; onPaired: () => void; onClose: () => void }) {
  const { t } = useDashboardLang();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [form, setForm] = useState<Record<string, { unitId: string; code: string }>>({});
  const [pairing, setPairing] = useState<string | null>(null);
  const seatName = (id: string | null) => seats.find((s) => s.id === id)?.name ?? "";

  const scan = async () => {
    setScanning(true);
    try {
      const { ok, data } = await postJson("/api/rental-pc/scan", {});
      if (!ok) return showAlert(String(data.error ?? t("pcAgent.failed", "Perintah ke PC gagal.")));
      setResult(data as unknown as ScanResult);
    } finally {
      setScanning(false);
    }
  };

  const pair = async (pc: FoundPc) => {
    const f = form[pc.pcId] ?? { unitId: pc.boundUnitId ?? "", code: "" };
    const code = f.code.replace(/\s+/g, "");
    if (!f.unitId || !/^\d{6}$/.test(code)) return showAlert(t("pcAgent.pairNeedSeat", "Pilih seat dan ketik kode 6 angka yang tampil di layar PC."));
    setPairing(pc.pcId);
    try {
      const { ok, data } = await postJson("/api/rental-pc/pair", { rentalUnitId: f.unitId, relayAgentId: pc.relayAgentId, ip: pc.ip, port: pc.port, code });
      if (!ok) return showAlert(String(data.error ?? t("pcAgent.failed", "Perintah ke PC gagal.")));
      await showAlert(t("pcAgent.paired", "PC dipasangkan ke {seat}.").replace("{seat}", seatName(f.unitId)) + (data.warning ? `\n\n${String(data.warning)}` : ""));
      onPaired();
      await scan();
    } finally {
      setPairing(null);
    }
  };

  return (
    <Card className="space-y-3 border-cyan-500/30">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-medium text-neutral-100">
            <Search size={15} className="text-cyan-400" /> {t("pcAgent.scanTitle", "PC di jaringan outlet")}
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            {t("pcAgent.scanHint", "PC yang menjalankan NEXBILL PC Agent menampilkan kode 6 angka di layar kuncinya. Pilih seat, ketik kode itu, lalu tekan Pasangkan.")}
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-neutral-500 hover:text-neutral-200" aria-label={t("pcAgent.close", "Tutup")}>
          <X size={16} />
        </button>
      </div>

      <Button onClick={scan} disabled={scanning} className="text-xs">
        <RefreshCw size={13} className={scanning ? "animate-spin" : ""} /> {scanning ? t("pcAgent.scanning", "Mencari PC di jaringan…") : t("pcAgent.scan", "Cari PC")}
      </Button>

      {result && (
        <div className="space-y-2">
          {result.noAgentOnline && (
            <p className="text-xs text-amber-300">{t("pcAgent.noAgentOnline", "Tidak ada NexbillAgent yang online di outlet ini. Jalankan NexbillAgent di PC/HP kasir dulu.")}</p>
          )}
          {result.outdatedAgents.map((a) => (
            <p key={a.id} className="text-xs text-amber-300">
              {t("pcAgent.outdatedAgent", "NexbillAgent \"{name}\" (versi {version}) belum bisa mengontrol PC. Perbarui ke versi 1.9 atau lebih baru.")
                .replace("{name}", a.name)
                .replace("{version}", a.agentVersion ?? "?")}
            </p>
          ))}
          {result.errors.map((e) => (
            <p key={e} className="text-xs text-rose-300">{e}</p>
          ))}
          {!result.noAgentOnline && result.found.length === 0 && result.errors.length === 0 && (
            <p className="text-xs text-neutral-400">
              {t("pcAgent.noneFound", "Tidak ada PC yang menjawab. Pastikan NEXBILL PC Agent berjalan di PC dan PC satu WiFi/LAN dengan NexbillAgent kasir.")}
            </p>
          )}
          {result.found.map((pc) => {
            const f = form[pc.pcId] ?? { unitId: pc.boundUnitId ?? "", code: "" };
            const set = (patch: Partial<typeof f>) => setForm((prev) => ({ ...prev, [pc.pcId]: { ...f, ...patch } }));
            return (
              <div key={pc.pcId} className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 p-2 text-xs">
                <div className="min-w-[9rem] flex-1">
                  <div className="font-medium text-neutral-100">{pc.name}</div>
                  <div className="text-[11px] text-neutral-500">
                    {pc.ip} · v{pc.version} ·{" "}
                    {pc.boundUnitId ? t("pcAgent.boundTo", "Terpasang di {seat}").replace("{seat}", seatName(pc.boundUnitId)) : t("pcAgent.notBound", "Belum dipasangkan")}
                  </div>
                </div>
                <select value={f.unitId} onChange={(e) => set({ unitId: e.target.value })} className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-200">
                  <option value="">{t("pcAgent.chooseSeat", "— Pilih seat —")}</option>
                  {seats.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  value={f.code}
                  onChange={(e) => set({ code: e.target.value.replace(/[^\d\s]/g, "").slice(0, 7) })}
                  inputMode="numeric"
                  placeholder={t("pcAgent.codePlaceholder", "Kode di layar PC")}
                  className="w-32 rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 font-mono text-xs text-neutral-100"
                />
                <Button className="py-1 text-xs" disabled={pairing !== null} onClick={() => pair(pc)}>
                  <Link2 size={13} /> {t("pcAgent.pair", "Pasangkan")}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function PcSeatControls({ seat, unitName, onChanged }: { seat: PcSeat | undefined; unitName: string; onChanged: () => void }) {
  const { t } = useDashboardLang();
  const [busy, setBusy] = useState<string | null>(null);

  if (!seat) {
    return <div className="text-[11px] text-neutral-600">{t("pcAgent.notPaired", "PC belum dipasangkan")}</div>;
  }

  const run = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const { ok, data } = await postJson(`/api/rental-pc/units/${seat.unitId}/command`, { action, ...extra });
      if (!ok) return showAlert(String(data.error ?? t("pcAgent.failed", "Perintah ke PC gagal.")));
      const st = data.status as { locked?: boolean; remainingMs?: number | null } | null;
      if (action === "state" && st) {
        const msg = st.locked
          ? t("pcAgent.stateLocked", "{seat}: TERKUNCI")
          : st.remainingMs
            ? t("pcAgent.stateUnlockedLeft", "{seat}: TERBUKA — sisa {t}").replace("{t}", fmtMinutes(st.remainingMs))
            : t("pcAgent.stateUnlocked", "{seat}: TERBUKA");
        await showAlert(msg.replace("{seat}", unitName));
      }
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const confirmThen = async (key: string, fallback: string, action: string) => {
    if (await showConfirm(t(key, fallback).replace("{seat}", unitName))) await run(action);
  };

  const sendMessage = async () => {
    const text = await showPrompt(t("pcAgent.messagePrompt", "Pesan untuk layar PC {seat}:").replace("{seat}", unitName));
    if (text && text.trim()) await run("message", { text });
  };

  // PIN perawatan dihitung server dari kunci perangkat — tidak butuh NexbillAgent online.
  const showMaintenancePin = async () => {
    setBusy("pin");
    try {
      const res = await fetch(`/api/rental-pc/units/${seat.unitId}/maintenance-pin`);
      const data = (await res.json().catch(() => ({}))) as { pin?: string; pcName?: string; error?: string };
      if (!res.ok || !data.pin) return showAlert(data.error ?? t("pcAgent.failed", "Perintah ke PC gagal."));
      await showAlert(
        t("pcAgent.maintPinShow", "{name} — PIN perawatan hari ini: {pin}\n\nDi layar kunci PC, tekan \"Staf\" lalu ketik PIN ini untuk membuka PC 60 menit (perawatan) atau memasangkan ulang. PIN berganti setiap hari.")
          .replace("{name}", data.pcName ?? unitName)
          .replace("{pin}", data.pin)
      );
    } finally {
      setBusy(null);
    }
  };

  const iconBtn = (key: string, label: string, icon: ReactNode, onClick: () => void, danger = false, needsAgent = true) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={busy !== null || (needsAgent && !seat.agentOnline)}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] disabled:opacity-40 ${danger ? "border-rose-500/30 text-rose-300 hover:bg-rose-500/10" : "border-neutral-700 text-neutral-300 hover:bg-neutral-800"}`}
    >
      {busy === key ? <RefreshCw size={12} className="animate-spin" /> : icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );

  return (
    <div className="space-y-1.5 border-t border-neutral-800 pt-2">
      <div className="flex items-center gap-1.5 text-[11px]">
        <span className={`h-1.5 w-1.5 rounded-full ${seat.agentOnline ? "bg-emerald-400" : "bg-neutral-600"}`} />
        <span className="truncate text-neutral-400">{t("pcAgent.seatLinked", "PC: {name}").replace("{name}", seat.pcName)}</span>
        {!seat.agentOnline && <span className="text-amber-300">· {t("pcAgent.agentOffline", "NexbillAgent offline")}</span>}
      </div>
      <div className="flex flex-wrap gap-1">
        {iconBtn("state", t("pcAgent.state", "Cek"), <Activity size={12} />, () => run("state"))}
        {iconBtn("lock", t("pcAgent.lock", "Kunci"), <Lock size={12} />, () => confirmThen("pcAgent.lockConfirm", "Kunci PC di {seat} sekarang? Sesi TIDAK berhenti — jeda atau hentikan sesi bila tagihan juga harus berhenti.", "lock"))}
        {iconBtn("sync", t("pcAgent.sync", "Samakan"), <LockOpen size={12} />, () => run("sync"))}
        {iconBtn("message", t("pcAgent.message", "Pesan"), <MessageSquare size={12} />, sendMessage)}
        {iconBtn("restart", t("pcAgent.restart", "Restart"), <RotateCw size={12} />, () => confirmThen("pcAgent.restartConfirm", "Restart PC di {seat}? Pekerjaan pelanggan yang belum disimpan bisa hilang.", "restart"), true)}
        {iconBtn("shutdown", t("pcAgent.shutdown", "Matikan"), <Power size={12} />, () => confirmThen("pcAgent.shutdownConfirm", "Matikan PC di {seat}? Pekerjaan pelanggan yang belum disimpan bisa hilang.", "shutdown"), true)}
        {iconBtn("pin", t("pcAgent.maintPin", "PIN perawatan"), <KeyRound size={12} />, showMaintenancePin, false, false)}
      </div>
    </div>
  );
}
