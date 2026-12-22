"use client";
/*
 * Tarif & Zona PC (tugas #5): atur zona (Regular/VIP), tarif per jam, dan pembulatan billing per seat —
 * satu per satu atau sekaligus per zona — plus aturan jam khusus PC (happy hour / tarif malam, consoleType "pc").
 * Semua lewat API yang sudah ada (PATCH /api/rental-units/:id) + /api/rental-pc/rate-rules.
 */
import { useEffect, useMemo, useState } from "react";
import { X, Save, Trash2, Plus, Layers } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import { fetchJsonArray } from "@/lib/api/fetch-json";
import { PC_ROUNDING_CHOICES, RATE_RULE_DAYS, normalizeZone, zonesOf } from "@/lib/rental-pc/rules";
import "@/lib/i18n/dict-pc-rate";

export interface RateUnit {
  id: string;
  name: string;
  hourlyRate: number;
  zone?: string | null;
  billingRoundingMinutes?: number | null;
}

interface Draft {
  zone: string;
  hourlyRate: string;
  rounding: string; // "" = ikut outlet
}

interface RateRule {
  id: string;
  name: string;
  daysOfWeek: string;
  startTime: string;
  endTime: string;
  rateType: "multiplier" | "fixed";
  rateValue: number;
}

const inputCls = "rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100";

function draftOf(u: RateUnit): Draft {
  return { zone: u.zone ?? "", hourlyRate: String(u.hourlyRate ?? 0), rounding: u.billingRoundingMinutes ? String(u.billingRoundingMinutes) : "" };
}

export function PcRatePanel({ units, happyHourEnabled, onSaved, onClose }: { units: RateUnit[]; happyHourEnabled: boolean; onSaved: () => void; onClose: () => void }) {
  const { t } = useDashboardLang();
  const { formatMoney } = useCurrency();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(units.map((u) => [u.id, draftOf(u)])));
  const [saving, setSaving] = useState(false);
  const [bulk, setBulk] = useState({ zone: "", hourlyRate: "", rounding: "keep" });
  const [rules, setRules] = useState<RateRule[]>([]);
  const [ruleForm, setRuleForm] = useState({ name: "", days: [...RATE_RULE_DAYS] as string[], startTime: "22:00", endTime: "06:00", mode: "percent" as "percent" | "fixed", value: "80" });

  const zones = useMemo(() => zonesOf(Object.values(drafts).map((d) => ({ zone: d.zone }))), [drafts]);
  const dayLabel = (d: string) => {
    switch (d) {
      case "mon": return t("pcRate.day.mon", "Sen");
      case "tue": return t("pcRate.day.tue", "Sel");
      case "wed": return t("pcRate.day.wed", "Rab");
      case "thu": return t("pcRate.day.thu", "Kam");
      case "fri": return t("pcRate.day.fri", "Jum");
      case "sat": return t("pcRate.day.sat", "Sab");
      case "sun": return t("pcRate.day.sun", "Min");
      default: return d;
    }
  };
  const roundingLabel = (m: number) => (m === 1 ? t("pcRate.perMinute", "Per menit") : t("pcRate.perNMinutes", "Per {n} menit").replace("{n}", String(m)));

  const loadRules = async () => {
    if (!happyHourEnabled) return;
    setRules(await fetchJsonArray<RateRule>("/api/rental-pc/rate-rules"));
  };
  useEffect(() => {
    void loadRules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [happyHourEnabled]);

  const setDraft = (id: string, patch: Partial<Draft>) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  /** Isi sekaligus semua seat di satu zona (belum disimpan sampai "Simpan"). */
  const applyBulk = () => {
    const zone = normalizeZone(bulk.zone);
    if (!zone) return showAlert(t("pcRate.bulkNeedZone", "Pilih atau ketik nama zona dulu."));
    setDrafts((prev) => {
      const next = { ...prev };
      for (const [id, d] of Object.entries(prev)) {
        if (normalizeZone(d.zone) !== zone) continue;
        next[id] = { ...d, ...(bulk.hourlyRate ? { hourlyRate: bulk.hourlyRate } : {}), ...(bulk.rounding !== "keep" ? { rounding: bulk.rounding } : {}) };
      }
      return next;
    });
  };

  const changed = units.filter((u) => {
    const a = draftOf(u);
    const b = drafts[u.id];
    return b && (normalizeZone(a.zone) !== normalizeZone(b.zone) || Number(a.hourlyRate) !== Number(b.hourlyRate) || a.rounding !== b.rounding);
  });

  const save = async () => {
    setSaving(true);
    const errors: string[] = [];
    try {
      for (const u of changed) {
        const d = drafts[u.id];
        const rate = Number(d.hourlyRate);
        if (!Number.isFinite(rate) || rate < 0) {
          errors.push(`${u.name}: ${t("pcRate.badRate", "tarif tidak valid")}`);
          continue;
        }
        const res = await fetch(`/api/rental-units/${u.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ zone: d.zone, hourlyRate: rate, billingRoundingMinutes: d.rounding === "" ? null : Number(d.rounding) }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          errors.push(`${u.name}: ${body.error ?? res.status}`);
        }
      }
    } finally {
      setSaving(false);
    }
    onSaved();
    if (errors.length) await showAlert(errors.join("\n"));
  };

  const addRule = async () => {
    const res = await fetch("/api/rental-pc/rate-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ruleForm, value: Number(ruleForm.value) }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return showAlert(body.error ?? t("pcRate.failed", "Gagal menyimpan."));
    setRuleForm((f) => ({ ...f, name: "" }));
    await loadRules();
  };

  const removeRule = async (r: RateRule) => {
    if (!(await showConfirm(t("pcRate.ruleDeleteConfirm", "Hapus aturan \"{name}\"?").replace("{name}", r.name)))) return;
    const res = await fetch(`/api/rental-pc/rate-rules/${r.id}`, { method: "DELETE" });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return showAlert(body.error ?? t("pcRate.failed", "Gagal menyimpan."));
    await loadRules();
  };

  const ruleSummary = (r: RateRule) => {
    const days = r.daysOfWeek.split(",").map((d) => dayLabel(d.trim())).join(", ");
    const value = r.rateType === "multiplier" ? t("pcRate.percentOfRate", "{p}% dari tarif seat").replace("{p}", String(Math.round(r.rateValue * 100))) : `${formatMoney(r.rateValue)}${t("rentalPc.perHour", "/jam")}`;
    return `${days} · ${r.startTime}–${r.endTime} · ${value}`;
  };

  return (
    <Card className="space-y-4 border-cyan-500/30">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-medium text-neutral-100">
            <Layers size={15} className="text-cyan-400" /> {t("pcRate.title", "Tarif & Zona PC")}
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            {t("pcRate.hint", "Kelompokkan seat ke zona (mis. Regular, VIP), lalu atur tarif per jam dan pembulatan billing per seat atau sekaligus per zona. Pembulatan kosong = ikut pengaturan outlet.")}
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-neutral-500 hover:text-neutral-200" aria-label={t("pcAgent.close", "Tutup")}>
          <X size={16} />
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-neutral-800 p-2 text-xs">
        <span className="w-full text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{t("pcRate.bulkTitle", "Atur sekaligus per zona")}</span>
        <input list="pc-zone-list" value={bulk.zone} onChange={(e) => setBulk({ ...bulk, zone: e.target.value })} placeholder={t("pcRate.zone", "Zona")} className={`${inputCls} w-32`} />
        <input type="number" min={0} value={bulk.hourlyRate} onChange={(e) => setBulk({ ...bulk, hourlyRate: e.target.value })} placeholder={t("pcRate.ratePlaceholder", "Tarif/jam")} className={`${inputCls} w-28`} />
        <select value={bulk.rounding} onChange={(e) => setBulk({ ...bulk, rounding: e.target.value })} className={inputCls}>
          <option value="keep">{t("pcRate.roundingKeep", "Pembulatan: tidak diubah")}</option>
          <option value="">{t("pcRate.roundingOutlet", "Ikut outlet")}</option>
          {PC_ROUNDING_CHOICES.map((m) => (
            <option key={m} value={String(m)}>
              {roundingLabel(m)}
            </option>
          ))}
        </select>
        <Button variant="secondary" className="py-1 text-xs" onClick={applyBulk}>
          {t("pcRate.bulkApply", "Isi ke semua seat zona ini")}
        </Button>
        <datalist id="pc-zone-list">
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-neutral-500">
              <th className="py-1 pr-2 font-medium">{t("pcRate.seat", "Seat")}</th>
              <th className="py-1 pr-2 font-medium">{t("pcRate.zone", "Zona")}</th>
              <th className="py-1 pr-2 font-medium">{t("pcRate.rate", "Tarif per jam")}</th>
              <th className="py-1 font-medium">{t("pcRate.rounding", "Pembulatan billing")}</th>
            </tr>
          </thead>
          <tbody>
            {units.map((u) => {
              const d = drafts[u.id] ?? draftOf(u);
              return (
                <tr key={u.id} className="border-t border-neutral-800">
                  <td className="py-1.5 pr-2 text-neutral-200">{u.name}</td>
                  <td className="py-1.5 pr-2">
                    <input list="pc-zone-list" value={d.zone} onChange={(e) => setDraft(u.id, { zone: e.target.value })} placeholder={t("pcRate.noZone", "Tanpa zona")} className={`${inputCls} w-28`} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input type="number" min={0} value={d.hourlyRate} onChange={(e) => setDraft(u.id, { hourlyRate: e.target.value })} className={`${inputCls} w-24`} />
                  </td>
                  <td className="py-1.5">
                    <select value={d.rounding} onChange={(e) => setDraft(u.id, { rounding: e.target.value })} className={inputCls}>
                      <option value="">{t("pcRate.roundingOutlet", "Ikut outlet")}</option>
                      {PC_ROUNDING_CHOICES.map((m) => (
                        <option key={m} value={String(m)}>
                          {roundingLabel(m)}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2">
        <Button onClick={save} disabled={saving || changed.length === 0} className="text-xs">
          <Save size={13} /> {t("pcRate.save", "Simpan perubahan")} {changed.length > 0 ? `(${changed.length})` : ""}
        </Button>
      </div>

      {happyHourEnabled && (
        <div className="space-y-2 border-t border-neutral-800 pt-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{t("pcRate.rulesTitle", "Happy hour & tarif malam PC")}</div>
          <p className="text-[11px] text-neutral-500">
            {t("pcRate.rulesHint", "Hanya berlaku untuk seat PC. \"Persen dari tarif\" menjaga selisih zona (VIP tetap lebih mahal); \"Tarif tetap\" menyamakan semua seat PC selama jam itu.")}
          </p>
          {rules.length === 0 && <p className="text-xs text-neutral-500">{t("pcRate.noRules", "Belum ada aturan jam khusus PC.")}</p>}
          {rules.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border border-neutral-800 px-2 py-1.5 text-xs">
              <div className="min-w-0">
                <div className="font-medium text-neutral-100">{r.name}</div>
                <div className="truncate text-[11px] text-neutral-500">{ruleSummary(r)}</div>
              </div>
              <button type="button" onClick={() => removeRule(r)} className="text-rose-300 hover:text-rose-200" aria-label={t("pcRate.ruleDelete", "Hapus aturan")}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 p-2 text-xs">
            <input value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} placeholder={t("pcRate.ruleName", "Nama (mis. Paket Malam)")} className={`${inputCls} w-40`} />
            <div className="flex flex-wrap gap-1">
              {RATE_RULE_DAYS.map((d) => {
                const on = ruleForm.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRuleForm({ ...ruleForm, days: on ? ruleForm.days.filter((x) => x !== d) : [...ruleForm.days, d] })}
                    className={`rounded px-1.5 py-0.5 text-[11px] ${on ? "bg-cyan-500/20 text-cyan-200" : "bg-neutral-800 text-neutral-500"}`}
                  >
                    {dayLabel(d)}
                  </button>
                );
              })}
            </div>
            <input type="time" value={ruleForm.startTime} onChange={(e) => setRuleForm({ ...ruleForm, startTime: e.target.value })} className={inputCls} />
            <span className="text-neutral-500">–</span>
            <input type="time" value={ruleForm.endTime} onChange={(e) => setRuleForm({ ...ruleForm, endTime: e.target.value })} className={inputCls} />
            <select value={ruleForm.mode} onChange={(e) => setRuleForm({ ...ruleForm, mode: e.target.value as "percent" | "fixed" })} className={inputCls}>
              <option value="percent">{t("pcRate.modePercent", "Persen dari tarif seat")}</option>
              <option value="fixed">{t("pcRate.modeFixed", "Tarif tetap per jam")}</option>
            </select>
            <input type="number" min={1} value={ruleForm.value} onChange={(e) => setRuleForm({ ...ruleForm, value: e.target.value })} className={`${inputCls} w-24`} />
            <Button variant="secondary" className="py-1 text-xs" onClick={addRule}>
              <Plus size={13} /> {t("pcRate.ruleAdd", "Tambah aturan")}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
