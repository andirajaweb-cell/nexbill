"use client";
import { useSyncExternalStore } from "react";
import { LayoutGrid, List, Table2, SquareStack, Rows3 } from "lucide-react";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";

/**
 * Tampilan daftar produk di Kasir (POS): grid (bawaan), list, table, tile, dan compact (khusus ponsel).
 * Pilihan disimpan per perangkat di localStorage, dibaca lewat useSyncExternalStore supaya render
 * server = "grid" dan tidak ada setState di dalam effect.
 */
export type PosViewMode = "grid" | "list" | "table" | "tile" | "compact";
const VIEW_MODES: readonly PosViewMode[] = ["grid", "list", "table", "tile", "compact"];
const STORAGE_KEY = "pos_view_mode_v1";
const listeners = new Set<() => void>();

function readMode(): PosViewMode {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return (VIEW_MODES as readonly string[]).includes(v ?? "") ? (v as PosViewMode) : "grid";
  } catch {
    return "grid";
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function usePosViewMode(): [PosViewMode, (m: PosViewMode) => void] {
  const mode = useSyncExternalStore(subscribe, readMode, () => "grid" as PosViewMode);
  const setMode = (m: PosViewMode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, m);
    } catch {
      /* storage diblokir — pilihan hanya berlaku sampai halaman ditutup */
    }
    listeners.forEach((l) => l());
  };
  return [mode, setMode];
}

export function ViewModeSwitcher({ mode, onChange }: { mode: PosViewMode; onChange: (m: PosViewMode) => void }) {
  const { t } = useDashboardLang();
  const options: { value: PosViewMode; label: string; icon: typeof List; mobileOnly?: boolean }[] = [
    { value: "grid", label: t("pos.view.grid", "Grid"), icon: LayoutGrid },
    { value: "list", label: t("pos.view.list", "List"), icon: List },
    { value: "table", label: t("pos.view.table", "Tabel"), icon: Table2 },
    { value: "tile", label: t("pos.view.tile", "Tile"), icon: SquareStack },
    { value: "compact", label: t("pos.view.compact", "Ringkas"), icon: Rows3, mobileOnly: true },
  ];
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs text-neutral-500 sm:inline">{t("pos.view.label", "Tampilan:")}</span>
      <div className="flex flex-wrap gap-1 rounded-lg border border-neutral-800 bg-neutral-900/60 p-1" role="radiogroup" aria-label={t("pos.view.label", "Tampilan:")}>
        {options.map(({ value, label, icon: Icon, mobileOnly }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            title={label}
            onClick={() => onChange(value)}
            className={`${mobileOnly ? "sm:hidden " : ""}flex items-center gap-1 rounded-md px-2 py-1 text-xs ${
              mode === value ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <Icon size={14} /> <span className="hidden md:inline">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface PosProductView {
  id: string;
  name: string;
  category: string;
  price: number;
  stockQty: number;
  lowStockThreshold?: number;
  sku?: string | null;
  barcode?: string | null;
}

const TILE_TONES = ["bg-cyan-500/15 text-cyan-200", "bg-emerald-500/15 text-emerald-200", "bg-amber-500/15 text-amber-200", "bg-fuchsia-500/15 text-fuchsia-200", "bg-sky-500/15 text-sky-200"];
function toneFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILE_TONES[h % TILE_TONES.length];
}

/** Satu kelompok produk dalam tampilan yang dipilih. "compact" di layar lebar ditampilkan sebagai grid. */
export function ProductCollection({
  items,
  mode,
  onAdd,
  formatMoney,
}: {
  items: PosProductView[];
  mode: PosViewMode;
  onAdd: (p: PosProductView) => void;
  formatMoney: (n: number) => string;
}) {
  const { t } = useDashboardLang();
  const tracked = (p: PosProductView) => (p.lowStockThreshold ?? 0) >= 0;
  const stock = (p: PosProductView) => t("pos.stockLabel", "Stok: {n}").replace("{n}", String(p.stockQty));
  const code = (p: PosProductView) => p.barcode || p.sku || "";

  if (mode === "list") {
    return (
      <div className="space-y-1.5">
        {items.map((p) => (
          <button
            key={p.id}
            onClick={() => onAdd(p)}
            className="flex w-full items-center justify-between rounded-xl border border-neutral-800 bg-neutral-900/60 px-3 py-2.5 text-left transition hover:border-emerald-500/50"
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{p.name}</div>
              <div className="text-[10px] uppercase text-neutral-600">
                {p.category.replace("_", " ")}
                {code(p) ? ` · ${code(p)}` : ""}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-sm font-medium">{formatMoney(p.price)}</div>
              {tracked(p) && <div className="text-[10px] text-neutral-600">{stock(p)}</div>}
            </div>
          </button>
        ))}
      </div>
    );
  }

  if (mode === "table") {
    return (
      <div className="overflow-x-auto rounded-xl border border-neutral-800">
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead className="bg-neutral-900/80 text-[11px] uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">{t("pos.table.name", "Nama")}</th>
              <th className="px-3 py-2">{t("pos.table.code", "Kode")}</th>
              <th className="px-3 py-2 text-right">{t("pos.table.price", "Harga")}</th>
              <th className="px-3 py-2 text-right">{t("pos.table.stock", "Stok")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-800">
            {items.map((p) => (
              <tr key={p.id} className="cursor-pointer hover:bg-white/[0.03]" onClick={() => onAdd(p)}>
                <td className="px-3 py-2 font-medium">{p.name}</td>
                <td className="px-3 py-2 font-mono text-xs text-neutral-500">{code(p) || "—"}</td>
                <td className="px-3 py-2 text-right">{formatMoney(p.price)}</td>
                <td className="px-3 py-2 text-right text-neutral-400">{tracked(p) ? p.stockQty : "—"}</td>
                <td className="px-3 py-2 text-right">
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200">+</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (mode === "tile") {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {items.map((p) => (
          <button
            key={p.id}
            onClick={() => onAdd(p)}
            className="flex flex-col items-center gap-2 rounded-2xl border border-neutral-800 bg-neutral-900/60 p-4 text-center transition hover:border-emerald-500/50"
          >
            <span className={`grid h-14 w-14 place-items-center rounded-2xl text-xl font-bold ${toneFor(p.name)}`}>{p.name.trim().charAt(0).toUpperCase()}</span>
            <span className="line-clamp-2 text-sm font-medium leading-tight">{p.name}</span>
            <span className="text-sm text-emerald-300">{formatMoney(p.price)}</span>
            {tracked(p) && <span className="text-[10px] text-neutral-600">{stock(p)}</span>}
          </button>
        ))}
      </div>
    );
  }

  // grid (bawaan) — "compact" di ponsel memakai grid rapat 3 kolom tanpa info stok.
  const compact = mode === "compact";
  return (
    <div className={compact ? "grid grid-cols-3 gap-1.5 sm:grid-cols-3 sm:gap-3" : "grid grid-cols-2 gap-3 sm:grid-cols-3"}>
      {items.map((p) => (
        <button
          key={p.id}
          onClick={() => onAdd(p)}
          className={`rounded-xl border border-neutral-800 bg-neutral-900/60 text-left transition hover:border-emerald-500/50 ${compact ? "p-2 sm:p-3" : "p-3"}`}
        >
          <div className={`font-medium ${compact ? "truncate text-xs sm:text-sm" : "text-sm"}`}>{p.name}</div>
          <div className={`text-neutral-500 ${compact ? "text-[11px] sm:text-xs" : "text-xs"}`}>{formatMoney(p.price)}</div>
          {tracked(p) && <div className={`text-[10px] text-neutral-600 ${compact ? "hidden sm:block" : ""}`}>{stock(p)}</div>}
        </button>
      ))}
    </div>
  );
}
