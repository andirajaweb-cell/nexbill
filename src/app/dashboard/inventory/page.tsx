"use client";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { fetchJsonArray, fetchJsonObject } from "@/lib/api/fetch-json";
import { useApi } from "@/lib/api/use-api";
import { useAuth } from "@/lib/auth/client";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import { resolveSendToKitchen } from "@/lib/kitchen/routing";
import "@/lib/i18n/dict-inventory";
import "@/lib/i18n/dict-inventory-draft";
import "@/lib/i18n/dict-inventory-opname";
import "@/lib/i18n/dict-inventory-export";
import { Download } from "lucide-react";
import { isStockTracked } from "@/lib/inventory/stock-tracking-rules";
import { recipeUnitCost } from "@/lib/inventory/recipe-cost-rules";
import "@/lib/i18n/dict-accounting";
import { SupplierTab } from "./SupplierTab";
import { LedgerCheck, StockCardModal } from "./StockCardModal";
import { ProcessingOverlay } from "@/components/ui/ProcessingOverlay";
import { useProsesTunggal } from "@/lib/ui/use-proses-tunggal";
import { CostMethodCard, FifoLayerList, type CostMethodInfo } from "./CostMethodCard";
import { clearAutosave, draftTotal, isEmptyDraft, loadAutosave, loadDrafts, removeDraft, saveAutosave, storeDraft, type PurchaseDraftData, type SavedPurchaseDraft } from "./purchase-draft";
import { outletDateYmd } from "@/lib/time/outlet-time";
import { BarcodeField } from "@/components/scanner/BarcodeField";
import { ProductScanButton } from "@/components/scanner/ProductScanButton";
import { findBarcodeConflict, normalizeBarcode } from "@/lib/inventory/barcode";
import "@/lib/i18n/dict-scanner";
import { PageGuide } from "@/components/dashboard/PageGuide";
import "@/lib/i18n/dict-setup";

/** Label opsi produk di pemilih + teks cari barcode/SKU (scanner USB yang mengetik ke kotak cari ikut cocok). */
const productOption = (p: { id: string; name: string; barcode?: string | null; sku?: string | null }, label?: string) => ({
  value: p.id,
  label: label ?? p.name,
  searchText: [p.barcode, p.sku].filter(Boolean).join(" "),
});

/** Label pemilih produk + stok terkini, mis. "Gula Pasir — stok 12 kg". Produk tidak dilacak tetap nama saja. */
const stockLabel = (
  t: (key: string, fallback: string) => string,
  p: { name: string; stockQty: number; unit: string; lowStockThreshold: number }
) => (isStockTracked(p) ? t("inventory.stockOption", "{name} — stok {qty} {unit}").replace("{name}", p.name).replace("{qty}", String(p.stockQty)).replace("{unit}", p.unit) : p.name);

/**
 * Semua tab Inventori membaca stok dari /api/products yang sama. Data dimuat ulang saat tab dibuka
 * DAN saat jendela kembali aktif — penjualan di Kasir (tab/perangkat lain) langsung terlihat di
 * Produk, Resep / BOM, Belanja Supplier, dan Purchase Order tanpa memuat ulang halaman.
 */
function useInventorySync(reload: () => void) {
  const ref = useRef(reload);
  useEffect(() => {
    ref.current = reload;
  });
  useEffect(() => {
    let last = 0;
    const run = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 2000) return;
      last = Date.now();
      ref.current();
    };
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);
}

interface Product {
  id: string; name: string; category: string; price: number; costPrice: number;
  stockQty: number; lowStockThreshold: number; unit: string; isActive: boolean;
  preferredSupplierId: string | null;
  sendToKitchen: boolean | null;
  barcode?: string | null;
  sku?: string | null;
}

interface SupplierOption { id: string; name: string; archivedAt?: string | null }
/** Archived suppliers stay out of pickers for new entries — but a row that already points at one keeps showing it. */
const selectableSuppliers = <T extends { id: string; archivedAt?: string | null }>(list: T[], current?: string | null) => list.filter((s) => !s.archivedAt || s.id === current);

interface UnitOption { id: string; code: string; label: string; isActive: boolean }

interface CategoryOption { id: string; code: string; label: string; isActive: boolean }

/** Shared unit-of-measure dropdown, sourced from Settings > Satuan. Used by Produk and Resep/BOM so both draw from the same option list instead of free-typed text. */
function UnitSelect({ units, value, onChange, className }: { units: UnitOption[]; value: string; onChange: (code: string) => void; className?: string }) {
  return (
    <select className={className ?? "rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm"} value={value} onChange={(e) => onChange(e.target.value)}>
      {!units.some((u) => u.code === value) && value && <option value={value}>{value}</option>}
      {units.map((u) => <option key={u.id} value={u.code}>{u.label}</option>)}
    </select>
  );
}

// Was a hardcoded `Rp${...}` helper. Each component below now calls useCurrency() and destructures
// its formatMoney as `rupiah` instead, so every call site here is unchanged but the symbol/locale
// now follows the outlet's own country (Settings > Business & Tax > Negara) — see
// src/lib/currency/format.ts for the SEA currency table and why this is display-only (no real
// exchange-rate conversion of stored amounts).
const TABS = ["Produk", "Resep / BOM", "Supplier", "Belanja Supplier", "Purchase Order"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL_KEYS: Record<Tab, { key: string; fallback: string }> = {
  "Produk": { key: "inventory.tab.products", fallback: "Produk" },
  "Resep / BOM": { key: "inventory.tab.recipe", fallback: "Resep / BOM" },
  "Supplier": { key: "inventory.tab.supplier", fallback: "Supplier" },
  "Belanja Supplier": { key: "inventory.tab.supplierPurchase", fallback: "Belanja Supplier" },
  "Purchase Order": { key: "inventory.tab.purchaseOrder", fallback: "Purchase Order" },
};

/** `?tab=` di URL inventory → tab (dipakai link dari rincian Neraca, mis. ?tab=belanja). */
const TAB_SLUGS: Record<string, Tab> = { produk: "Produk", resep: "Resep / BOM", supplier: "Supplier", belanja: "Belanja Supplier", po: "Purchase Order" };

export default function InventoryPage() {
  const { t } = useDashboardLang();
  // ?tab= & ?opname=<id> (link "Buka" dari rincian Neraca). Dibaca lewat useSyncExternalStore supaya
  // render server ("") dan klien tidak bentrok saat hidrasi, tanpa setState di dalam effect.
  const search = useSyncExternalStore(
    () => () => {},
    () => window.location.search,
    () => ""
  );
  const urlParams = new URLSearchParams(search);
  const focusOpnameId = urlParams.get("opname");
  const urlTab: Tab | null = TAB_SLUGS[(urlParams.get("tab") ?? "").toLowerCase()] ?? (focusOpnameId ? "Produk" : null);
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const tab: Tab = chosenTab ?? urlTab ?? "Produk";
  const [outletId, setOutletId] = useState<string | null>(null);

  const { data: outlet } = useApi<{ id: string }>("/api/outlets/default");
  useEffect(() => {
    if (outlet) setOutletId(outlet.id);
  }, [outlet]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="gm-display text-2xl font-bold gm-gradient-title">{t("inventory.pageTitle", "Inventory Control")}</h1>
        <p className="text-sm text-neutral-500">{t("inventory.pageSubtitle", "Stok, supplier, purchase order, dan stock opname — semua otomatis terhubung ke akuntansi.")}</p>
      </div>

      <PageGuide page="inventory" title={t("inventory.pageTitle", "Inventory Control")} />

      <div className="flex gap-1 border-b border-neutral-800 overflow-x-auto">
        {TABS.map((tb) => (
          <button key={tb} onClick={() => setTab(tb)} className={`px-3 py-2 text-sm whitespace-nowrap ${tab === tb ? "border-b-2 border-emerald-500 text-emerald-400" : "text-neutral-500 hover:text-neutral-300"}`}>{t(TAB_LABEL_KEYS[tb].key, TAB_LABEL_KEYS[tb].fallback)}</button>
        ))}
      </div>

      {!outletId ? null : tab === "Produk" ? <ProductTab outletId={outletId} focusOpnameId={focusOpnameId} /> : tab === "Resep / BOM" ? <RecipeTab outletId={outletId} /> : tab === "Supplier" ? <SupplierTab /> : tab === "Belanja Supplier" ? <SupplierPurchaseTab outletId={outletId} /> : <PurchaseOrderTab outletId={outletId} />}
    </div>
  );
}

/**
 * Categories used to be a fixed 10-value list hardcoded here. They're now an editable,
 * per-outlet list managed at Pengaturan > Kategori Produk (see /api/product-categories) — this
 * just renders whatever the outlet has configured, same pattern as UnitSelect above. `categoryLabel`
 * falls back to the raw code (underscore-to-space) for a product whose category was since
 * deleted/renamed and no longer matches any row, so the table never shows a blank cell.
 */
function CategorySelect({ categories, value, onChange, className }: { categories: CategoryOption[]; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select className={className ?? "rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm"} value={value} onChange={(e) => onChange(e.target.value)}>
      {!categories.some((c) => c.code === value) && value && <option value={value}>{value.replace(/_/g, " ")}</option>}
      {categories.map((c) => <option key={c.id} value={c.code}>{c.label}</option>)}
    </select>
  );
}

function categoryLabel(categories: CategoryOption[], code: string): string {
  return categories.find((c) => c.code === code)?.label ?? code.replace(/_/g, " ");
}

type AdjustMode = "add" | "subtract" | "set";
type AdjustReason = "normal" | "waste";
type ProductSortOption = "name_asc" | "name_desc" | "price_asc" | "price_desc" | "stock_desc" | "stock_asc";

/** Jam perangkat (ms) — dipanggil hanya dari event handler Mode Hitung Stok. */
const clockMs = () => Date.now();

function ProductTab({ outletId, focusOpnameId = null }: { outletId: string; focusOpnameId?: string | null }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const { user } = useAuth();
  // Was isSuperRole (Superuser-only) — deactivating your own outlet's product is a routine
  // day-to-day inventory task, not something that should require NEXBILL's internal account.
  // manage_inventory_purchasing is the same permission that already covers everything else on
  // this page (owner + manager get it by default — see DEFAULT_ROLE_PERMISSIONS in permissions.ts).
  const canDelete = hasPermission((user?.role ?? "cashier") as StaffRole, "manage_inventory_purchasing");
  // Penjaga klik ganda "Tambah" produk: ref-nya langsung terkunci pada klik pertama, dan modal
  // loading menutupi halaman sampai server selesai (produk + stok awal + jurnal Persediaan).
  const proses = useProsesTunggal();
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  // Recipe/BOM existence per product — used only to resolve the "Kirim ke Kitchen Display"
  // checkbox's starting value for a product that's never had it explicitly set (sendToKitchen ===
  // null in the DB), matching the exact fallback lib/kitchen/routing.ts uses when actually routing
  // an order item. See that module's doc comment for the full resolution order.
  const [recipeProductIds, setRecipeProductIds] = useState<Set<string>>(new Set());
  const [form, setForm] = useState({ name: "", barcode: "", category: "food", price: 0, costPrice: 0, stockQty: 0, unit: "pcs", lowStockThreshold: 5, preferredSupplierId: "", sendToKitchen: true });
  const addFormRef = useRef<HTMLDivElement>(null);
  const addNameRef = useRef<HTMLInputElement>(null);
  const barcodeWarning = (code: string, excludeId?: string) => {
    const hit = findBarcodeConflict(products, normalizeBarcode(code), excludeId);
    return hit ? t("inventory.barcode.inUse", "Barcode ini sudah dipakai \"{name}\".").replace("{name}", hit.name) : null;
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  // Metode harga modal + lapisan FIFO (lib/inventory/costing.ts) — kolom Modal menampilkannya.
  const [costInfo, setCostInfo] = useState<CostMethodInfo | null>(null);
  const [layersFor, setLayersFor] = useState<string | null>(null);
  const isFifo = costInfo?.method === "fifo";
  const layersOf = (productId: string) => (costInfo?.layers ?? []).filter((l) => l.productId === productId);
  const [editForm, setEditForm] = useState<{ name: string; barcode: string; category: string; price: number; costPrice: number; unit: string; lowStockThreshold: number; preferredSupplierId: string; sendToKitchen: boolean } | null>(null);

  // "Penyesuaian Barang" — replaces the old costed Restock shortcut. Pure quantity tool (no
  // harga beli input): Tambah Unit / Kurangi Unit / Set ke Jumlah Tertentu, all posted via
  // POST /api/inventory as type "adjustment" (or "waste" for a Kurangi Unit with reason
  // Rusak/Waste). Stock that should move HPP/harga modal still goes through Belanja Supplier or
  // Purchase Order → Terima Barang, never here.
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustMode, setAdjustMode] = useState<AdjustMode>("add");
  const [adjustValue, setAdjustValue] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState<AdjustReason>("normal");
  const [adjustNote, setAdjustNote] = useState("");

  // Search + filter + sort for the product table — purely client-side over
  // the already-loaded `products` list, no extra API calls.
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<ProductSortOption>("name_asc");

  // Mode Hitung Stok (2026-11-11): stock opname langsung di daftar produk — tab Stock Opname
  // terpisah dihapus. Kotak kosong = tidak ikut dihitung; "Simpan & Terapkan" membuat opname dan
  // langsung menerapkannya (satu langkah, tidak ada draf basi).
  const [countMode, setCountMode] = useState(false);
  // Tanggal hitung fisik (zona outlet) — default hari ini; dicatat di riwayat stock opname.
  const [todayYmd] = useState(() => outletDateYmd(new Date()));
  const [countDate, setCountDate] = useState(todayYmd);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const countsRef = useRef<Record<string, number>>({});
  countsRef.current = counts;
  // Kapan tiap produk terakhir dihitung (ms, jam perangkat) — dikirim sebagai "N ms yang lalu" agar
  // penjualan/belanja sesudah barang dihitung tidak ikut terhapus saat diterapkan.
  const countedAtRef = useRef<Record<string, number>>({});
  // Jam hitung manual (HH:mm). Wajib untuk tanggal lampau; kosong untuk hari ini = waktu tiap scan/ketik.
  const [countTime, setCountTime] = useState("");
  const [applying, setApplying] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  // Hitung buta (blind count): stok sistem & selisih disembunyikan selama menghitung agar penghitung
  // tidak terpengaruh angka sistem — praktik standar cycle count.
  const [blindCount, setBlindCount] = useState(false);
  // Satu kunci per sesi hitung: kirim ulang (jaringan putus, klik ganda) tidak membuat opname ganda.
  const idemKeyRef = useRef<string | null>(null);
  // Stok sistem pada tanggal/jam hitung (2026-12-14). Dulu kolom Stok & selisih di Mode Hitung selalu
  // memakai stok SEKARANG, padahal saat diterapkan server membandingkan hitungan dengan stok pada
  // waktu hitung — sehingga untuk tanggal lalu angka yang tampil (mis. "-5") berbeda dengan koreksi
  // yang benar-benar dicatat. Sekarang kolom Stok mengikuti tanggal hitung (sumber sama: stockAtTime).
  const stockAtActive = countMode && !(countDate === todayYmd && !countTime);
  const [stockAt, setStockAt] = useState<{
    key: string;
    at: string;
    endOfDay: boolean;
    stock: Record<string, number>;
    /** Rumus per produk: stok pada jam hitung = now − in + out (mutasi sesudah jam hitung). */
    breakdown: Record<string, { now: number; in: number; out: number }>;
  } | null>(null);
  // Kartu stok yang sedang dibuka (StockCardModal).
  const [cardFor, setCardFor] = useState<string | null>(null);
  const [stockAtError, setStockAtError] = useState("");
  const stockAtKey = `${countDate}|${countTime}`;
  useEffect(() => {
    if (!stockAtActive) return;
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ date: countDate, ...(countTime ? { time: countTime } : {}) });
        const res = await fetch(`/api/stock-opnames/stock-at?${qs}`, { signal: ctl.signal });
        const data = await res.json().catch(() => ({}));
        if (ctl.signal.aborted) return;
        if (!res.ok || !data.stock) {
          setStockAt(null);
          setStockAtError(data.error ?? res.statusText);
          return;
        }
        setStockAtError("");
        setStockAt({ key: stockAtKey, at: data.at, endOfDay: !!data.endOfDay, stock: data.stock, breakdown: data.breakdown ?? {} });
      } catch {
        /* dibatalkan karena tanggal/jam berubah */
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [stockAtActive, countDate, countTime, stockAtKey, products]);
  /** Stok pembanding hitungan: stok pada waktu hitung (undefined = masih dimuat), atau stok sekarang. */
  const countBase = (p: Product): number | undefined => {
    if (!stockAtActive) return p.stockQty;
    return stockAt && stockAt.key === stockAtKey ? (stockAt.stock[p.id] ?? p.stockQty) : undefined;
  };
  const countOne = (p: Product) => {
    if (!isStockTracked(p)) return t("inventory.count.untrackedSkip", "{name}: stok tidak dilacak").replace("{name}", p.name);
    // Produk ber-resep tidak pernah dipotong stoknya (yang dipotong bahan bakunya) — menghitungnya
    // hanya menghasilkan selisih palsu.
    if (recipeProductIds.has(p.id)) return t("inventory.count.recipeSkip", "{name}: produk resep — hitung bahan bakunya").replace("{name}", p.name);
    const next = (countsRef.current[p.id] ?? 0) + 1;
    countsRef.current = { ...countsRef.current, [p.id]: next };
    countedAtRef.current[p.id] = clockMs();
    setCounts(countsRef.current);
    return t("inventory.barcode.opnameCounted", "{name}: {n} dihitung").replace("{name}", p.name).replace("{n}", String(next));
  };
  const setCount = (id: string, raw: string) => {
    const next = { ...countsRef.current };
    const v = raw.trim();
    if (v === "") {
      delete next[id];
      delete countedAtRef.current[id];
    } else {
      const n = Math.floor(Number(v));
      if (!Number.isFinite(n) || n < 0) return;
      next[id] = n;
      countedAtRef.current[id] = clockMs();
    }
    countsRef.current = next;
    setCounts(next);
  };
  const countSummary = useMemo(() => {
    let more = 0;
    let less = 0;
    let same = 0;
    // Nilai selisih = selisih qty × harga modal (VarianceValue = VarianceQty × UnitCost).
    let valueMore = 0;
    let valueLess = 0;
    for (const [id, n] of Object.entries(counts)) {
      const p = products.find((x) => x.id === id);
      if (!p) continue;
      const base = countBase(p);
      if (base === undefined) continue;
      const d = n - base;
      const v = d * (p.costPrice ?? 0);
      if (d > 0) {
        more++;
        valueMore += v;
      } else if (d < 0) {
        less++;
        valueLess += v;
      } else same++;
    }
    const checked = more + less + same;
    // Akurasi stok = produk yang cocok ÷ produk yang dihitung.
    const accuracy = checked ? Math.round((same / checked) * 1000) / 10 : null;
    return { total: Object.keys(counts).length, more, less, same, valueMore, valueLess, accuracy };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- countBase hanya bergantung pada nilai di bawah
  }, [counts, products, stockAt, stockAtActive, stockAtKey]);
  const applyCount = async () => {
    if (applying) return;
    if (Object.keys(counts).length === 0) return showAlert(t("inventory.count.nothing", "Belum ada produk yang dihitung. Isi kolom Fisik atau scan barang."));
    if (countDate !== todayYmd && !countTime) return showAlert(t("inventory.count.timeRequired", "Isi jam hitung untuk tanggal yang sudah lewat, supaya penjualan & belanja sesudah barang dihitung tidak ikut terhapus."));
    const liveCount = countDate === todayYmd && !countTime;
    const when = countTime ? `${countDate} ${countTime}` : countDate;
    const ok = await showConfirm(
      `${t("inventory.count.confirm", "Terapkan hasil hitung {n} produk? Stok sistem disamakan dengan hitungan fisik, lalu ditambah/dikurangi penjualan & belanja yang tercatat SESUDAH barang dihitung. Selisihnya dicatat sebagai Koreksi Persediaan (tidak masuk Laba Rugi).").replace("{n}", String(Object.keys(counts).length))}\n\n${t("inventory.count.confirmSummary", "Cocok {same} · lebih {more} ({vmore}) · kurang {less} ({vless}) · akurasi {acc}").replace("{same}", String(countSummary.same)).replace("{more}", String(countSummary.more)).replace("{vmore}", rupiah(countSummary.valueMore)).replace("{less}", String(countSummary.less)).replace("{vless}", rupiah(countSummary.valueLess)).replace("{acc}", countSummary.accuracy === null ? "-" : `${countSummary.accuracy}%`)}\n${t("inventory.count.confirmMeta", "Tanggal hitung: {date} · Dicatat oleh: {name}").replace("{date}", when).replace("{name}", user?.name ?? "-")}`,
      { confirmLabel: t("inventory.count.apply", "Simpan & Terapkan") }
    );
    if (!ok) return;
    setApplying(true);
    try {
      const sentAt = clockMs();
      const items = Object.entries(countsRef.current).map(([productId, actualQty]) => {
        const at = countedAtRef.current[productId];
        return { productId, actualQty, ...(liveCount && at ? { countedAgoMs: Math.max(0, sentAt - at) } : {}) };
      });
      if (!idemKeyRef.current) idemKeyRef.current = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const res = await fetch("/api/stock-opnames", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, apply: true, countDate, countTime: countTime || undefined, idempotencyKey: idemKeyRef.current }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      showAlert(t("inventory.opname.completeMsg", "Selesai. {n} item disesuaikan.").replace("{n}", String(data.itemsApplied ?? 0)));
      countsRef.current = {};
      countedAtRef.current = {};
      idemKeyRef.current = null;
      setCounts({});
      setCountTime("");
      setCountMode(false);
      setHistoryKey((k) => k + 1);
      load();
    } finally {
      setApplying(false);
    }
  };
  const toggleTracking = async (p: Product) => {
    const tracked = isStockTracked(p);
    const msg = tracked
      ? t("inventory.track.offConfirm", "Matikan Lacak stok untuk \"{name}\"? Cocok untuk menu racikan/jasa (kopi seduh, mie + telor, sewa stik). Penjualan tidak lagi memotong stok, HPP-nya tidak diambil dari Persediaan (catat bahan di Pengeluaran), dan produk tidak ikut stock opname. Stok sekarang ({qty}) dinolkan sebagai Koreksi Persediaan.").replace("{name}", p.name).replace("{qty}", String(p.stockQty))
      : t("inventory.track.onConfirm", "Nyalakan Lacak stok untuk \"{name}\"? Stok mulai dari 0 — isi lewat Belanja Supplier atau Mode Hitung Stok.").replace("{name}", p.name);
    if (!(await showConfirm(msg))) return;
    const res = await fetch(`/api/products/${p.id}/stock-tracking`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tracked: !tracked }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showAlert(data.error ?? res.statusText);
    setEditingId(null);
    load();
  };

  const load = () => {
    fetchJsonObject<CostMethodInfo>("/api/inventory/cost-method").then(setCostInfo);
    return fetchJsonArray("/api/products").then((rows) => {
      setProducts(rows);
      setProductsLoaded(true);
    });
  };
  useInventorySync(() => { load(); });
  useEffect(() => {
    load();
    fetchJsonArray<UnitOption>(`/api/units?outletId=${outletId}`).then((rows) => setUnits(rows.filter((u) => u.isActive)));
    fetchJsonArray<CategoryOption>(`/api/product-categories?outletId=${outletId}`).then(setCategories);
    fetchJsonArray<SupplierOption>(`/api/suppliers?outletId=${outletId}`).then(setSuppliers);
    fetchJsonArray("/api/recipes").then((rows: any[]) => setRecipeProductIds(new Set(rows.map((r) => r.productId))));
  }, [outletId]);

  // Multi-keyword AND search on the product name (typing "kopi susu" matches
  // "Es Kopi Susu Gula Aren" regardless of word order), plus category filter
  // and sort — all client-side over the already-loaded list.
  const filteredProducts = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = products.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
      if (words.length === 0) return true;
      const name = p.name.toLowerCase();
      if (words.length === 1 && ((p.barcode && p.barcode.toLowerCase() === words[0]) || (p.sku && p.sku.toLowerCase() === words[0]))) return true;
      const codes = `${p.barcode ?? ""} ${p.sku ?? ""}`.toLowerCase();
      return words.every((w) => name.includes(w) || codes.includes(w));
    });
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name_asc": return a.name.localeCompare(b.name, "id");
        case "name_desc": return b.name.localeCompare(a.name, "id");
        case "price_asc": return a.price - b.price;
        case "price_desc": return b.price - a.price;
        case "stock_desc": return b.stockQty - a.stockQty;
        case "stock_asc": return a.stockQty - b.stockQty;
        default: return 0;
      }
    });
  }, [products, search, categoryFilter, sortBy]);

  const addProduct = () =>
    proses.jalankan("add-product", async () => {
      if (!form.name.trim()) return showAlert(t("inventory.product.nameRequired", "Nama produk wajib diisi."));
      const conflict = barcodeWarning(form.barcode);
      if (conflict) return showAlert(conflict);
      try {
        const res = await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...form, barcode: normalizeBarcode(form.barcode), preferredSupplierId: form.preferredSupplierId || null, outletId: await getOutletId() }),
        });
        const data = await res.json().catch(() => ({}));
        // Form stays filled on failure so nothing has to be retyped.
        if (!res.ok) return showAlert(data.error ?? t("inventory.product.addFailed", "Gagal menambah produk."));
        setForm({ name: "", barcode: "", category: "food", price: 0, costPrice: 0, stockQty: 0, unit: units[0]?.code ?? "pcs", lowStockThreshold: 5, preferredSupplierId: "", sendToKitchen: true });
        await load();
      } catch (err) {
        showAlert(t("inventory.product.addNetworkError", "Gagal menghubungi server: {pesan}").replace("{pesan}", err instanceof Error ? err.message : String(err)));
      }
    });

  const deleteProduct = async (p: Product) => {
    if (!await showConfirm(t('inventory.product.confirmDeactivate', 'Nonaktifkan produk "{name}"? Riwayat order tetap tersimpan.').replace("{name}", p.name))) return;
    // Was /api/admin/products/${p.id} — that route never existed, so this button silently 404'd
    // and never actually deactivated anything. The real route lives at /api/products/[id] (same
    // one PATCH/edit already uses) — see its DELETE handler for why this is a soft
    // deactivate (isActive: false) rather than a real row delete.
    const res = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  const reactivateProduct = async (p: Product) => {
    const res = await fetch(`/api/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: true }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  // Permanent delete — only ever offered for a product that's already inactive (see the
  // isActive-gated button below). The API re-checks the same history-blocker rules server-side,
  // so this can't actually corrupt past sales/purchasing/recipe data even if someone races it.
  const deleteProductPermanently = async (p: Product) => {
    if (
      !(await showConfirm(
        t(
          "inventory.product.confirmPermanentDelete",
          'Hapus produk "{name}" secara PERMANEN? Ini tidak bisa dibatalkan — bukan sekadar nonaktifkan.'
        ).replace("{name}", p.name)
      ))
    )
      return;
    const res = await fetch(`/api/products/${p.id}?permanent=true`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  // Harga modal utamanya dari Belanja Supplier; "Ubah manual" membuka kolomnya dengan sengaja.
  const [manualCost, setManualCost] = useState(false);
  const startEdit = (p: Product) => {
    setAdjustingId(null);
    setManualCost(false);
    setEditingId(p.id);
    setEditForm({
      name: p.name,
      barcode: p.barcode ?? "",
      category: p.category,
      price: p.price,
      costPrice: p.costPrice,
      unit: p.unit,
      lowStockThreshold: p.lowStockThreshold,
      preferredSupplierId: p.preferredSupplierId ?? "",
      // Never explicitly set (null) shows as whatever it currently resolves to (recipe → category
      // fallback), so opening Edit and saving without touching this checkbox is a no-op — see
      // lib/kitchen/routing.ts.
      sendToKitchen: resolveSendToKitchen(p, recipeProductIds.has(p.id)),
    });
  };
  const cancelEdit = () => { setEditingId(null); setEditForm(null); };
  const toggleEdit = (p: Product) => (editingId === p.id ? cancelEdit() : startEdit(p));

  const saveEdit = async (id: string) => {
    if (!editForm) return;
    if (!editForm.name.trim()) return showAlert(t("inventory.product.nameRequired", "Nama produk wajib diisi."));
    const conflict = barcodeWarning(editForm.barcode, id);
    if (conflict) return showAlert(conflict);
    const prod = products.find((x) => x.id === id);
    const oldCost = prod?.costPrice ?? 0;
    const costChanged = manualCost && Number.isFinite(editForm.costPrice) && Math.abs(editForm.costPrice - oldCost) > 0.005;
    if (costChanged && prod) {
      // Persetujuan eksplisit: tampilkan dampak perubahan manual sebelum disimpan.
      const reval = isStockTracked(prod) && prod.stockQty > 0 ? Math.round(prod.stockQty * (editForm.costPrice - oldCost)) : 0;
      const ok = await showConfirm(
        t(
          "inventory.product.manualCostConfirm",
          "Ubah harga modal \"{name}\" secara manual dari {from} ke {to}?\n\nDampaknya:\n• HPP dan laba setiap penjualan berikutnya memakai {to}, sampai Belanja Supplier berikutnya mencampurnya lagi (rata-rata tertimbang).\n• Nilai Persediaan di Neraca dinilai ulang {reval} ({qty} {unit} × selisih) dan dicatat sebagai Koreksi Persediaan — tidak masuk Laba Rugi.\n• Laporan margin produk ini ikut berubah.\n• Perubahan dicatat di log audit dan diberitahukan ke pimpinan outlet/merchant.\n\nSumber utama harga modal tetap Belanja Supplier — pakai ubah manual hanya untuk koreksi."
        )
          .split("{name}").join(prod.name)
          .split("{from}").join(rupiah(oldCost))
          .split("{to}").join(rupiah(editForm.costPrice))
          .split("{reval}").join(`${reval < 0 ? "-" : reval > 0 ? "+" : ""}${rupiah(Math.abs(reval))}`)
          .split("{qty}").join(String(Math.max(0, prod.stockQty)))
          .split("{unit}").join(prod.unit),
        { tone: "danger", confirmLabel: t("inventory.product.manualCostAgree", "Saya paham, ubah manual") }
      );
      if (!ok) return;
    }
    const { costPrice, ...rest } = editForm;
    const res = await fetch(`/api/products/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...rest,
        // Kolom modal yang tidak dibuka "Ubah manual" tidak dikirim — modal tetap dari Belanja Supplier.
        ...(costChanged ? { costPrice, manualCostConfirmed: true } : {}),
        barcode: normalizeBarcode(editForm.barcode),
        preferredSupplierId: editForm.preferredSupplierId || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    cancelEdit();
    load();
  };

  const toggleAdjust = (p: Product) => {
    if (adjustingId === p.id) { setAdjustingId(null); return; }
    cancelEdit();
    setAdjustingId(p.id);
    setAdjustMode("add");
    setAdjustValue(0);
    setAdjustReason("normal");
    setAdjustNote("");
  };

  const submitAdjust = async (p: Product) => {
    let qty: number | undefined;
    let targetQty: number | undefined;
    let type: string;
    if (adjustMode === "add") {
      if (!adjustValue || adjustValue <= 0) return showAlert(t("inventory.product.qtyMustBePositive", "Qty harus lebih dari 0."));
      qty = adjustValue;
      type = "adjustment";
    } else if (adjustMode === "subtract") {
      if (!adjustValue || adjustValue <= 0) return showAlert(t("inventory.product.qtyMustBePositive", "Qty harus lebih dari 0."));
      if (adjustReason === "waste") { qty = adjustValue; type = "waste"; } // route negates waste automatically
      else { qty = -adjustValue; type = "adjustment"; }
    } else {
      if (!Number.isInteger(adjustValue) || adjustValue < 0) return showAlert(t("inventory.product.qtyMustBeWhole", "Jumlah harus bilangan bulat 0 atau lebih."));
      if (adjustValue === p.stockQty) return showAlert(t("inventory.product.noChangeSameQty", "Jumlah sama dengan stok saat ini — tidak ada perubahan."));
      // Server menghitung selisih dari stok terkini, bukan dari angka yang tampil di layar ini.
      targetQty = adjustValue;
      type = "adjustment";
    }
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: p.id, type, qty, targetQty, note: adjustNote || undefined }),
    });
    if (!res.ok) return showAlert((await res.json().catch(() => ({}))).error ?? res.statusText);
    setAdjustingId(null);
    load();
  };

  const adjustPillCls = (active: boolean) => `px-3 py-1.5 rounded-lg text-xs ${active ? "bg-emerald-600 text-white" : "bg-neutral-800 text-neutral-400"}`;
  const smallInputCls = "w-full rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs";

  return (
    <div className="space-y-6">
      {proses.sibuk("add-product") && (
        <ProcessingOverlay
          message={t("inventory.product.addingOverlay", "Menyimpan produk...")}
          hint={t("inventory.product.addingOverlayHint", "Mencatat produk, stok awal, dan jurnal persediaan. Jangan tutup atau muat ulang halaman ini.")}
        />
      )}
      <ImportProductsCard outletId={outletId} onImported={load} />

      <div ref={addFormRef}>
      <Card>
        <h2 className="font-medium mb-3">{t("inventory.product.addNew", "Tambah Produk Baru")}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input ref={addNameRef} className="col-span-2 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.product.namePlaceholder", "Nama produk")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <BarcodeField className="col-span-2" value={form.barcode} onChange={(v) => setForm({ ...form, barcode: v })} placeholder={t("inventory.barcode.placeholder", "Barcode (opsional — scan / ketik)")} warning={barcodeWarning(form.barcode)} />
          <CategorySelect categories={categories.filter((c) => c.isActive)} value={form.category} onChange={(v) => setForm({ ...form, category: v })} />
          <UnitSelect units={units} value={form.unit} onChange={(v) => setForm({ ...form, unit: v })} className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.product.sellPricePlaceholder", "Harga jual")} value={form.price || ""} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.product.costPricePlaceholder", "Harga modal (opsional, bisa otomatis dari Belanja Supplier)")} value={form.costPrice || ""} onChange={(e) => setForm({ ...form, costPrice: Number(e.target.value) })} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.product.initialStockPlaceholder", "Stok awal")} value={form.stockQty || ""} onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.product.minStockPlaceholder", "Minimum stok")} value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })} />
          <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={form.preferredSupplierId} onChange={(e) => setForm({ ...form, preferredSupplierId: e.target.value })}>
            <option value="">{t("inventory.product.preferredSupplierOption", "Supplier utama (opsional)")}</option>
            {selectableSuppliers(suppliers, form.preferredSupplierId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Button onClick={addProduct} disabled={proses.sibuk("add-product")}>
            {proses.sibuk("add-product") ? t("inventory.product.adding", "Menyimpan...") : t("inventory.action.add", "Tambah")}
          </Button>
        </div>
        <label className="flex items-center gap-2 text-xs text-neutral-400 mt-2" title={t("inventory.product.sendToKitchenHint", "Nyalakan untuk produk yang benar-benar dibuat/diproses (masuk antrian Kitchen Display). Matikan untuk produk kemasan/siap saji (air mineral botol, snack kemasan, dll) yang tidak perlu diproses dapur meski kategorinya makanan/minuman.")}>
          <input type="checkbox" checked={form.sendToKitchen} onChange={(e) => setForm({ ...form, sendToKitchen: e.target.checked })} />
          {t("inventory.product.sendToKitchenLabel", "Kirim ke Kitchen Display (produk ini diproses/dibuat, bukan kemasan siap jual)")}
        </label>
        <p className="text-xs text-neutral-600 mt-2">
          {t("inventory.product.unitSettingsPrefix", "Satuan bisa diatur di ")}<a href="/dashboard/settings" className="text-emerald-400 underline">{t("inventory.product.unitSettingsLinkLabel", "Pengaturan > Satuan")}</a>{t("inventory.product.categorySettingsMiddle", ", kategori bisa diatur di ")}<a href="/dashboard/settings" className="text-emerald-400 underline">{t("inventory.product.categorySettingsLinkLabel", "Pengaturan > Kategori Produk")}</a>{t("inventory.product.unitSettingsSuffix", ". Harga modal produk resep (F&B olahan) diatur lewat tab Resep/BOM, bukan di sini. Supplier utama dipakai untuk auto-buat draft Purchase Order saat stok mencapai minimum (lihat tab Purchase Order).")}
        </p>
      </Card>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-2 mb-3">
          <input
            className="flex-1 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm"
            placeholder={countMode ? t("inventory.count.searchPlaceholder", "Scan barcode / ketik nama — tiap scan +1 hitungan") : t("inventory.barcode.searchPlaceholder", "Cari nama produk, barcode, atau SKU...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              // Mode Hitung Stok: scanner USB/Bluetooth (kode + Enter) = hitung 1 barang.
              if (!countMode || e.key !== "Enter") return;
              const code = normalizeBarcode(search);
              const hit = code ? products.find((p) => (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) || (p.sku && p.sku.toLowerCase() === code.toLowerCase())) : null;
              if (hit) { e.preventDefault(); countOne(hit); setSearch(""); }
            }}
          />
          {countMode ? (
            <ProductScanButton
              products={products}
              mode="continuous"
              label={t("inventory.barcode.opnameScanButton", "Scan untuk hitung")}
              hint={t("inventory.barcode.opnameScanHint", "Scan setiap barang satu per satu — tiap scan menambah hitungan 1. Angka masih bisa dikoreksi manual.")}
              onFound={(p) => countOne(p)}
            />
          ) : (
          <ProductScanButton
            products={products}
            onFound={(p) => { setSearch(p.barcode ?? p.sku ?? p.name); setCategoryFilter("all"); }}
            onNotFound={(code) => {
              // Barcode belum terdaftar → langsung siapkan produk baru dengan barcode ini.
              setForm((f) => ({ ...f, barcode: code }));
              addFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
              setTimeout(() => addNameRef.current?.focus(), 350);
              showAlert(t("inventory.barcode.notRegistered", "Barcode {code} belum terdaftar. Barcode sudah diisikan di form Tambah Produk Baru — lengkapi nama & harganya, atau pasang barcode ini ke produk yang sudah ada lewat Edit.").replace("{code}", code));
            }}
          />
          )}
          <OpnameExportMenu />
          {canDelete && (
            <Button variant={countMode ? "primary" : "secondary"} className="text-xs whitespace-nowrap" onClick={() => setCountMode((v) => !v)}>
              {countMode ? t("inventory.count.exit", "Keluar Mode Hitung") : t("inventory.count.enter", "Mode Hitung Stok")}
            </Button>
          )}
          <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">{t("inventory.product.filterAllCategories", "Semua Kategori")}</option>
            {categories.map((c) => <option key={c.id} value={c.code}>{c.label}</option>)}
          </select>
          <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={sortBy} onChange={(e) => setSortBy(e.target.value as ProductSortOption)}>
            <option value="name_asc">{t("inventory.product.sortNameAsc", "Nama (A-Z)")}</option>
            <option value="name_desc">{t("inventory.product.sortNameDesc", "Nama (Z-A)")}</option>
            <option value="price_asc">{t("inventory.product.sortPriceAsc", "Harga Termurah")}</option>
            <option value="price_desc">{t("inventory.product.sortPriceDesc", "Harga Termahal")}</option>
            <option value="stock_desc">{t("inventory.product.sortStockDesc", "Stok Terbanyak")}</option>
            <option value="stock_asc">{t("inventory.product.sortStockAsc", "Stok Tersedikit")}</option>
          </select>
        </div>
        {productsLoaded && products.length === 0 && (
          <div className="my-3 rounded-xl border border-dashed border-neutral-700 bg-neutral-900/40 p-5 text-center space-y-2">
            <div className="text-sm font-medium text-neutral-200">{t("setup.inventory.emptyTitle", "Belum ada produk")}</div>
            <p className="text-xs text-neutral-500">{t("setup.inventory.emptyBody", "Isi Tambah Produk Baru untuk satu per satu, atau Import Produk dari Excel untuk banyak produk sekaligus.")}</p>
            <Button className="text-xs" onClick={() => addFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}>
              {t("setup.inventory.addFirst", "Tambah produk pertama")}
            </Button>
          </div>
        )}
        {filteredProducts.length === 0 && products.length > 0 && (
          <p className="text-sm text-neutral-500 py-4 text-center">{t("inventory.product.noSearchResults", "Tidak ada produk yang cocok dengan pencarian/filter ini.")}</p>
        )}
        {(() => {
          const negatives = products.filter((p) => p.isActive !== false && isStockTracked(p) && p.stockQty < 0).length;
          return negatives > 0 && !countMode ? (
            <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="flex-1">{t("inventory.count.negativeHint", "{n} produk stoknya minus — ada penjualan yang belanjanya tidak dicatat. Hitung fisik lewat Mode Hitung Stok, atau matikan Lacak stok untuk menu racikan/jasa (Edit produk).").replace("{n}", String(negatives))}</span>
              {canDelete && <Button variant="secondary" className="text-xs shrink-0" onClick={() => { setSortBy("stock_asc"); setCountMode(true); }}>{t("inventory.count.enter", "Mode Hitung Stok")}</Button>}
            </div>
          ) : null;
        })()}
        {countMode && (
          <div className="mb-3 rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-3 text-xs text-neutral-300 space-y-2">
            <p>{t("inventory.count.help", "Isi jumlah barang yang benar-benar ada di kolom Fisik (atau scan barang satu per satu). Kosongkan produk yang tidak dihitung. Saat diterapkan, stok sistem disamakan dengan hitungan, lalu penjualan & belanja yang tercatat sesudah barang dihitung tetap diperhitungkan — jadi boleh berjualan sambil menghitung. Menghitung untuk tanggal lalu? Isi juga jam hitungnya. Selisihnya dicatat sebagai Koreksi Persediaan — tidak masuk Laba Rugi. Produk tidak dilacak dilewati.")}</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1">
                <span className="block text-[11px] text-neutral-400">{t("inventory.count.dateLabel", "Tanggal hitung")}</span>
                <input
                  type="date"
                  value={countDate}
                  max={todayYmd}
                  onChange={(e) => setCountDate(e.target.value)}
                  className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs text-neutral-100"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-neutral-400">
                  {t("inventory.count.timeLabel", "Jam hitung")}
                  {countDate === todayYmd && <span className="text-neutral-600"> · {t("inventory.count.timeOptional", "kosong = saat tiap barang dihitung")}</span>}
                </span>
                <input
                  type="time"
                  value={countTime}
                  onChange={(e) => setCountTime(e.target.value)}
                  className={`rounded-lg bg-neutral-800 border px-2 py-1 text-xs text-neutral-100 ${countDate !== todayYmd && !countTime ? "border-amber-500/70" : "border-neutral-700"}`}
                />
              </label>
              <div className="space-y-1">
                <span className="block text-[11px] text-neutral-400">{t("inventory.count.byLabel", "Dicatat oleh")}</span>
                <span className="inline-block rounded-lg bg-neutral-800/60 border border-neutral-700 px-2 py-1 text-xs text-neutral-100">{user?.name ?? "-"}</span>
              </div>
            </div>
            {stockAtActive && (
              <p className={stockAtError ? "text-red-400" : stockAt?.endOfDay && stockAt.key === stockAtKey ? "text-amber-300" : "text-sky-300"}>
                {stockAtError
                  ? stockAtError
                  : !stockAt || stockAt.key !== stockAtKey
                    ? t("inventory.count.stockAtLoading", "Memuat stok sistem pada tanggal hitung...")
                    : `${t("inventory.count.stockAtNote", "Kolom Stok & selisih = stok sistem pada {when}, bukan stok sekarang.").replace("{when}", `${countDate} ${countTime || "23:59"}`)}${stockAt.endOfDay ? ` ${t("inventory.count.stockAtEndOfDay", "Jam belum diisi — dipakai akhir hari; isi jam hitung agar tepat.")}` : ""}`}
              </p>
            )}
            <p className="text-neutral-400">
              {t("inventory.count.formula", "Rumus: Stok pada jam hitung = stok sekarang − barang masuk sesudah jam hitung + barang keluar sesudah jam hitung. Selisih = Fisik − Stok pada jam hitung. Saat diterapkan: stok baru = stok sekarang + selisih.")}
            </p>
            <LedgerCheck canFix={canDelete} reloadKey={products} />
            <div className="flex flex-wrap items-center gap-3">
              <span>{t("inventory.count.summary", "{n} produk dihitung").replace("{n}", String(countSummary.total))}</span>
              {!blindCount && countSummary.more > 0 && <span className="text-emerald-400">{t("inventory.opname.overCount", "{n} selisih lebih").replace("{n}", String(countSummary.more))}</span>}
              {!blindCount && countSummary.more > 0 && <span className="text-emerald-400/80">{rupiah(countSummary.valueMore)}</span>}
              {!blindCount && countSummary.less > 0 && <span className="text-red-400">{t("inventory.opname.underCount", "{n} selisih kurang").replace("{n}", String(countSummary.less))}</span>}
              {!blindCount && countSummary.less > 0 && <span className="text-red-400/80">{rupiah(countSummary.valueLess)}</span>}
              {!blindCount && countSummary.accuracy !== null && (
                <span className="text-neutral-400" title={t("inventory.count.accuracyHint", "Akurasi stok = produk yang hasil hitungnya sama dengan stok sistem ÷ produk yang dihitung")}>
                  {t("inventory.count.accuracy", "Akurasi {pct}%").replace("{pct}", String(countSummary.accuracy))}
                </span>
              )}
              <label className="flex items-center gap-1.5 text-neutral-400" title={t("inventory.count.blindHint", "Sembunyikan stok sistem & selisih selama menghitung supaya hitungan tidak terpengaruh angka sistem. Matikan untuk memeriksa sebelum menerapkan.")}>
                <input type="checkbox" checked={blindCount} onChange={(e) => setBlindCount(e.target.checked)} />
                {t("inventory.count.blind", "Hitung buta")}
              </label>
              <div className="flex gap-2 ml-auto">
                <Button className="text-xs" onClick={applyCount} disabled={applying || countSummary.total === 0}>
                  {applying ? t("inventory.count.applying", "Menerapkan...") : t("inventory.count.apply", "Simpan & Terapkan")}
                </Button>
                <Button variant="ghost" className="text-xs" disabled={applying || countSummary.total === 0} onClick={() => { countsRef.current = {}; countedAtRef.current = {}; setCounts({}); }}>
                  {t("inventory.count.clear", "Kosongkan hitungan")}
                </Button>
              </div>
            </div>
          </div>
        )}
        {cardFor && <StockCardModal productId={cardFor} countAt={stockAtActive && stockAt?.key === stockAtKey ? stockAt.at : null} canFix={canDelete} onClose={() => setCardFor(null)} onChanged={load} />}
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("inventory.product.table.name", "Produk")}</th><th>{t("inventory.product.table.category", "Kategori")}</th><th>{t("inventory.product.table.price", "Harga")}</th><th>{t("inventory.product.table.cost", "Modal")}<div className="text-[10px] font-normal text-sky-400">{isFifo ? "FIFO" : t("inventory.costMethod.averageShort", "rata-rata tertimbang")}</div></th><th>{t("inventory.product.table.stock", "Stok")}{stockAtActive && <div className="text-[10px] font-normal text-sky-400">{t("inventory.count.stockAtHeader", "pada tanggal hitung")}</div>}</th>{countMode && <th>{t("inventory.count.physical", "Fisik")}</th>}<th>{t("inventory.product.table.supplier", "Supplier Utama")}</th><th></th></tr></thead>
          <tbody>
            {filteredProducts.map((p) => (
              <Fragment key={p.id}>
                <tr className={`border-b border-neutral-900 align-top ${p.isActive === false ? "opacity-50" : ""}`}>
                  <td className="py-2">
                    {p.name}
                    {p.isActive === false && <span className="text-xs text-rose-400 ml-2">{t("inventory.product.inactiveTag", "(nonaktif)")}</span>}
                    {(p.barcode || p.sku) && (
                      <div className="font-mono text-[10px] text-neutral-500">{p.barcode ? `▮ ${p.barcode}` : ""}{p.barcode && p.sku ? " · " : ""}{p.sku ? `SKU ${p.sku}` : ""}</div>
                    )}
                  </td>
                  <td className="capitalize text-neutral-400">
                    {categoryLabel(categories, p.category)}
                    {resolveSendToKitchen(p, recipeProductIds.has(p.id)) && (
                      <div className="text-[10px] text-amber-500/80 font-normal normal-case" title={t("inventory.product.sendToKitchenHint", "Nyalakan untuk produk yang benar-benar dibuat/diproses (masuk antrian Kitchen Display). Matikan untuk produk kemasan/siap saji (air mineral botol, snack kemasan, dll) yang tidak perlu diproses dapur meski kategorinya makanan/minuman.")}>
                        {t("inventory.product.kitchenBadge", "→ Kitchen Display")}
                      </div>
                    )}
                  </td>
                  <td>{rupiah(p.price)}</td>
                  <td className="text-neutral-500">
                    {rupiah(p.costPrice)}
                    {recipeProductIds.has(p.id) && (
                      <div className="text-[10px] text-sky-400" title={t("inventory.product.recipeCostAuto", "Otomatis dari resep (HPP per porsi) — ubah lewat tab Resep / BOM")}>
                        {t("inventory.product.recipeCostTag", "HPP resep")}
                      </div>
                    )}
                    {isFifo && layersOf(p.id).length > 0 && (
                      <button className="block text-[10px] text-sky-400 hover:underline" onClick={() => setLayersFor(layersFor === p.id ? null : p.id)}>
                        {t("inventory.product.fifoLayers", "{n} lapisan FIFO").replace("{n}", String(layersOf(p.id).length))} · {t("inventory.product.nextOut", "keluar berikutnya {cost}").replace("{cost}", rupiah(layersOf(p.id)[0].unitCost))}
                      </button>
                    )}
                  </td>
                  {isStockTracked(p) ? (() => {
                    const base = countBase(p);
                    const shown = base ?? p.stockQty;
                    return (
                      <td className={base === undefined || (countMode && blindCount) ? "text-neutral-600" : shown < 0 ? "text-red-400 font-medium" : shown <= p.lowStockThreshold ? "text-amber-400 font-medium" : ""}>
                        {countMode && blindCount ? "•••" : base === undefined ? "…" : `${shown} ${p.unit}`}
                        {stockAtActive && !blindCount && base !== undefined && (() => {
                          const b = stockAt?.breakdown[p.id];
                          if (!b) return null;
                          // Rumus yang dipakai (opname-timing.ts › stockAtCountTime).
                          return (
                            <div className="text-[10px] text-neutral-500 font-normal" title={t("inventory.count.formulaHint", "Stok pada jam hitung = stok sekarang − barang masuk sesudah jam hitung + barang keluar sesudah jam hitung")}>
                              {t("inventory.count.formulaLine", "= {now} sekarang − {in} masuk + {out} keluar").replace("{now}", String(b.now)).replace("{in}", String(b.in)).replace("{out}", String(b.out))}
                            </div>
                          );
                        })()}
                        <div className="text-[10px] text-neutral-600 font-normal">{t("inventory.product.minLabel", "min")} {p.lowStockThreshold}</div>
                        <button type="button" className="block text-[10px] font-normal text-sky-400 hover:underline" onClick={() => setCardFor(p.id)}>
                          {t("inventory.card.open", "Kartu stok")}
                        </button>
                      </td>
                    );
                  })() : (
                    <td>
                      <span className="text-[11px] rounded-md bg-neutral-800 px-1.5 py-0.5 text-neutral-400" title={t("inventory.track.untrackedHint", "Penjualan tidak memotong stok; HPP dicatat lewat Pengeluaran; tidak ikut stock opname.")}>
                        {t("inventory.track.untracked", "Tidak dilacak")}
                      </span>
                    </td>
                  )}
                  {countMode && (
                    <td>
                      {recipeProductIds.has(p.id) ? (
                        <span className="text-[11px] text-neutral-500" title={t("inventory.count.recipeHint", "Penjualan produk ini memotong bahan bakunya, bukan stok produk ini — hitung bahan bakunya.")}>
                          {t("inventory.count.recipeCell", "resep · hitung bahan")}
                        </span>
                      ) : isStockTracked(p) && p.isActive !== false ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            className="w-20 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs"
                            placeholder={t("inventory.opname.countPlaceholder", "fisik")}
                            value={counts[p.id] ?? ""}
                            onChange={(e) => setCount(p.id, e.target.value)}
                            // Roda mouse di atas kotak angka yang aktif diam-diam menambah/mengurangi
                            // hitungan saat halaman digulir — lepas fokus dulu.
                            onWheel={(e) => e.currentTarget.blur()}
                          />
                          {(() => {
                            const base = countBase(p);
                            if (blindCount || counts[p.id] === undefined || base === undefined) return null;
                            const d = counts[p.id] - base;
                            if (d === 0) return <span className="text-[11px] text-neutral-500">✓</span>;
                            // Variance% = selisih ÷ stok sistem (N/A bila stok sistem ≤ 0); selisih besar
                            // (≥ 3 dan ≥ 50% stok sistem) ditandai "cek ulang" sebelum diterapkan.
                            const pct = base > 0 ? `${Math.round((d / base) * 1000) / 10}%` : "N/A";
                            const big = Math.abs(d) >= 3 && (base <= 0 || Math.abs(d) / base >= 0.5);
                            return (
                              <span
                                className={`text-[11px] ${d > 0 ? "text-emerald-400" : "text-red-400"} ${big ? "rounded bg-amber-500/15 px-1 ring-1 ring-amber-500/50" : ""}`}
                                title={t("inventory.count.varianceTitle", "Selisih {d} ({pct}) × modal {cost} = {value}").replace("{d}", String(d)).replace("{pct}", pct).replace("{cost}", rupiah(p.costPrice ?? 0)).replace("{value}", rupiah(d * (p.costPrice ?? 0)))}
                              >
                                {d > 0 ? `+${d}` : d}
                                {big && ` · ${t("inventory.count.recheck", "cek ulang")}`}
                              </span>
                            );
                          })()}
                        </div>
                      ) : (
                        <span className="text-[11px] text-neutral-600">—</span>
                      )}
                    </td>
                  )}
                  <td className="text-xs text-neutral-500">{suppliers.find((s) => s.id === p.preferredSupplierId)?.name ?? "-"}</td>
                  <td className="text-right whitespace-nowrap">
                    {p.isActive === false ? (
                      canDelete && (
                        <>
                          <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => reactivateProduct(p)}>{t("inventory.product.reactivateButton", "Aktifkan")}</Button>
                          <Button
                            variant="ghost"
                            className="text-xs px-2 py-1 text-red-400"
                            title={t("inventory.product.permanentDeleteTooltip", "Hapus permanen — hanya bisa jika produk ini belum pernah dipakai di transaksi/pembelian/resep apa pun.")}
                            onClick={() => deleteProductPermanently(p)}
                          >
                            {t("inventory.product.permanentDeleteButton", "Hapus Permanen")}
                          </Button>
                        </>
                      )
                    ) : (
                      <>
                        {isStockTracked(p) && <Button variant="secondary" className="text-xs px-2 py-1 mr-1" onClick={() => toggleAdjust(p)}>{t("inventory.product.adjustButton", "Penyesuaian")}</Button>}
                        <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => toggleEdit(p)}>{t("inventory.action.edit", "Edit")}</Button>
                        {canDelete && <Button variant="ghost" className="text-xs px-2 py-1 text-red-400" onClick={() => deleteProduct(p)}>{t("inventory.product.deleteButton", "Hapus")}</Button>}
                      </>
                    )}
                  </td>
                </tr>

                {layersFor === p.id && (
                  <tr className="border-b border-neutral-900 bg-sky-500/5">
                    <td colSpan={countMode ? 8 : 7} className="px-2 py-2">
                      <div className="mb-1 text-xs font-medium text-sky-300">{t("inventory.product.fifoLayersTitle", "Lapisan harga FIFO — {name}").replace("{name}", p.name)}</div>
                      <FifoLayerList layers={layersOf(p.id)} unit={p.unit} formatMoney={rupiah} />
                    </td>
                  </tr>
                )}
                {editingId === p.id && editForm && (
                  <tr className="border-b border-neutral-900 bg-neutral-900/40">
                    <td colSpan={countMode ? 8 : 7} className="py-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="col-span-2"><label className="text-xs text-neutral-500">{t("inventory.product.editForm.name", "Nama Produk")}</label><input className={smallInputCls} value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></div>
                        <div className="col-span-2">
                          <label className="text-xs text-neutral-500">{t("inventory.barcode.label", "Barcode")}</label>
                          <BarcodeField value={editForm.barcode} onChange={(v) => setEditForm({ ...editForm, barcode: v })} inputClassName={`flex-1 min-w-0 ${smallInputCls}`} warning={barcodeWarning(editForm.barcode, p.id)} />
                        </div>
                        <div><label className="text-xs text-neutral-500">{t("inventory.product.editForm.category", "Kategori")}</label><CategorySelect categories={categories.filter((c) => c.isActive)} value={editForm.category} onChange={(v) => setEditForm({ ...editForm, category: v })} className={smallInputCls} /></div>
                        <div><label className="text-xs text-neutral-500">{t("inventory.product.editForm.sellPrice", "Harga Jual")}</label><input type="number" className={smallInputCls} value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: Number(e.target.value) })} /></div>
                        <div>
                          <label className="text-xs text-neutral-500">{t("inventory.product.editForm.costPrice", "Harga Modal")}</label>
                          <input type="number" className={`${smallInputCls} disabled:opacity-60`} value={editForm.costPrice} disabled={!manualCost || recipeProductIds.has(p.id) || (isFifo && layersOf(p.id).length > 0)} onChange={(e) => setEditForm({ ...editForm, costPrice: Number(e.target.value) })} />
                          {recipeProductIds.has(p.id) ? (
                            <div className="text-[10px] text-sky-400">{t("inventory.product.recipeCostAuto", "Otomatis dari resep (HPP per porsi) — ubah lewat tab Resep / BOM")}</div>
                          ) : isFifo && layersOf(p.id).length > 0 ? (
                            <div className="text-[10px] text-neutral-500">{t("inventory.product.fifoCostLocked", "FIFO: dihitung dari lapisan belanja")}</div>
                          ) : manualCost ? (
                            <div className="text-[10px] text-amber-400">
                              {t("inventory.product.manualCostOn", "Mode ubah manual — dampaknya ditampilkan saat Simpan.")}{" "}
                              <button type="button" className="underline" onClick={() => { setManualCost(false); setEditForm({ ...editForm, costPrice: p.costPrice }); }}>{t("inventory.product.manualCostCancel", "Batalkan")}</button>
                            </div>
                          ) : (
                            <div className="text-[10px] text-neutral-500">
                              {t("inventory.product.costFromPurchase", "Otomatis dari Belanja Supplier (rata-rata tertimbang).")}{" "}
                              <button type="button" className="text-amber-400 underline" onClick={() => setManualCost(true)}>{t("inventory.product.manualCostButton", "Ubah manual")}</button>
                            </div>
                          )}
                        </div>
                        <div><label className="text-xs text-neutral-500">{t("inventory.product.editForm.unit", "Satuan")}</label><UnitSelect units={units} value={editForm.unit} onChange={(v) => setEditForm({ ...editForm, unit: v })} className={smallInputCls} /></div>
                        {isStockTracked(p) && <div><label className="text-xs text-neutral-500">{t("inventory.product.editForm.minStock", "Minimum Stok")}</label><input type="number" min={0} className={smallInputCls} value={editForm.lowStockThreshold} onChange={(e) => setEditForm({ ...editForm, lowStockThreshold: Number(e.target.value) })} /></div>}
                        <div>
                          <label className="text-xs text-neutral-500">{t("inventory.product.editForm.supplier", "Supplier Utama")}</label>
                          <select className={smallInputCls} value={editForm.preferredSupplierId} onChange={(e) => setEditForm({ ...editForm, preferredSupplierId: e.target.value })}>
                            <option value="">-</option>
                            {selectableSuppliers(suppliers, editForm.preferredSupplierId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-neutral-400 mt-2" title={t("inventory.product.sendToKitchenHint", "Nyalakan untuk produk yang benar-benar dibuat/diproses (masuk antrian Kitchen Display). Matikan untuk produk kemasan/siap saji (air mineral botol, snack kemasan, dll) yang tidak perlu diproses dapur meski kategorinya makanan/minuman.")}>
                        <input type="checkbox" checked={editForm.sendToKitchen} onChange={(e) => setEditForm({ ...editForm, sendToKitchen: e.target.checked })} />
                        {t("inventory.product.sendToKitchenLabel", "Kirim ke Kitchen Display (produk ini diproses/dibuat, bukan kemasan siap jual)")}
                      </label>
                      {canDelete && !recipeProductIds.has(p.id) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 px-2 py-1.5 text-xs">
                          <span className="text-neutral-300">{t("inventory.track.label", "Lacak stok")}:</span>
                          <span className={isStockTracked(p) ? "text-emerald-400" : "text-neutral-400"}>{isStockTracked(p) ? t("inventory.track.on", "Ya — penjualan memotong stok") : t("inventory.track.off", "Tidak — menu racikan/jasa")}</span>
                          <Button variant="ghost" className="text-xs px-2 py-0.5 ml-auto" onClick={() => toggleTracking(p)}>
                            {isStockTracked(p) ? t("inventory.track.turnOff", "Matikan") : t("inventory.track.turnOn", "Nyalakan")}
                          </Button>
                        </div>
                      )}
                      <div className="flex gap-2 mt-2">
                        <Button className="text-xs px-2 py-1" onClick={() => saveEdit(p.id)}>{t("inventory.action.save", "Simpan")}</Button>
                        <Button variant="ghost" className="text-xs px-2 py-1" onClick={cancelEdit}>{t("inventory.action.cancel", "Batal")}</Button>
                      </div>
                    </td>
                  </tr>
                )}

                {adjustingId === p.id && (
                  <tr className="border-b border-neutral-900 bg-neutral-900/40">
                    <td colSpan={countMode ? 8 : 7} className="py-3">
                      <div className="space-y-2 max-w-2xl">
                        <div className="flex gap-2">
                          <button className={adjustPillCls(adjustMode === "add")} onClick={() => setAdjustMode("add")}>{t("inventory.product.adjustAddUnit", "+ Tambah Unit")}</button>
                          <button className={adjustPillCls(adjustMode === "subtract")} onClick={() => setAdjustMode("subtract")}>{t("inventory.product.adjustSubtractUnit", "- Kurangi Unit")}</button>
                          <button className={adjustPillCls(adjustMode === "set")} onClick={() => setAdjustMode("set")}>{t("inventory.product.adjustSetQty", "Set ke Jumlah Tertentu")}</button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="text-xs text-neutral-500">{adjustMode === "set" ? t("inventory.product.actualQtyLabel", "Jumlah stok sebenarnya") : t("inventory.placeholder.qty", "Qty")}</label>
                            <input type="number" className={smallInputCls} value={adjustValue || ""} onChange={(e) => setAdjustValue(Number(e.target.value))} />
                          </div>
                          {adjustMode === "subtract" && (
                            <div>
                              <label className="text-xs text-neutral-500">{t("inventory.product.reasonLabel", "Alasan")}</label>
                              <select className={smallInputCls} value={adjustReason} onChange={(e) => setAdjustReason(e.target.value as AdjustReason)}>
                                <option value="normal">{t("inventory.product.reasonNormal", "Penyesuaian / Selisih")}</option>
                                <option value="waste">{t("inventory.product.reasonWaste", "Rusak / Waste")}</option>
                              </select>
                            </div>
                          )}
                          <div className="col-span-2">
                            <label className="text-xs text-neutral-500">{t("inventory.product.noteLabel", "Catatan (opsional)")}</label>
                            <input className={smallInputCls} value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder={t("inventory.product.notePlaceholder", "mis. hasil cek gudang")} />
                          </div>
                        </div>
                        <p className="text-[11px] text-neutral-500">{t("inventory.product.adjustNote", "Selisih Tambah/Kurangi/Set dicatat sebagai Koreksi Persediaan (tidak masuk Laba Rugi). Pilih alasan Rusak / Waste bila barang memang rusak atau hilang — itu dibebankan ke Laba Rugi.")}</p>
                        {adjustMode === "set" && (
                          <div className="text-xs">
                            {(() => {
                              const d = adjustValue - p.stockQty;
                              if (!adjustValue && adjustValue !== 0) return null;
                              if (d === 0) return <span className="text-neutral-500">{t("inventory.product.diffNoChange", "Selisih: tidak ada perubahan.")}</span>;
                              return <span className={d > 0 ? "text-emerald-400" : "text-red-400"}>{t("inventory.product.diffPrefix", "Selisih:")} {d > 0 ? `+${d} (${t("inventory.product.diffMoreSuffix", "lebih")})` : `${d} (${t("inventory.product.diffLessSuffix", "kurang")})`}</span>;
                            })()}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <Button className="text-xs px-2 py-1" onClick={() => submitAdjust(p)}>{t("inventory.product.submitAdjust", "Simpan Penyesuaian")}</Button>
                          <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => setAdjustingId(null)}>{t("inventory.action.cancel", "Batal")}</Button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>

      <StockOpnameHistory key={historyKey} focusId={focusOpnameId} onChanged={() => load()} productName={(id) => products.find((p) => p.id === id)?.name ?? t("inventory.recipe.deletedProduct", "(produk terhapus)")} />
    </div>
  );
}

function ImportProductsCard({ outletId, onImported }: { outletId: string; onImported: () => void }) {
  const { t } = useDashboardLang();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const upload = async () => {
    if (!file) return showAlert(t("inventory.import.chooseFileAlert", "Pilih file Excel (.xlsx) dulu."));
    setUploading(true);
    setResult(null);
    const fd = new FormData();
    fd.append("outletId", outletId);
    fd.append("file", file);
    const res = await fetch("/api/products/import", { method: "POST", body: fd });
    const data = await res.json();
    setUploading(false);
    if (!res.ok) { showAlert(data.error); return; }
    setResult(data);
    setFile(null);
    onImported();
  };

  const errorRows = (result?.details ?? []).filter((d: any) => d.action === "error");

  return (
    <Card className="space-y-3 border-emerald-500/30">
      <div>
        <h2 className="font-medium">{t("inventory.import.title", "Import Produk dari Excel")}</h2>
        <p className="text-xs text-neutral-500">{t("inventory.import.description", "Tambah banyak produk sekaligus. Download template, isi datanya, lalu upload kembali. Produk dengan SKU yang sudah ada akan di-update (harga/kategori/dll) tanpa mengubah stok — pakai Penyesuaian Barang di tab Produk untuk stok.")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href="/api/products/import/template" className="text-xs rounded-lg bg-neutral-800 hover:bg-neutral-700 px-3 py-2 font-medium transition">{t("inventory.import.downloadTemplate", "Download Template Excel")}</a>
        <input
          type="file"
          accept=".xlsx,.xls"
          className="text-xs text-neutral-400 file:mr-2 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-3 file:py-2 file:text-xs file:text-neutral-200 file:cursor-pointer"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <Button onClick={upload} disabled={!file || uploading}>{uploading ? t("inventory.import.uploading", "Mengimport...") : t("inventory.import.uploadButton", "Upload & Import")}</Button>
      </div>

      {result && (
        <div className="rounded-lg border border-neutral-800 p-3 text-xs space-y-2">
          <div className="flex gap-4">
            <span>{t("inventory.import.totalRows", "Total baris:")} <b>{result.totalRows}</b></span>
            <span className="text-emerald-400">{t("inventory.import.created", "Dibuat:")} <b>{result.created}</b></span>
            <span className="text-amber-400">{t("inventory.import.updated", "Diupdate:")} <b>{result.updated}</b></span>
            <span className="text-red-400">{t("inventory.import.failed", "Gagal:")} <b>{result.errors}</b></span>
          </div>
          {errorRows.length > 0 && (
            <div className="space-y-1">
              <div className="text-neutral-500">{t("inventory.import.problemRows", "Baris bermasalah:")}</div>
              {errorRows.map((d: any) => (
                <div key={d.row} className="text-red-400">{t("inventory.import.rowPrefix", "Baris")} {d.row}{d.name ? ` (${d.name})` : ""}: {d.error}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

interface IngredientRow { ingredientProductId: string; qtyPerYield: number; unit: string }
const emptyIngredientRow: IngredientRow = { ingredientProductId: "", qtyPerYield: 0, unit: "pcs" };

/**
 * "Buat Resep / BOM Baru" create-form draft, kept in localStorage so a
 * half-filled recipe (product info + ingredient rows) survives switching to
 * another Inventaris tab or navigating to a different dashboard page before
 * hitting submit — same pattern as POS_DRAFT_KEY in dashboard/pos/page.tsx.
 * The inline edit form (editingId/editRows) is intentionally NOT persisted
 * here since it's tied to a specific existing DB record, not a fresh draft.
 */
const RECIPE_DRAFT_KEY = "recipe_draft_v1";

/** Bentuk baris GET /api/recipes yang dipakai tab Resep / BOM. */
interface RecipeRow {
  id: string;
  productId: string;
  name: string;
  yieldQty: number;
  product?: { name: string } | null;
  ingredients: { id: string; ingredientProductId: string; qtyPerYield: number; unit: string; ingredientProduct?: { name: string; costPrice: number } | null }[];
}
interface RecipeDraft {
  mode: "new" | "existing";
  newProductName: string;
  newProductPrice: number;
  newProductUnit: string;
  existingProductId: string;
  recipeName: string;
  yieldQty: number;
  rows: IngredientRow[];
}

/**
 * Recipe/BOM builder — the finished product a recipe produces is always forced into the "food"
 * category (per business decision: this feature is specifically for olahan/masakan like Mie
 * Goreng, not snack/merchandise which cost straight off the purchase price). Selling the
 * finished product then deducts each ingredient's own stock and computes HPP from ingredient
 * cost automatically (see lib/inventory/stock.ts deductStockForItem and
 * lib/accounting/postings.ts computeItemCogs) — nothing else to wire once the recipe exists.
 */
function RecipeTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const { user } = useAuth();
  // Was isSuperRole (Superuser-only) — editing/deleting your own outlet's recipe is a routine
  // day-to-day inventory task, not something that should require NEXBILL's internal account.
  // Same fix and same permission already applied to ProductTab's canDelete above:
  // manage_inventory_purchasing (owner + manager get it by default — see DEFAULT_ROLE_PERMISSIONS
  // in permissions.ts). "Simpan Resep" (create) was never gated in the first place, only Edit/Hapus
  // were — so recipes could be added but never edited or deleted by a normal outlet account.
  const canManage = hasPermission((user?.role ?? "cashier") as StaffRole, "manage_inventory_purchasing");
  const [products, setProducts] = useState<Product[]>([]);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [recipes, setRecipes] = useState<any[]>([]);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [newProductName, setNewProductName] = useState("");
  const [newProductPrice, setNewProductPrice] = useState(0);
  const [newProductUnit, setNewProductUnit] = useState("pcs");
  const [existingProductId, setExistingProductId] = useState("");
  const [recipeName, setRecipeName] = useState("");
  const [yieldQty, setYieldQty] = useState(1);
  const [rows, setRows] = useState<IngredientRow[]>([{ ...emptyIngredientRow }]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editYieldQty, setEditYieldQty] = useState(1);
  const [editRows, setEditRows] = useState<IngredientRow[]>([]);
  const [editProductName, setEditProductName] = useState("");
  const [editRecipeName, setEditRecipeName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const isFirstRenderDraft = useRef(true);

  const load = () => fetchJsonArray("/api/recipes").then(setRecipes);
  const loadProducts = () => fetchJsonArray<Product>("/api/products").then(setProducts);
  useInventorySync(() => { load(); loadProducts(); });
  useEffect(() => {
    load();
    loadProducts();
    fetchJsonArray<UnitOption>(`/api/units?outletId=${outletId}`).then((rows) => setUnits(rows.filter((u) => u.isActive)));
  }, [outletId]);

  // Restore any in-progress "Buat Resep / BOM Baru" draft left over from
  // before navigating away.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(RECIPE_DRAFT_KEY);
    if (!saved) return;
    try {
      const draft: Partial<RecipeDraft> = JSON.parse(saved);
      if (draft.mode) setMode(draft.mode);
      if (draft.newProductName) setNewProductName(draft.newProductName);
      if (draft.newProductPrice) setNewProductPrice(draft.newProductPrice);
      if (draft.newProductUnit) setNewProductUnit(draft.newProductUnit);
      if (draft.existingProductId) setExistingProductId(draft.existingProductId);
      if (draft.recipeName) setRecipeName(draft.recipeName);
      if (draft.yieldQty) setYieldQty(draft.yieldQty);
      if (draft.rows?.length) setRows(draft.rows);
    } catch {
      // corrupted draft — ignore, start fresh
    }
  }, []);

  // Persist on every change, skipping the very first render (initial default
  // state, before the restore effect above has had a chance to apply).
  useEffect(() => {
    if (isFirstRenderDraft.current) {
      isFirstRenderDraft.current = false;
      return;
    }
    if (typeof window === "undefined") return;
    const draft: RecipeDraft = { mode, newProductName, newProductPrice, newProductUnit, existingProductId, recipeName, yieldQty, rows };
    window.localStorage.setItem(RECIPE_DRAFT_KEY, JSON.stringify(draft));
  }, [mode, newProductName, newProductPrice, newProductUnit, existingProductId, recipeName, yieldQty, rows]);

  const recipeProductIds = new Set(recipes.map((r) => r.productId));
  const foodProductsNoRecipe = products.filter((p) => p.category === "food" && p.isActive && !recipeProductIds.has(p.id));
  const ingredientOptions = products.filter((p) => p.isActive);

  const addRow = (setter: typeof setRows) => setter((prev) => [...prev, { ...emptyIngredientRow }]);
  const removeRow = (setter: typeof setRows, i: number) => setter((prev) => prev.filter((_, idx) => idx !== i));
  const updateRow = (setter: typeof setRows, i: number, patch: Partial<IngredientRow>) =>
    setter((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const resetForm = () => {
    setMode("new");
    setNewProductName("");
    setNewProductPrice(0);
    setNewProductUnit(units[0]?.code ?? "pcs");
    setExistingProductId("");
    setRecipeName("");
    setYieldQty(1);
    setRows([{ ...emptyIngredientRow }]);
    if (typeof window !== "undefined") window.localStorage.removeItem(RECIPE_DRAFT_KEY);
  };

  const create = async () => {
    const validRows = rows.filter((r) => r.ingredientProductId && r.qtyPerYield > 0);
    if (!recipeName) return showAlert(t("inventory.recipe.nameRequired", "Nama resep wajib diisi."));
    if (validRows.length === 0) return showAlert(t("inventory.recipe.needIngredient", "Tambah minimal 1 bahan baku dengan qty > 0."));

    let productId = existingProductId;
    if (mode === "new") {
      if (!newProductName) return showAlert(t("inventory.recipe.newProductNameRequired", "Nama produk baru wajib diisi."));
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newProductName, category: "food", price: newProductPrice, costPrice: 0, stockQty: 0, unit: newProductUnit, outletId }),
      });
      const data = await res.json();
      if (!res.ok) return showAlert(data.error);
      productId = data.id;
    } else if (!productId) {
      return showAlert(t("inventory.recipe.chooseFoodProduct", "Pilih produk food yang mau dikasih resep."));
    }

    const res = await fetch("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, name: recipeName, yieldQty, ingredients: validRows }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    resetForm();
    load();
    loadProducts();
  };

  const startEdit = (r: any) => {
    setEditingId(r.id);
    setEditYieldQty(r.yieldQty);
    setEditProductName(productById(r.productId)?.name ?? r.product?.name ?? "");
    setEditRecipeName(r.name ?? "");
    setEditRows(r.ingredients.map((i: any) => ({ ingredientProductId: i.ingredientProductId, qtyPerYield: i.qtyPerYield, unit: i.unit })));
  };
  const cancelEdit = () => { setEditingId(null); setEditRows([]); };

  const saveEdit = async (r: RecipeRow) => {
    if (savingEdit) return;
    const validRows = editRows.filter((row) => row.ingredientProductId && row.qtyPerYield > 0);
    if (validRows.length === 0) return showAlert(t("inventory.recipe.needIngredientEdit", "Minimal 1 bahan baku dengan qty > 0."));
    const productName = editProductName.trim();
    const recipeName = editRecipeName.trim();
    if (!productName) return showAlert(t("inventory.recipe.newProductNameRequired", "Nama produk baru wajib diisi."));
    if (!recipeName) return showAlert(t("inventory.recipe.nameRequired", "Nama resep wajib diisi."));
    setSavingEdit(true);
    try {
      // Nama produk disimpan di produknya sendiri (bukan salinan di resep) — tab Produk, Kasir,
      // dan laporan langsung memakai nama baru.
      const currentName = productById(r.productId)?.name ?? r.product?.name ?? "";
      if (productName !== currentName) {
        const pres = await fetch(`/api/products/${r.productId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: productName }),
        });
        const pdata = await pres.json().catch(() => ({}));
        if (!pres.ok) return showAlert(pdata.error ?? pres.statusText);
      }
      const res = await fetch(`/api/recipes/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: recipeName, yieldQty: editYieldQty, ingredients: validRows }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      cancelEdit();
      load();
      loadProducts();
    } finally {
      setSavingEdit(false);
    }
  };

  const remove = async (r: any) => {
    if (!await showConfirm(t('inventory.recipe.confirmDelete', 'Hapus resep "{name}"? Produk "{product}" jadi tidak punya BOM lagi (HPP balik ke harga modal manual).').replace("{name}", r.name).replace("{product}", r.product?.name ?? ""))) return;
    const res = await fetch(`/api/recipes/${r.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  const productById = (id: string) => products.find((p) => p.id === id);
  const productName = (id: string) => productById(id)?.name ?? "-";
  /**
   * Porsi yang masih bisa dibuat dari stok bahan saat ini — sama dengan cara Kasir memotong stok
   * (qty per yield ÷ yield per porsi, lihat deductStockForItem). Bahan tidak dilacak diabaikan.
   * null = tidak ada bahan yang dilacak.
   */
  const servingsAvailable = (r: RecipeRow): number | null => {
    let min: number | null = null;
    for (const i of r.ingredients) {
      const p = productById(i.ingredientProductId);
      if (!p || !isStockTracked(p) || !(i.qtyPerYield > 0)) continue;
      const perServing = i.qtyPerYield / Math.max(1, r.yieldQty);
      const n = Math.max(0, Math.floor(p.stockQty / perServing + 1e-9));
      min = min === null ? n : Math.min(min, n);
    }
    return min;
  };
  // Sama persis dengan harga modal yang disimpan server untuk produk resep (recipe-cost-rules.ts).
  const hppEstimate = (r: RecipeRow) =>
    recipeUnitCost(r.yieldQty, r.ingredients.map((i) => ({ qtyPerYield: i.qtyPerYield, product: productById(i.ingredientProductId) ?? null })));

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div>
          <h2 className="font-medium">{t("inventory.recipe.createTitle", "Buat Resep / BOM Baru")}</h2>
          <p className="text-xs text-neutral-500">{t("inventory.recipe.descPrefix", "Produk hasil resep otomatis masuk kategori ")}<b>{t("inventory.recipe.descBold", "Makanan (food)")}</b>{t("inventory.recipe.descSuffix", ". Saat terjual, stok bahan baku di bawah ini yang berkurang, bukan stok produk jadinya — HPP dihitung otomatis dari harga modal tiap bahan.")}</p>
        </div>

        <div className="flex gap-2 text-xs">
          <button className={`px-3 py-1.5 rounded-lg ${mode === "new" ? "bg-emerald-600 text-white" : "bg-neutral-800 text-neutral-400"}`} onClick={() => setMode("new")}>{t("inventory.recipe.modeNew", "Produk Baru")}</button>
          <button className={`px-3 py-1.5 rounded-lg ${mode === "existing" ? "bg-emerald-600 text-white" : "bg-neutral-800 text-neutral-400"}`} onClick={() => setMode("existing")}>{t("inventory.recipe.modeExisting", "Produk Food yang Sudah Ada")}</button>
        </div>

        {mode === "new" ? (
          <div className="grid grid-cols-3 gap-2">
            <input className="col-span-2 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.recipe.newNamePlaceholder", "Nama produk (mis. Mie Goreng)")} value={newProductName} onChange={(e) => setNewProductName(e.target.value)} />
            <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.product.sellPricePlaceholder", "Harga jual")} value={newProductPrice || ""} onChange={(e) => setNewProductPrice(Number(e.target.value))} />
            <UnitSelect units={units} value={newProductUnit} onChange={setNewProductUnit} className="col-span-3 sm:col-span-1 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" />
          </div>
        ) : (
          <div className="flex gap-1">
            <SearchableSelect
              className="flex-1 min-w-0"
              value={existingProductId}
              onChange={setExistingProductId}
              placeholder={t("inventory.recipe.chooseExistingOption", "Pilih produk food (belum punya resep)")}
              options={foodProductsNoRecipe.map((p) => productOption(p))}
            />
            <ProductScanButton label="" className="shrink-0 flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20" products={foodProductsNoRecipe} onFound={(p) => setExistingProductId(p.id)} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.recipe.namePlaceholder", "Nama resep (mis. Resep Mie Goreng)")} value={recipeName} onChange={(e) => setRecipeName(e.target.value)} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.recipe.yieldPlaceholder", "Yield (porsi per batch resep)")} value={yieldQty} onChange={(e) => setYieldQty(Number(e.target.value))} />
        </div>

        <div className="space-y-2">
          <div className="text-xs text-neutral-500">{t("inventory.recipe.ingredientsLabel", "Bahan Baku")}</div>
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-8 gap-2 items-center">
              <div className="col-span-8 sm:col-span-4 flex gap-1">
                <SearchableSelect
                  className="flex-1 min-w-0"
                  value={row.ingredientProductId}
                  onChange={(v) => updateRow(setRows, i, { ingredientProductId: v })}
                  placeholder={t("inventory.recipe.chooseIngredientOption", "Pilih bahan")}
                  options={ingredientOptions.map((p) => productOption(p, stockLabel(t, p)))}
                />
                <ProductScanButton label="" className="shrink-0 flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20" products={ingredientOptions} onFound={(p) => updateRow(setRows, i, { ingredientProductId: p.id })} />
              </div>
              <input type="number" className="col-span-3 sm:col-span-2 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm" placeholder={t("inventory.recipe.qtyPerYieldPlaceholder", "Qty per yield")} value={row.qtyPerYield || ""} onChange={(e) => updateRow(setRows, i, { qtyPerYield: Number(e.target.value) })} />
              <UnitSelect units={units} value={row.unit} onChange={(v) => updateRow(setRows, i, { unit: v })} className="col-span-3 sm:col-span-1 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm" />
              <button className="col-span-2 sm:col-span-1 text-xs text-red-400" onClick={() => removeRow(setRows, i)}>{t("inventory.action.removeRow", "Hapus")}</button>
            </div>
          ))}
          <button className="text-xs text-emerald-400" onClick={() => addRow(setRows)}>{t("inventory.recipe.addIngredient", "+ Tambah Bahan")}</button>
        </div>

        <Button onClick={create}>{t("inventory.recipe.saveButton", "Simpan Resep")}</Button>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {recipes.map((r) => (
          <Card key={r.id} className="space-y-2">
            {editingId === r.id ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="text-xs text-neutral-500 space-y-1">
                    <span>{t("inventory.recipe.editProductName", "Nama produk (ikut berubah di tab Produk & Kasir)")}</span>
                    <input className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-sm text-neutral-100" value={editProductName} onChange={(e) => setEditProductName(e.target.value)} />
                  </label>
                  <label className="text-xs text-neutral-500 space-y-1">
                    <span>{t("inventory.recipe.editRecipeName", "Nama resep")}</span>
                    <input className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-sm text-neutral-100" value={editRecipeName} onChange={(e) => setEditRecipeName(e.target.value)} />
                  </label>
                </div>
                <label className="block text-xs text-neutral-500 space-y-1">
                  <span>{t("inventory.recipe.yieldPlaceholder", "Yield (porsi per batch resep)")}</span>
                  <input type="number" className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-sm text-neutral-100" value={editYieldQty} onChange={(e) => setEditYieldQty(Number(e.target.value))} />
                </label>
                {editRows.map((row, i) => (
                  <div key={i} className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-8 sm:col-span-4 flex gap-1">
                      <SearchableSelect
                        className="flex-1 min-w-0"
                        value={row.ingredientProductId}
                        onChange={(v) => updateRow(setEditRows, i, { ingredientProductId: v })}
                        placeholder={t("inventory.recipe.chooseIngredientOption", "Pilih bahan")}
                        options={ingredientOptions.map((p) => productOption(p, stockLabel(t, p)))}
                      />
                      <ProductScanButton label="" className="shrink-0 flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20" products={ingredientOptions} onFound={(p) => updateRow(setEditRows, i, { ingredientProductId: p.id })} />
                    </div>
                    <input type="number" className="col-span-3 sm:col-span-2 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs" value={row.qtyPerYield || ""} onChange={(e) => updateRow(setEditRows, i, { qtyPerYield: Number(e.target.value) })} />
                    <UnitSelect units={units} value={row.unit} onChange={(v) => updateRow(setEditRows, i, { unit: v })} className="col-span-3 sm:col-span-1 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs" />
                    <button className="col-span-2 sm:col-span-1 text-xs text-red-400" onClick={() => removeRow(setEditRows, i)}>X</button>
                  </div>
                ))}
                <button className="text-xs text-emerald-400" onClick={() => addRow(setEditRows)}>{t("inventory.recipe.addIngredient", "+ Tambah Bahan")}</button>
                <div className="flex gap-2">
                  <Button className="text-xs" disabled={savingEdit} onClick={() => saveEdit(r)}>{t("inventory.action.save", "Simpan")}</Button>
                  <button className="text-xs text-neutral-400" onClick={cancelEdit}>{t("inventory.action.cancel", "Batal")}</button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-medium">{productById(r.productId)?.name ?? r.product?.name ?? t("inventory.recipe.deletedProduct", "(produk terhapus)")}</div>
                    <div className="text-xs text-neutral-500">{r.name} · Yield {r.yieldQty}</div>
                    {(() => {
                      const n = servingsAvailable(r);
                      return n === null ? null : (
                        <div className={`text-xs ${n === 0 ? "text-red-400" : "text-sky-400"}`}>
                          {t("inventory.recipe.servingsAvailable", "Stok bahan cukup untuk ±{n} porsi").replace("{n}", String(n))}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge status="available">food</Badge>
                    {canManage && (
                      <div className="flex gap-2 text-xs">
                        <button className="text-emerald-400" onClick={() => startEdit(r)}>{t("inventory.action.edit", "Edit")}</button>
                        <button className="text-red-400" onClick={() => remove(r)}>{t("inventory.recipe.deleteButton", "Hapus")}</button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-xs text-neutral-400 space-y-0.5">
                  {r.ingredients.map((i: any) => {
                    const ing = productById(i.ingredientProductId);
                    return (
                      <div key={i.id} className="flex justify-between gap-2">
                        <span>
                          {ing?.name ?? i.ingredientProduct?.name ?? productName(i.ingredientProductId)}
                          {ing && isStockTracked(ing) && (
                            <span className={`ml-1 text-[10px] ${ing.stockQty <= 0 ? "text-red-400" : ing.stockQty <= ing.lowStockThreshold ? "text-amber-400" : "text-neutral-500"}`}>
                              {t("inventory.recipe.ingredientStock", "(stok {qty} {unit})").replace("{qty}", String(ing.stockQty)).replace("{unit}", ing.unit)}
                            </span>
                          )}
                        </span>
                        <span className="whitespace-nowrap">-{i.qtyPerYield} {i.unit}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="text-xs text-emerald-400 pt-1 border-t border-neutral-800">{t("inventory.recipe.hppPerServing", "HPP per porsi:")} {rupiah(hppEstimate(r))}</div>
              </>
            )}
          </Card>
        ))}
        {recipes.length === 0 && <div className="text-sm text-neutral-500">{t("inventory.recipe.emptyState", "Belum ada resep. Buat resep pertama di atas.")}</div>}
      </div>
    </div>
  );
}

/** Quick supplier purchase for finished/resale F&B products (no recipe/BOM) — transport/parking/other costs get prorated into landed cost, which updates products.costPrice so HPP reflects true cost. */
function SupplierPurchaseTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const { user } = useAuth();
  // Gate: exactly owner/superuser/supervisor/manager by default (see DEFAULT_ROLE_PERMISSIONS in
  // permissions.ts) — narrower than manage_inventory_purchasing (which also covers product/recipe/
  // PO CRUD and isn't granted to supervisor), specifically for the View/Edit/Delete history
  // capability the user asked for on this tab.
  const canManageHistory = hasPermission((user?.role ?? "cashier") as StaffRole, "manage_supplier_purchase_history");
  // Narrower than canManageHistory — owner/superuser only by default. Hard-deletes the row +
  // journal entries entirely, only ever offered on an invoice that's already "cancelled" (see
  // permanentlyDeletePurchaseInvoice for why that guard matters).
  const canPermanentlyDelete = hasPermission((user?.role ?? "cashier") as StaffRole, "permanently_delete_purchase_history");
  const [invoices, setInvoices] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recipeProductIds, setRecipeProductIds] = useState<Set<string>>(new Set());
  const [cashBankAccounts, setCashBankAccounts] = useState<any[]>([]);
  const [supplierId, setSupplierId] = useState("");
  // Tanggal belanja (kalender WIB). Belanja kemarin yang baru dicatat hari ini tetap masuk ke
  // Persediaan, Kas/Utang, dan laporan pada tanggal belanjanya.
  const [purchaseDate, setPurchaseDate] = useState(() => outletDateYmd(new Date()));
  const [itemForm, setItemForm] = useState({ productId: "", qty: 1, unitCost: 0 });
  const [cart, setCart] = useState<{ productId: string; qty: number; unitCost: number }[]>([]);
  const [transportCost, setTransportCost] = useState(0);
  const [parkingCost, setParkingCost] = useState(0);
  const [otherCost, setOtherCost] = useState(0);
  const [paidNow, setPaidNow] = useState(true);
  const [cashBankAccountId, setCashBankAccountId] = useState("");
  const [lastResult, setLastResult] = useState<any>(null);
  // Double/triple-tap on "Simpan Belanja" with no busy guard previously created several identical
  // BLJ-* invoices for the same purchase (the exact bug the user reported with a screenshot) —
  // `submitting` disables the button for the duration of the request, and a themed showAlert
  // confirms the save so the user isn't left guessing whether their first click registered.
  const [submitting, setSubmitting] = useState(false);
  // Pop-up loading selama server memproses (simpan / koreksi / batalkan / hapus permanen belanja).
  // Ditutup begitu server menjawab — sebelum pesan sukses/gagal ditampilkan — supaya tombol OK di
  // pesan itu tidak tertutup modal.
  const [overlay, setOverlay] = useState<null | { message: string; hint: string }>(null);
  const [viewing, setViewing] = useState<{ invoice: any; lines: any[]; isLegacy: boolean; additionalCost: number | null } | null>(null);
  const [editing, setEditing] = useState<{
    invoiceId: string;
    invoiceNumber: string;
    cart: { productId: string; qty: number; unitCost: number }[];
    additionalCost: number;
    reason: string;
    /** Cara bayar setelah koreksi: lunas dari akun kas/bank, hutang, atau ulangi pembayaran sebagian yang lama. */
    payMode: "paid" | "unpaid" | "keep";
    payAccountId: string;
    priorPaid: number;
    originalAmount: number;
  } | null>(null);
  // Draf Belanja Supplier (lihat purchase-draft.ts): simpan otomatis + daftar draf tersimpan.
  const [drafts, setDrafts] = useState<SavedPurchaseDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [editItemForm, setEditItemForm] = useState({ productId: "", qty: 1, unitCost: 0 });
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);

  const load = () => fetchJsonArray(`/api/purchase-invoices?outletId=${outletId}`).then(setInvoices);

  const currentDraft = (): PurchaseDraftData => ({ supplierId, purchaseDate, cart, transportCost, parkingCost, otherCost, paidNow, cashBankAccountId, itemForm });
  const applyDraft = (d: PurchaseDraftData) => {
    setSupplierId(d.supplierId);
    setPurchaseDate(d.purchaseDate || outletDateYmd(new Date()));
    setCart(d.cart);
    setTransportCost(d.transportCost);
    setParkingCost(d.parkingCost);
    setOtherCost(d.otherCost);
    setPaidNow(d.paidNow);
    if (d.cashBankAccountId) setCashBankAccountId(d.cashBankAccountId);
    setItemForm(d.itemForm ?? { productId: "", qty: 1, unitCost: 0 });
  };
  const resetForm = () => {
    setCart([]);
    setSupplierId("");
    setPurchaseDate(outletDateYmd(new Date()));
    setTransportCost(0);
    setParkingCost(0);
    setOtherCost(0);
    setItemForm({ productId: "", qty: 1, unitCost: 0 });
    setActiveDraftId(null);
  };

  // Pulihkan isian terakhir (pindah tab/menu/muat ulang tidak menghapus belanja yang sedang diketik).
  useEffect(() => {
    const saved = loadAutosave(outletId);
    if (saved && !isEmptyDraft(saved)) applyDraft(saved);
    setDrafts(loadDrafts(outletId));
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId]);
  // Simpan otomatis setiap ada perubahan (setelah pemulihan selesai, supaya tidak menimpa dengan form kosong).
  useEffect(() => {
    if (!restored) return;
    saveAutosave(outletId, currentDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, outletId, supplierId, purchaseDate, cart, transportCost, parkingCost, otherCost, paidNow, cashBankAccountId, itemForm]);

  const saveAsDraft = async () => {
    const d = currentDraft();
    if (isEmptyDraft(d)) return showAlert(t("inventory.draft.emptyAlert", "Belum ada isian untuk disimpan sebagai draf."));
    setDrafts(storeDraft(outletId, d, activeDraftId ?? undefined));
    clearAutosave(outletId);
    resetForm();
    await showAlert(t("inventory.draft.savedAlert", "Draf belanja tersimpan di perangkat ini. Lanjutkan kapan saja dari daftar draf."));
  };
  const resumeDraft = async (draft: SavedPurchaseDraft) => {
    if (!isEmptyDraft(currentDraft()) && activeDraftId !== draft.id) {
      const ok = await showConfirm(t("inventory.draft.replaceConfirm", "Isian belanja yang sedang dibuka akan diganti draf ini. Simpan dulu sebagai draf bila masih diperlukan. Lanjutkan?"));
      if (!ok) return;
    }
    applyDraft(draft.data);
    setActiveDraftId(draft.id);
  };
  const deleteDraft = async (draft: SavedPurchaseDraft) => {
    if (!(await showConfirm(t("inventory.draft.deleteConfirm", "Hapus draf ini?"), { tone: "danger" }))) return;
    setDrafts(removeDraft(outletId, draft.id));
    if (activeDraftId === draft.id) setActiveDraftId(null);
  };
  useInventorySync(() => { fetchJsonArray<Product>("/api/products").then(setProducts); });
  useEffect(() => {
    load();
    fetchJsonArray(`/api/suppliers?outletId=${outletId}`).then(setSuppliers);
    fetchJsonArray("/api/products").then(setProducts);
    fetchJsonArray("/api/recipes").then((rows) => setRecipeProductIds(new Set(rows.map((r: any) => r.productId))));
    fetchJsonArray(`/api/cash-bank-accounts?outletId=${outletId}`).then((rows) => {
      setCashBankAccounts(rows);
      setCashBankAccountId((prev) => prev || rows.find((r: any) => r.isDefault)?.id || rows[0]?.id || "");
    });
  }, [outletId]);

  // Any active product NOT made via a recipe/BOM is fair game to "buy" here — this used to be
  // hardcoded to a 7-category whitelist (food/drink/coffee/snack/dessert/merchandise/accessory),
  // silently excluding raw_material/device_rental/other and any future category, which is why
  // e.g. Bahan Baku (raw_material) never showed up in this dropdown even though outlets legitimately
  // buy raw ingredients from suppliers too. The ONLY thing that still has to stay excluded is a
  // product that IS a recipe/BOM's finished output — its cost is meant to come from the recipe's
  // ingredient costs, not a manually-entered purchase price, so letting a supplier purchase
  // overwrite its costPrice here would silently fight with the recipe-costing system elsewhere.
  const resaleProducts = products.filter((p) => !recipeProductIds.has(p.id) && p.isActive);

  const itemsSubtotal = cart.reduce((s, c) => s + c.qty * c.unitCost, 0);
  const grandTotal = itemsSubtotal + transportCost + parkingCost + otherCost;

  // Metode harga modal outlet + pratinjau harga modal baru per produk sebelum disimpan. Rumus
  // pratinjau sama untuk kedua metode: (stok × harga modal + qty × harga landed) ÷ (stok + qty) —
  // pada FIFO itu adalah rata-rata lapisan tersisa; bedanya ada di HPP saat barang terjual.
  const [costInfo, setCostInfo] = useState<CostMethodInfo | null>(null);
  const loadCostInfo = () => {
    fetchJsonObject<CostMethodInfo>("/api/inventory/cost-method").then(setCostInfo);
  };
  useEffect(loadCostInfo, []);
  const extraCosts = transportCost + parkingCost + otherCost;
  const costPreview = useMemo(() => {
    const byProduct = new Map<string, { qty: number; value: number }>();
    for (const c of cart) {
      const share = itemsSubtotal > 0 ? (c.qty * c.unitCost) / itemsSubtotal : 1 / cart.length;
      const cur = byProduct.get(c.productId) ?? { qty: 0, value: 0 };
      byProduct.set(c.productId, { qty: cur.qty + c.qty, value: cur.value + c.qty * c.unitCost + extraCosts * share });
    }
    return [...byProduct].map(([productId, v]) => {
      const prod = products.find((x) => x.id === productId);
      const stock = Math.max(0, prod?.stockQty ?? 0);
      const oldCost = prod?.costPrice ?? 0;
      const landed = v.qty > 0 ? v.value / v.qty : 0;
      const newCost = stock + v.qty > 0 ? (stock * oldCost + v.value) / (stock + v.qty) : landed;
      const oldest = costInfo?.method === "fifo" ? costInfo.layers.find((l) => l.productId === productId) : undefined;
      return { productId, name: prod?.name ?? "-", unit: prod?.unit ?? "", stock, oldCost, landed, newCost, nextOutCost: oldest ? oldest.unitCost : landed };
    });
  }, [cart, products, itemsSubtotal, extraCosts, costInfo]);

  const addToCart = () => {
    // Used to return silently here, so a purchase entered without a price (or without a product)
    // just "didn't add" with no explanation — say why instead.
    if (!itemForm.productId) return showAlert(t("inventory.supplierPurchase.chooseProductAlert", "Pilih produk dulu."));
    if (!itemForm.qty || itemForm.qty <= 0) return showAlert(t("inventory.supplierPurchase.qtyAlert", "Qty harus lebih dari 0."));
    if (itemForm.unitCost <= 0) return showAlert(t("inventory.supplierPurchase.unitCostAlert", "Isi harga beli per unit — harga ini yang menjadi dasar HPP produk."));
    setCart((prev) => [...prev, { ...itemForm }]);
    setItemForm({ productId: "", qty: 1, unitCost: 0 });
  };

  const removeFromCart = (i: number) => setCart((prev) => prev.filter((_, idx) => idx !== i));

  const submit = async () => {
    if (submitting) return; // busy guard — see the `submitting` state doc comment above
    if (!supplierId) return showAlert(t("inventory.supplierPurchase.chooseSupplierAlert", "Pilih supplier dulu."));
    if (cart.length === 0) return showAlert(t("inventory.supplierPurchase.needItemAlert", "Tambah minimal 1 item belanja."));
    if (paidNow && cashBankAccounts.length > 0 && !cashBankAccountId) {
      return showAlert(t("inventory.supplierPurchase.chooseCashBankAlert", "Pilih sumber kas/bank yang dipakai untuk membayar belanja ini."));
    }
    setSubmitting(true);
    setOverlay({
      message: t("inventory.supplierPurchase.savingOverlay", "Menyimpan belanja..."),
      hint: t("inventory.supplierPurchase.savingOverlayHint", "Mencatat faktur, menambah stok, menghitung harga modal, dan membuat jurnal. Jangan tutup atau muat ulang halaman ini."),
    });
    try {
      const res = await fetch("/api/supplier-purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outletId, supplierId, purchaseDate, items: cart, transportCost, parkingCost, otherCost, paidNow, cashBankAccountId: paidNow ? cashBankAccountId : undefined }),
      });
      const data = await res.json().catch(() => ({ error: t("inventory.supplierPurchase.serverError", "Server tidak merespons dengan benar. Cek daftar belanja sebelum mencoba lagi.") }));
      setOverlay(null);
      if (!res.ok) return showAlert(data.error);
      setLastResult(data);
      clearAutosave(outletId);
      if (activeDraftId) setDrafts(removeDraft(outletId, activeDraftId));
      setActiveDraftId(null);
      // Refresh products (new harga modal) and FIFO layers so the result card shows real numbers.
      fetchJsonArray<Product>("/api/products").then(setProducts);
      loadCostInfo();
      setCart([]);
      setPurchaseDate(outletDateYmd(new Date()));
      setTransportCost(0);
      setParkingCost(0);
      setOtherCost(0);
      load();
      // Explicit "saved" confirmation the user asked for, on top of the result card below — the
      // double-tap bug happened because nothing told the user their first click had already
      // worked, so they kept clicking.
      await showAlert(t("inventory.supplierPurchase.savedNotification", "Belanja {invoiceNumber} berhasil tersimpan.").replace("{invoiceNumber}", data.invoice.invoiceNumber));
    } catch (err) {
      setOverlay(null);
      showAlert(t("inventory.supplierPurchase.networkError", "Gagal menghubungi server: {pesan}. Cek daftar belanja sebelum mencoba lagi — bisa jadi sudah tersimpan.").replace("{pesan}", err instanceof Error ? err.message : String(err)));
    } finally {
      setOverlay(null);
      setSubmitting(false);
    }
  };

  const openView = async (invoiceId: string) => {
    const data = await fetchJsonObject<{ invoice: any; lines: any[]; isLegacy: boolean; additionalCost: number | null }>(`/api/purchase-invoices/${invoiceId}`);
    if (data) setViewing(data);
  };

  const openEdit = async (invoiceId: string, invoiceNumber: string) => {
    const data = await fetchJsonObject<{ invoice: any; lines: any[]; isLegacy: boolean; additionalCost: number | null; payment?: { paidTotal: number; cashBankAccountId: string | null } }>(`/api/purchase-invoices/${invoiceId}`);
    if (!data) return;
    if (data.isLegacy) {
      return showAlert(t("inventory.supplierPurchase.legacyNoEdit", "Invoice ini dibuat sebelum fitur edit tersedia, jadi rinciannya tidak bisa dipastikan ulang — hanya bisa dilihat atau dibatalkan."));
    }
    const paidTotal = data.payment?.paidTotal ?? data.invoice?.paidAmount ?? 0;
    const amount = data.invoice?.amount ?? 0;
    const defaultAccount = data.payment?.cashBankAccountId || cashBankAccounts.find((r: any) => r.isDefault)?.id || cashBankAccounts[0]?.id || "";
    setEditing({
      invoiceId,
      invoiceNumber,
      cart: data.lines.map((l: any) => ({ productId: l.productId, qty: l.qty, unitCost: l.unitCost })),
      additionalCost: data.additionalCost ?? 0,
      reason: "",
      payMode: paidTotal <= 0 ? "unpaid" : paidTotal >= amount - 1 ? "paid" : "keep",
      payAccountId: defaultAccount,
      priorPaid: paidTotal,
      originalAmount: amount,
    });
  };

  const addEditItem = () => {
    if (!editing || !editItemForm.productId || !editItemForm.qty || editItemForm.unitCost <= 0) return;
    setEditing({ ...editing, cart: [...editing.cart, { ...editItemForm }] });
    setEditItemForm({ productId: "", qty: 1, unitCost: 0 });
  };
  const removeEditItem = (i: number) => {
    if (!editing) return;
    setEditing({ ...editing, cart: editing.cart.filter((_, idx) => idx !== i) });
  };
  // Ubah jumlah/harga satu baris langsung di daftar item (tidak perlu hapus lalu tambah ulang).
  const updateEditItem = (i: number, patch: Partial<{ qty: number; unitCost: number }>) => {
    if (!editing) return;
    setEditing({ ...editing, cart: editing.cart.map((c, idx) => (idx === i ? { ...c, ...patch } : c)) });
  };

  const submitEdit = async () => {
    if (!editing || busyInvoiceId) return;
    if (editing.cart.length === 0) return showAlert(t("inventory.supplierPurchase.needItemAlert", "Tambah minimal 1 item belanja."));
    // Stok dicatat bilangan bulat — qty pecahan/0 ditolak di sini, bukan dibulatkan diam-diam di server.
    if (editing.cart.some((c) => !Number.isInteger(c.qty) || c.qty < 1)) return showAlert(t("inventory.supplierPurchase.qtyInvalid", "Qty tiap item harus bilangan bulat 1 atau lebih."));
    if (editing.cart.some((c) => !Number.isFinite(c.unitCost) || c.unitCost < 0)) return showAlert(t("inventory.supplierPurchase.costInvalid", "Harga beli tiap item harus diisi dan tidak boleh negatif."));
    if (editing.payMode === "paid" && !editing.payAccountId) return showAlert(t("inventory.supplierPurchase.chooseCashBankAlert", "Pilih sumber kas/bank yang dipakai untuk membayar belanja ini."));
    setBusyInvoiceId(editing.invoiceId);
    setOverlay({
      message: t("inventory.supplierPurchase.editingOverlay", "Menyimpan koreksi invoice..."),
      hint: t("inventory.supplierPurchase.editingOverlayHint", "Membalik stok & jurnal lama lalu mencatat ulang. Jangan tutup halaman ini."),
    });
    try {
      // Unit prices + ongkos only — the server prorates the ongkos into each line's landed cost
      // (HPP). Sending landedUnitCost = unitCost here used to drop the invoice's ongkos on every edit.
      const lines = editing.cart.map((c) => ({ productId: c.productId, qty: c.qty, unitCost: c.unitCost }));
      const res = await fetch(`/api/purchase-invoices/${editing.invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines,
          additionalCost: editing.additionalCost,
          reason: editing.reason || undefined,
          payment: editing.payMode === "paid" ? { mode: "paid", cashBankAccountId: editing.payAccountId } : { mode: editing.payMode },
        }),
      });
      const data = await res.json().catch(() => ({ error: t("inventory.supplierPurchase.serverError", "Server tidak merespons dengan benar. Cek daftar belanja sebelum mencoba lagi.") }));
      setOverlay(null);
      if (!res.ok) return showAlert(data.error);
      setEditing(null);
      load();
      fetchJsonArray<Product>("/api/products").then(setProducts);
      await showAlert(t("inventory.supplierPurchase.editSaved", "Koreksi invoice {invoiceNumber} tersimpan.").replace("{invoiceNumber}", editing.invoiceNumber));
    } catch (err) {
      setOverlay(null);
      showAlert(t("inventory.supplierPurchase.networkError", "Gagal menghubungi server: {pesan}. Cek daftar belanja sebelum mencoba lagi — bisa jadi sudah tersimpan.").replace("{pesan}", err instanceof Error ? err.message : String(err)));
      load();
    } finally {
      setOverlay(null);
      setBusyInvoiceId(null);
    }
  };

  const deleteInvoice = async (invoiceId: string, invoiceNumber: string) => {
    const ok = await showConfirm(
      t("inventory.supplierPurchase.confirmDelete", 'Batalkan invoice "{n}"? Stok, HPP, dan jurnal yang terkait akan dikembalikan seperti sebelum invoice ini dibuat. Tidak bisa dibatalkan lagi setelah ini.').replace("{n}", invoiceNumber),
      { tone: "danger" }
    );
    if (!ok) return;
    setBusyInvoiceId(invoiceId);
    setOverlay({
      message: t("inventory.supplierPurchase.cancellingOverlay", "Membatalkan invoice..."),
      hint: t("inventory.supplierPurchase.cancellingOverlayHint", "Mengembalikan stok, harga modal, dan jurnal. Jangan tutup halaman ini."),
    });
    try {
      const res = await fetch(`/api/purchase-invoices/${invoiceId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Dibatalkan dari tab Belanja Supplier" }),
      });
      const data = await res.json().catch(() => ({}));
      setOverlay(null);
      if (!res.ok) return showAlert(data.error ?? t("inventory.invoice.cancelFailed", "Gagal membatalkan invoice."));
      load();
      fetchJsonArray<Product>("/api/products").then(setProducts);
    } catch (err) {
      setOverlay(null);
      showAlert(t("inventory.supplierPurchase.networkError", "Gagal menghubungi server: {pesan}. Cek daftar belanja sebelum mencoba lagi — bisa jadi sudah tersimpan.").replace("{pesan}", err instanceof Error ? err.message : String(err)));
      load();
    } finally {
      setOverlay(null);
      setBusyInvoiceId(null);
    }
  };

  const purgeInvoice = async (invoiceId: string, invoiceNumber: string) => {
    const ok = await showConfirm(
      t(
        "inventory.supplierPurchase.confirmPurge",
        'Hapus PERMANEN invoice "{n}"? Ini beda dari "Hapus" biasa — baris invoice, item, stock movement, DAN jurnal akuntansinya (termasuk jurnal void-nya) akan hilang total dari database, tidak bisa dilihat atau dikembalikan lagi selamanya. Hanya gunakan untuk data duplikat/salah input yang sudah dipastikan tidak diperlukan.'
      ).replace("{n}", invoiceNumber),
      { tone: "danger" }
    );
    if (!ok) return;
    setBusyInvoiceId(invoiceId);
    setOverlay({
      message: t("inventory.supplierPurchase.purgingOverlay", "Menghapus invoice permanen..."),
      hint: t("inventory.supplierPurchase.purgingOverlayHint", "Jangan tutup halaman ini."),
    });
    try {
      const res = await fetch(`/api/purchase-invoices/${invoiceId}/purge`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      setOverlay(null);
      if (!res.ok) return showAlert(data.error ?? t("inventory.invoice.deleteFailed", "Gagal menghapus invoice."));
      load();
    } catch (err) {
      setOverlay(null);
      showAlert(t("inventory.supplierPurchase.networkError", "Gagal menghubungi server: {pesan}. Cek daftar belanja sebelum mencoba lagi — bisa jadi sudah tersimpan.").replace("{pesan}", err instanceof Error ? err.message : String(err)));
      load();
    } finally {
      setOverlay(null);
      setBusyInvoiceId(null);
    }
  };

  return (
    <div className="space-y-4">
      {overlay && <ProcessingOverlay message={overlay.message} hint={overlay.hint} elapsedLabel={t("inventory.supplierPurchase.elapsed", "{s} detik berjalan…")} />}
      <CostMethodCard info={costInfo} onChanged={() => { loadCostInfo(); fetchJsonArray<Product>("/api/products").then(setProducts); }} />
      <Card className="space-y-3">
        <h2 className="font-medium">{t("inventory.supplierPurchase.title", "Belanja Supplier")}</h2>
        <p className="text-xs text-neutral-500">
          {t(
            "inventory.supplierPurchase.description",
            "Catat pembelian produk apa pun dari supplier/toko — makanan, minuman, snack, bahan baku, aksesoris, dll (kecuali produk hasil resep/BOM, yang biaya modalnya otomatis dari bahan-bahannya). Ongkos transport, parkir, dan lain-lain otomatis dibagi rata ke harga modal (HPP) tiap item."
          )}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-1 sm:col-span-2">
            <div className="text-xs text-neutral-500">{t("inventory.supplierPurchase.supplierLabel", "Supplier")}</div>
            <select className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">{t("inventory.option.chooseSupplier", "Pilih supplier")}</option>
              {selectableSuppliers(suppliers, supplierId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <div className="text-xs text-neutral-500">{t("inventory.supplierPurchase.dateLabel", "Tanggal belanja")}</div>
            <input
              type="date"
              className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm"
              value={purchaseDate}
              max={outletDateYmd(new Date())}
              onChange={(e) => setPurchaseDate(e.target.value || outletDateYmd(new Date()))}
            />
          </label>
        </div>
        {purchaseDate !== outletDateYmd(new Date()) && (
          <div className="text-xs text-amber-400">
            {t("inventory.supplierPurchase.backdateHint", "Belanja dicatat pada {date} — stok, harga modal, kas/utang, dan jurnal memakai tanggal ini. Kalau periode itu sudah ditutup, jurnalnya jatuh ke hari ini.").replace(
              "{date}",
              new Date(`${purchaseDate}T12:00:00+07:00`).toLocaleDateString(DATE_LOCALE[lang], { day: "numeric", month: "long", year: "numeric" })
            )}
          </div>
        )}
        {suppliers.length === 0 && <div className="text-xs text-amber-400">{t("inventory.supplierPurchase.noSupplierHint", 'Belum ada supplier — tambah dulu di tab "Supplier".')}</div>}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="col-span-2 flex gap-1">
            <SearchableSelect
              className="flex-1 min-w-0"
              value={itemForm.productId}
              onChange={(v) => setItemForm({ ...itemForm, productId: v })}
              placeholder={t("inventory.option.chooseProduct", "Pilih produk")}
              options={resaleProducts.map((p) => productOption(p, stockLabel(t, p)))}
            />
            <ProductScanButton label="" className="shrink-0 flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20" products={resaleProducts} onFound={(p) => setItemForm((f) => ({ ...f, productId: p.id, unitCost: f.unitCost || p.costPrice || 0 }))} />
          </div>
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.qty", "Qty")} value={itemForm.qty} onChange={(e) => setItemForm({ ...itemForm, qty: Number(e.target.value) })} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.unitCost", "Harga beli/unit")} value={itemForm.unitCost || ""} onChange={(e) => setItemForm({ ...itemForm, unitCost: Number(e.target.value) })} />
        </div>
        <Button variant="secondary" className="text-xs" onClick={addToCart}>{t("inventory.action.addItem", "+ Tambah Item")}</Button>

        {cart.length > 0 && (
          <div className="rounded-lg border border-neutral-700 p-2 space-y-1 text-xs">
            {cart.map((c, i) => (
              <div key={i} className="flex justify-between items-center">
                <span>{products.find((p) => p.id === c.productId)?.name} x{c.qty} {products.find((p) => p.id === c.productId)?.unit} @ {rupiah(c.unitCost)} = {rupiah(c.qty * c.unitCost)}</span>
                <button className="text-red-400" onClick={() => removeFromCart(i)}>{t("inventory.cart.removeItem", "Hapus")}</button>
              </div>
            ))}
          </div>
        )}

        {costPreview.length > 0 && (
          <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-2 text-xs space-y-1 overflow-x-auto">
            <div className="font-medium text-sky-300">
              {t("inventory.supplierPurchase.costPreviewTitle", "Pratinjau harga modal di tab Produk ({method})").replace(
                "{method}",
                costInfo?.method === "fifo" ? "FIFO" : t("inventory.costMethod.averageShort", "rata-rata tertimbang")
              )}
            </div>
            <table className="w-full min-w-[520px]">
              <thead>
                <tr className="text-left text-neutral-500">
                  <th className="py-0.5">{t("inventory.product.table.name", "Produk")}</th>
                  <th className="text-right">{t("inventory.supplierPurchase.previewNow", "Modal sekarang")}</th>
                  <th className="text-right">{t("inventory.supplierPurchase.previewLanded", "Harga + ongkos")}</th>
                  <th className="text-right">{t("inventory.supplierPurchase.previewNew", "Modal baru")}</th>
                  {costInfo?.method === "fifo" && <th className="text-right">{t("inventory.supplierPurchase.previewNextOut", "HPP jual berikutnya")}</th>}
                </tr>
              </thead>
              <tbody>
                {costPreview.map((r) => (
                  <tr key={r.productId}>
                    <td className="py-0.5">{r.name} <span className="text-neutral-500">({t("inventory.supplierPurchase.previewStock", "stok {n}").replace("{n}", String(r.stock))})</span></td>
                    <td className="text-right text-neutral-400">{rupiah(r.oldCost)}</td>
                    <td className="text-right">{rupiah(r.landed)}</td>
                    <td className="text-right font-medium text-emerald-300">{rupiah(r.newCost)}</td>
                    {costInfo?.method === "fifo" && <td className="text-right">{rupiah(r.nextOutCost)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-neutral-500">
              {costInfo?.method === "fifo"
                ? t("inventory.supplierPurchase.previewFifoNote", "FIFO: stok lama terjual lebih dulu dengan harganya sendiri; harga belanja ini baru menjadi HPP setelah lapisan lama habis.")
                : t("inventory.supplierPurchase.previewAvgNote", "Rata-rata: harga belanja ini dicampur dengan stok yang ada; semua penjualan berikutnya memakai modal baru.")}
            </p>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.transportCost", "Ongkos transport")}
            value={transportCost || ""} onChange={(e) => setTransportCost(Number(e.target.value))} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.parkingCost", "Parkir")}
            value={parkingCost || ""} onChange={(e) => setParkingCost(Number(e.target.value))} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.otherCost", "Lain-lain")}
            value={otherCost || ""} onChange={(e) => setOtherCost(Number(e.target.value))} />
        </div>

        <div className="rounded-lg bg-neutral-800/60 px-3 py-2 text-xs space-y-1">
          <div className="flex justify-between"><span className="text-neutral-500">{t("inventory.supplierPurchase.subtotalLabel", "Subtotal barang")}</span><span>{rupiah(itemsSubtotal)}</span></div>
          <div className="flex justify-between"><span className="text-neutral-500">{t("inventory.supplierPurchase.costsLabel", "Ongkos (transport+parkir+lain-lain)")}</span><span>{rupiah(transportCost + parkingCost + otherCost)}</span></div>
          <div className="flex justify-between font-semibold pt-1 border-t border-neutral-700"><span>{t("inventory.supplierPurchase.totalLabel", "Total Belanja")}</span><span>{rupiah(grandTotal)}</span></div>
        </div>

        <label className="flex items-center gap-2 text-xs text-neutral-400">
          <input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} /> {t("inventory.supplierPurchase.paidNowLabel", "Dibayar cash sekarang (uncheck = hutang ke supplier)")}
        </label>

        {paidNow && (
          <div className="space-y-1">
            <label className="text-xs text-neutral-500">{t("inventory.supplierPurchase.cashSourceLabel", "Sumber kas/bank yang dipakai bayar")}</label>
            {cashBankAccounts.length > 0 ? (
              <SearchableSelect
                value={cashBankAccountId}
                onChange={setCashBankAccountId}
                placeholder={t("inventory.supplierPurchase.cashSourcePlaceholder", "Pilih akun kas/bank")}
                options={cashBankAccounts.map((c: any) => ({ value: c.id, label: c.name }))}
              />
            ) : (
              <div className="text-xs text-amber-400">{t("inventory.supplierPurchase.noCashBankHint", "Belum ada akun kas/bank dikonfigurasi — akan pakai default sistem.")}</div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={submit} disabled={submitting}>
            {submitting ? t("inventory.supplierPurchase.saving", "Menyimpan...") : t("inventory.supplierPurchase.saveButton", "Simpan Belanja — {amount}").replace("{amount}", rupiah(grandTotal))}
          </Button>
          <Button variant="secondary" onClick={saveAsDraft} disabled={submitting}>
            {t("inventory.draft.saveButton", "Simpan Draft")}
          </Button>
          {(cart.length > 0 || supplierId) && (
            <Button
              variant="ghost"
              className="text-xs"
              disabled={submitting}
              onClick={async () => {
                if (!(await showConfirm(t("inventory.draft.clearConfirm", "Kosongkan form belanja? Isian yang belum disimpan sebagai draf akan hilang."), { tone: "danger" }))) return;
                clearAutosave(outletId);
                resetForm();
              }}
            >
              {t("inventory.draft.clearButton", "Kosongkan")}
            </Button>
          )}
        </div>
        <p className="text-[11px] text-neutral-500">
          {activeDraftId
            ? t("inventory.draft.editingDraft", "Sedang melanjutkan draf — tekan Simpan Draft untuk memperbarui draf ini.")
            : t("inventory.draft.autosaveNote", "Isian tersimpan otomatis di perangkat ini — aman pindah tab (mis. menambah produk baru) lalu kembali.")}
        </p>
      </Card>

      {drafts.length > 0 && (
        <Card className="space-y-2 text-xs">
          <h3 className="text-sm font-medium">{t("inventory.draft.listTitle", "Draf belanja ({n})").replace("{n}", String(drafts.length))}</h3>
          <div className="divide-y divide-neutral-800">
            {drafts.map((d) => (
              <div key={d.id} className={`flex flex-wrap items-center justify-between gap-2 py-1.5 ${activeDraftId === d.id ? "text-amber-200" : ""}`}>
                <div>
                  <div className="font-medium">
                    {suppliers.find((s) => s.id === d.data.supplierId)?.name ?? t("inventory.draft.noSupplier", "Tanpa supplier")} · {rupiah(draftTotal(d.data))}
                  </div>
                  <div className="text-neutral-500">
                    {t("inventory.draft.itemsCount", "{n} item").replace("{n}", String(d.data.cart.length))} · {t("inventory.draft.savedAt", "disimpan {date}").replace("{date}", new Date(d.savedAt).toLocaleString(DATE_LOCALE[lang], { dateStyle: "medium", timeStyle: "short" }))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" className="text-xs px-2 py-1" onClick={() => resumeDraft(d)}>{t("inventory.draft.resume", "Lanjutkan")}</Button>
                  <Button variant="ghost" className="text-xs px-2 py-1 text-red-400" onClick={() => deleteDraft(d)}>{t("inventory.cart.removeItem", "Hapus")}</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {lastResult && (
        <Card className="border-emerald-500/40 text-xs space-y-1">
          <div className="font-medium text-sm mb-1">
            {t("inventory.supplierPurchase.savedResult", "Belanja tersimpan — {invoiceNumber}").replace("{invoiceNumber}", lastResult.invoice.invoiceNumber)}
            <span className="ml-2 text-xs font-normal text-neutral-400">{new Date(lastResult.invoice.invoiceDate).toLocaleDateString(DATE_LOCALE[lang], { day: "numeric", month: "long", year: "numeric" })}</span>
          </div>
          {lastResult.lineBreakdown.map((l: any, i: number) => (
            <div key={i} className="flex justify-between">
              <span>{products.find((p) => p.id === l.productId)?.name} — {t("inventory.supplierPurchase.landedLabel", "harga + ongkos per unit")} {rupiah(l.landedUnitCost)}</span>
              <span>{t("inventory.supplierPurchase.nowCost", "Harga modal sekarang")}: <b>{rupiah(products.find((p) => p.id === l.productId)?.costPrice ?? 0)}</b></span>
            </div>
          ))}
        </Card>
      )}

      {viewing && (
        <Card className="space-y-2 border-cyan-500/40 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm">{t("inventory.supplierPurchase.viewHeading", "Detail Invoice {invoiceNumber}").replace("{invoiceNumber}", viewing.invoice.invoiceNumber ?? viewing.invoice.id.slice(0, 8))}</h3>
            <div className="flex items-center gap-3">
              {canManageHistory && !viewing.isLegacy && viewing.invoice.status !== "cancelled" && (
                <Button
                  variant="secondary"
                  className="text-xs"
                  disabled={busyInvoiceId !== null}
                  onClick={() => {
                    const inv = viewing.invoice;
                    setViewing(null);
                    void openEdit(inv.id, inv.invoiceNumber ?? inv.id.slice(0, 8));
                  }}
                >
                  {t("inventory.supplierPurchase.editFromView", "Edit jumlah & harga")}
                </Button>
              )}
              <button className="text-neutral-500" onClick={() => setViewing(null)}>{t("accounting.common.cancel", "Batal")}</button>
            </div>
          </div>
          {viewing.isLegacy && <div className="text-amber-400">{t("inventory.supplierPurchase.legacyHint", "Invoice lama — rincian item direkonstruksi dari catatan stok, bukan data invoice asli.")}</div>}
          {viewing.isLegacy && viewing.lines.some((l) => l.unitCost == null) && (
            <div className="text-neutral-400">{t("inventory.supplierPurchase.legacyCostHint", "Invoice ini dibuat sebelum harga per item disimpan, jadi harga per item tidak bisa ditampilkan. Total belanja tetap benar, dan HPP produk sudah diperbarui saat belanja ini dicatat.")}</div>
          )}
          {!viewing.isLegacy && (viewing.additionalCost ?? 0) > 0 && (
            <div className="flex justify-between text-neutral-400"><span>{t("inventory.supplierPurchase.costsLabel", "Ongkos (transport+parkir+lain-lain)")}</span><span>{rupiah(viewing.additionalCost ?? 0)} ({t("inventory.supplierPurchase.includedInCost", "sudah termasuk di HPP")})</span></div>
          )}
          <div className="space-y-1">
            {viewing.lines.map((l, i) => (
              <div key={i} className="flex justify-between">
                <span>{products.find((p) => p.id === l.productId)?.name ?? l.productId} x{l.qty}</span>
                <span>
                  {l.unitCost == null
                    ? <span className="text-neutral-500">{t("inventory.supplierPurchase.costNotRecorded", "harga tidak tercatat")}</span>
                    : <>{rupiah(l.unitCost)} → {t("inventory.supplierPurchase.landedCostShort", "HPP")} {rupiah(l.landedUnitCost)}</>}
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-between font-semibold pt-1 border-t border-neutral-700"><span>{t("inventory.supplierPurchase.totalLabel", "Total Belanja")}</span><span>{rupiah(viewing.invoice.amount)}</span></div>
        </Card>
      )}

      {editing && (
        <Card className="space-y-3 border-amber-500/40 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm">{t("inventory.supplierPurchase.editHeading", "Edit Invoice {invoiceNumber}").replace("{invoiceNumber}", editing.invoiceNumber)}</h3>
            <button className="text-neutral-500" onClick={() => setEditing(null)}>{t("accounting.common.cancel", "Batal")}</button>
          </div>
          <p className="text-neutral-500">{t("inventory.supplierPurchase.editHint", "Ubah item/qty/harga di bawah lalu simpan — stok, HPP, dan jurnal lama akan otomatis dikoreksi.")}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="col-span-2 flex gap-1">
              <SearchableSelect
                className="flex-1 min-w-0"
                value={editItemForm.productId}
                onChange={(v) => setEditItemForm({ ...editItemForm, productId: v })}
                placeholder={t("inventory.option.chooseProduct", "Pilih produk")}
                options={resaleProducts.map((p) => productOption(p, stockLabel(t, p)))}
              />
              <ProductScanButton label="" className="shrink-0 flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20" products={resaleProducts} onFound={(p) => setEditItemForm((f) => ({ ...f, productId: p.id, unitCost: f.unitCost || p.costPrice || 0 }))} />
            </div>
            <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2" placeholder={t("inventory.placeholder.qty", "Qty")} value={editItemForm.qty} onChange={(e) => setEditItemForm({ ...editItemForm, qty: Number(e.target.value) })} />
            <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2" placeholder={t("inventory.placeholder.unitCost", "Harga beli/unit")} value={editItemForm.unitCost || ""} onChange={(e) => setEditItemForm({ ...editItemForm, unitCost: Number(e.target.value) })} />
          </div>
          <Button variant="secondary" className="text-xs" onClick={addEditItem}>{t("inventory.action.addItem", "+ Tambah Item")}</Button>

          <div className="rounded-lg border border-neutral-700 p-2 space-y-1">
            {editing.cart.map((c, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 border-b border-neutral-800/70 py-1 last:border-b-0">
                <span className="min-w-[140px] flex-1">{products.find((p) => p.id === c.productId)?.name ?? c.productId}</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  aria-label={t("inventory.placeholder.qty", "Qty")}
                  className={`w-20 rounded-lg bg-neutral-800 border px-2 py-1 ${!Number.isInteger(c.qty) || c.qty < 1 ? "border-red-500/70" : "border-neutral-700"}`}
                  value={Number.isFinite(c.qty) ? c.qty : ""}
                  onChange={(e) => updateEditItem(i, { qty: e.target.value === "" ? NaN : Number(e.target.value) })}
                  onWheel={(e) => e.currentTarget.blur()}
                />
                <span className="text-neutral-500">×</span>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  aria-label={t("inventory.placeholder.unitCost", "Harga beli/unit")}
                  className={`w-28 rounded-lg bg-neutral-800 border px-2 py-1 ${!Number.isFinite(c.unitCost) || c.unitCost < 0 ? "border-red-500/70" : "border-neutral-700"}`}
                  value={Number.isFinite(c.unitCost) ? c.unitCost : ""}
                  onChange={(e) => updateEditItem(i, { unitCost: e.target.value === "" ? NaN : Number(e.target.value) })}
                  onWheel={(e) => e.currentTarget.blur()}
                />
                <span className="w-28 text-right">= {rupiah((Number.isFinite(c.qty) ? c.qty : 0) * (Number.isFinite(c.unitCost) ? c.unitCost : 0))}</span>
                <button className="text-red-400" onClick={() => removeEditItem(i)}>{t("inventory.cart.removeItem", "Hapus")}</button>
              </div>
            ))}
            {editing.cart.length === 0 && <div className="text-neutral-500">{t("inventory.supplierPurchase.editEmptyCart", "Belum ada item.")}</div>}
          </div>

          <div className="grid grid-cols-2 gap-2 items-center">
            <label className="text-neutral-400">{t("inventory.supplierPurchase.costsLabel", "Ongkos (transport+parkir+lain-lain)")}</label>
            <input type="number" min={0} className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2" value={editing.additionalCost || ""} placeholder="0" onChange={(e) => setEditing({ ...editing, additionalCost: Math.max(0, Number(e.target.value) || 0) })} />
          </div>
          <div className="flex justify-between font-semibold">
            <span>{t("inventory.supplierPurchase.totalLabel", "Total Belanja")}</span>
            <span>{rupiah(editing.cart.reduce((s, c) => s + (Number.isFinite(c.qty) ? c.qty : 0) * (Number.isFinite(c.unitCost) ? c.unitCost : 0), 0) + editing.additionalCost)}</span>
          </div>

          <div className="space-y-2 rounded-lg border border-neutral-700 p-2">
            <div className="text-neutral-400">{t("inventory.supplierPurchase.editPaymentTitle", "Pembayaran setelah koreksi")}</div>
            <label className="flex items-center gap-2">
              <input type="radio" name="edit-pay" checked={editing.payMode === "paid"} onChange={() => setEditing({ ...editing, payMode: "paid" })} />
              {t("inventory.supplierPurchase.editPayPaid", "Lunas dibayar dari kas/bank")}
            </label>
            {editing.payMode === "paid" && (
              <div className="space-y-1 pl-5">
                <label className="text-neutral-500">{t("inventory.supplierPurchase.cashSourceLabel", "Sumber kas/bank yang dipakai bayar")}</label>
                {cashBankAccounts.length > 0 ? (
                  <SearchableSelect
                    value={editing.payAccountId}
                    onChange={(v) => setEditing({ ...editing, payAccountId: v })}
                    placeholder={t("inventory.supplierPurchase.cashSourcePlaceholder", "Pilih akun kas/bank")}
                    options={cashBankAccounts.map((c: any) => ({ value: c.id, label: c.name }))}
                  />
                ) : (
                  <div className="text-amber-400">{t("inventory.supplierPurchase.noCashBankHint", "Belum ada akun kas/bank dikonfigurasi — akan pakai default sistem.")}</div>
                )}
              </div>
            )}
            <label className="flex items-center gap-2">
              <input type="radio" name="edit-pay" checked={editing.payMode === "unpaid"} onChange={() => setEditing({ ...editing, payMode: "unpaid" })} />
              {t("inventory.supplierPurchase.editPayUnpaid", "Belum dibayar (hutang ke supplier)")}
            </label>
            {editing.priorPaid > 0 && editing.priorPaid < editing.originalAmount - 1 && (
              <label className="flex items-center gap-2">
                <input type="radio" name="edit-pay" checked={editing.payMode === "keep"} onChange={() => setEditing({ ...editing, payMode: "keep" })} />
                {t("inventory.supplierPurchase.editPayKeep", "Tetap dibayar sebagian ({amount}), sisanya hutang").replace("{amount}", rupiah(editing.priorPaid))}
              </label>
            )}
          </div>

          <input
            className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2"
            placeholder={t("inventory.supplierPurchase.editReasonPlaceholder", "Alasan koreksi (opsional)")}
            value={editing.reason}
            onChange={(e) => setEditing({ ...editing, reason: e.target.value })}
          />

          <div className="flex gap-2">
            <Button onClick={submitEdit} disabled={busyInvoiceId === editing.invoiceId}>
              {busyInvoiceId === editing.invoiceId ? t("accounting.common.processing", "Memproses...") : t("inventory.supplierPurchase.saveEditButton", "Simpan Koreksi")}
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>{t("accounting.common.cancel", "Batal")}</Button>
          </div>
        </Card>
      )}

      <div className="space-y-2">
        {invoices.map((inv) => (
          <Card key={inv.id} className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">{inv.invoiceNumber ?? `INV #${inv.id.slice(0, 8)}`} — {rupiah(inv.amount)}</div>
              <div className="text-xs text-neutral-500">
                {new Date(inv.invoiceDate).toLocaleDateString(DATE_LOCALE[lang])}
                {" · "}
                {t("inventory.supplierPurchase.purchasedBy", "Dibeli oleh")} {inv.staffName ?? "-"}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge status={inv.status === "cancelled" ? "failed" : inv.status === "paid" ? "available" : inv.status === "partial" ? "pending" : "maintenance"}>{inv.status}</Badge>
              {/* View/Edit/Delete are all gated together behind manage_supplier_purchase_history
                  (owner/superuser/supervisor/manager only) — per the user's explicit request,
                  this is NOT open to every staff role like most other "Lihat" buttons in the app. */}
              {canManageHistory && (
                <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => openView(inv.id)}>{t("inventory.supplierPurchase.viewButton", "Lihat")}</Button>
              )}
              {canManageHistory && inv.status !== "cancelled" && (
                <>
                  <Button variant="secondary" className="text-xs px-2 py-1" onClick={() => openEdit(inv.id, inv.invoiceNumber ?? inv.id.slice(0, 8))} disabled={busyInvoiceId === inv.id}>
                    {t("inventory.supplierPurchase.editButton", "Edit")}
                  </Button>
                  <Button variant="ghost" className="text-xs px-2 py-1 text-red-400" onClick={() => deleteInvoice(inv.id, inv.invoiceNumber ?? inv.id.slice(0, 8))} disabled={busyInvoiceId === inv.id}>
                    {busyInvoiceId === inv.id ? t("accounting.common.processing", "Memproses...") : t("inventory.supplierPurchase.deleteButton", "Hapus")}
                  </Button>
                </>
              )}
              {/* Hard delete — owner/superuser only, and only once the invoice is already
                  "cancelled" (voided via the regular Hapus above). Separate, narrower gate than
                  canManageHistory since this touches journal entries and can't be undone. */}
              {canPermanentlyDelete && inv.status === "cancelled" && (
                <Button variant="ghost" className="text-xs px-2 py-1 text-red-500 border border-red-500/30" onClick={() => purgeInvoice(inv.id, inv.invoiceNumber ?? inv.id.slice(0, 8))} disabled={busyInvoiceId === inv.id}>
                  {busyInvoiceId === inv.id ? t("accounting.common.processing", "Memproses...") : t("inventory.supplierPurchase.purgeButton", "Hapus Permanen")}
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function PurchaseOrderTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [pos, setPos] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState({ supplierId: "", productId: "", qty: 1, unitCost: 0 });
  const [cart, setCart] = useState<{ productId: string; qtyOrdered: number; unitCost: number }[]>([]);
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillMsg, setAutoFillMsg] = useState<string | null>(null);

  const load = () => fetchJsonArray(`/api/purchase-orders?outletId=${outletId}`).then(setPos);
  useInventorySync(() => { load(); fetchJsonArray<Product>("/api/products").then(setProducts); });
  useEffect(() => {
    load();
    fetchJsonArray<SupplierOption>(`/api/suppliers?outletId=${outletId}`).then(setSuppliers);
    fetchJsonArray("/api/products").then(setProducts);
  }, [outletId]);

  // "purchase order akan terisi otomatis apabila produk inventory berada di minimum stok" — this
  // list is the always-visible half of that (every under-minimum product, supplier or not);
  // autoFillLowStockPurchaseOrders (triggered by the button below, or automatically after a
  // stock adjustment/opname elsewhere) is the half that actually creates draft POs, but only for
  // products that have a Supplier Utama set on the Produk tab.
  const lowStockProducts = products.filter((p) => p.stockQty <= p.lowStockThreshold);

  const supplierName = (id: string | null) => suppliers.find((s) => s.id === id)?.name;

  const quickAddToCart = (p: Product) => {
    const suggestedQty = Math.max(1, p.lowStockThreshold - p.stockQty);
    setForm((f) => ({ ...f, productId: p.id, qty: suggestedQty, unitCost: p.costPrice || f.unitCost, supplierId: p.preferredSupplierId ?? f.supplierId }));
  };

  const runAutoFill = async () => {
    setAutoFilling(true);
    setAutoFillMsg(null);
    try {
      const res = await fetch("/api/purchase-orders/auto-fill", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAutoFillMsg(`${t("inventory.po.autoFillFailedPrefix", "Gagal:")} ${data?.error ?? t("inventory.po.genericError", "terjadi kesalahan.")}`);
      } else {
        const { poCreated, poReused, itemsAdded } = data as { poCreated: number; poReused: number; itemsAdded: number };
        setAutoFillMsg(
          itemsAdded === 0
            ? t("inventory.po.autoFillNoneNeeded", "Tidak ada produk yang perlu di-PO otomatis saat ini (semua produk di bawah minimum belum punya Supplier Utama, atau sudah tercakup di PO yang masih terbuka).")
            : `${t("inventory.po.autoFillResult", "{items} item ditambahkan ke {poCreated} PO baru").replace("{items}", String(itemsAdded)).replace("{poCreated}", String(poCreated))}${poReused > 0 ? t("inventory.po.autoFillReusedSuffix", " + {poReused} PO draft yang sudah ada").replace("{poReused}", String(poReused)) : ""}.`
        );
      }
      await load();
    } finally {
      setAutoFilling(false);
    }
  };

  const addToCart = () => {
    if (!form.productId || !form.qty || !form.unitCost) return;
    setCart((prev) => [...prev, { productId: form.productId, qtyOrdered: form.qty, unitCost: form.unitCost }]);
    setForm({ ...form, productId: "", qty: 1, unitCost: 0 });
  };

  const createPo = async () => {
    if (!form.supplierId || cart.length === 0) return showAlert(t("inventory.po.needSupplierAndItemAlert", "Pilih supplier dan tambah minimal 1 item."));
    const res = await fetch("/api/purchase-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outletId, supplierId: form.supplierId, items: cart }) });
    if (!res.ok) return showAlert((await res.json().catch(() => ({}))).error ?? res.statusText);
    setCart([]);
    load();
  };

  const receive = async (poId: string) => {
    const res = await fetch(`/api/purchase-orders/${poId}/receive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ createInvoice: true }) });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    showAlert(t("inventory.po.receivedMsg", "Diterima. Invoice AP dibuat: {amount}").replace("{amount}", data.invoice ? rupiah(data.invoice.amount) : "-"));
    load();
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h2 className="font-medium">{t("inventory.po.restockTitle", "Produk Perlu Restock (di bawah/sama minimum stok)")}</h2>
          <Button variant="secondary" className="text-xs" onClick={runAutoFill} disabled={autoFilling}>{autoFilling ? t("inventory.po.checking", "Memeriksa...") : t("inventory.po.autoFillButton", "Cek & Buat PO Otomatis")}</Button>
        </div>
        {autoFillMsg && <p className="text-xs text-neutral-400 mb-2">{autoFillMsg}</p>}
        {lowStockProducts.length === 0 ? (
          <p className="text-sm text-neutral-500">{t("inventory.po.noLowStock", "Tidak ada produk di bawah minimum stok saat ini.")}</p>
        ) : (
          <div className="space-y-1">
            {lowStockProducts.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span>
                  {p.name} <span className="text-amber-400">({p.stockQty}/{p.lowStockThreshold} {p.unit})</span>
                  {" — "}
                  <span className="text-xs text-neutral-500">{supplierName(p.preferredSupplierId) ?? t("inventory.po.noPreferredSupplier", "belum ada supplier utama")}</span>
                </span>
                <button className="text-xs text-emerald-400" onClick={() => quickAddToCart(p)}>{t("inventory.po.fillFormButton", "+ Isi ke form PO")}</button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-medium mb-3">{t("inventory.po.createTitle", "Buat Purchase Order")}</h2>
        <select className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm mb-2" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
          <option value="">{t("inventory.option.chooseSupplier", "Pilih supplier")}</option>
          {selectableSuppliers(suppliers, form.supplierId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="col-span-2 flex gap-1">
            <SearchableSelect
              className="flex-1 min-w-0"
              value={form.productId}
              onChange={(v) => setForm({ ...form, productId: v })}
              placeholder={t("inventory.option.chooseProduct", "Pilih produk")}
              options={products.map((p) => productOption(p, stockLabel(t, p)))}
            />
            <ProductScanButton label="" className="shrink-0 flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20" products={products} onFound={(p) => quickAddToCart(p)} />
          </div>
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.qty", "Qty")} value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} />
          <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("inventory.placeholder.unitCost", "Harga beli/unit")} value={form.unitCost || ""} onChange={(e) => setForm({ ...form, unitCost: Number(e.target.value) })} />
        </div>
        <Button variant="secondary" className="mt-2 text-xs" onClick={addToCart}>{t("inventory.action.addItem", "+ Tambah Item")}</Button>
        {cart.length > 0 && (
          <div className="mt-2 text-xs space-y-1">
            {cart.map((c, i) => <div key={i}>{products.find((p) => p.id === c.productId)?.name} x{c.qtyOrdered} {products.find((p) => p.id === c.productId)?.unit} @ {rupiah(c.unitCost)}</div>)}
          </div>
        )}
        <Button className="mt-3" onClick={createPo}>{t("inventory.po.createButton", "Buat PO")}</Button>
      </Card>

      <div className="space-y-2">
        {pos.map((po) => (
          <Card key={po.id} className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium">
                PO #{po.id.slice(0, 8)} — {rupiah(po.totalAmount)}
                {po.notes?.includes("Auto-generated") && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 align-middle">{t("inventory.po.autoBadge", "Auto: Stok Minimum")}</span>}
              </div>
              <div className="text-xs text-neutral-500">{po.items.length} {t("inventory.po.itemUnit", "item")} · {new Date(po.orderDate).toLocaleDateString(DATE_LOCALE[lang])}</div>
            </div>
            <div className="flex items-center gap-2">
              <Badge status={po.status === "received" ? "available" : "pending"}>{po.status.replace("_", " ")}</Badge>
              {po.status !== "received" && <Button className="text-xs" onClick={() => receive(po.id)}>{t("inventory.po.receiveButton", "Terima Barang")}</Button>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/**
 * Download Lembar Stock Opname (Excel) — untuk SEMUA pengguna yang membuka Inventory (tidak dikunci
 * izin, hanya membaca daftar produk; lihat api/products/export-opname). Dua pilihan: dengan stok
 * sistem (selisih terhitung otomatis di Excel) atau hitung buta.
 */
function OpnameExportMenu() {
  const { t, lang } = useDashboardLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const href = (blind: boolean) => `/api/products/export-opname?lang=${lang}${blind ? "&blind=1" : ""}`;
  return (
    <div ref={ref} className="relative">
      <Button variant="secondary" className="text-xs whitespace-nowrap" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Download size={14} className="inline -mt-0.5 mr-1" />
        {t("invExport.button", "Download Lembar Stock Opname")}
      </Button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-neutral-700 bg-neutral-900 p-2 shadow-xl">
          <p className="px-2 pb-2 text-[11px] text-neutral-500">{t("invExport.help", "Daftar semua produk yang stoknya dilacak untuk dihitung fisik. Bisa diunduh semua pengguna.")}</p>
          <a href={href(false)} download onClick={() => setOpen(false)} className="block rounded-lg px-2 py-2 text-xs text-neutral-200 hover:bg-white/10">
            {t("invExport.withSystem", "Excel — dengan stok sistem")}
          </a>
          <a href={href(true)} download onClick={() => setOpen(false)} className="block rounded-lg px-2 py-2 text-xs text-neutral-200 hover:bg-white/10">
            {t("invExport.blind", "Excel — hitung buta (tanpa stok sistem)")}
          </a>
        </div>
      )}
    </div>
  );
}

/**
 * Riwayat Stock Opname — di bawah daftar produk (tab Stock Opname terpisah dihapus 2026-11-11;
 * penghitungan lewat Mode Hitung Stok di tab Produk). Draf lama dari versi sebelumnya masih bisa
 * diterapkan di sini; tombol pindahkan jurnal lama ke Koreksi Persediaan juga di sini.
 */
function StockOpnameHistory({ productName, onChanged, focusId = null }: { productName: (id: string) => string; onChanged?: () => void; focusId?: string | null }) {
  const { t } = useDashboardLang();
  const { user } = useAuth();
  const canManage = hasPermission((user?.role ?? "cashier") as StaffRole, "manage_inventory_purchasing");
  // Edit/hapus riwayat opname mengubah stok & jurnal Koreksi Persediaan — Owner/Superuser saja (dicek juga di server).
  const isOwner = user?.role === "owner" || user?.role === "superuser";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCounts, setEditCounts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [opnames, setOpnames] = useState<any[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [reclassBusy, setReclassBusy] = useState(false);

  const load = () => fetchJsonArray("/api/stock-opnames").then(setOpnames);
  useEffect(() => {
    let alive = true;
    fetchJsonArray("/api/stock-opnames").then((rows) => {
      if (!alive) return;
      setOpnames(rows);
      // Dibuka dari rincian Neraca (?opname=<id>): tampilkan riwayat, buka opname itu, dan gulirkan ke sana.
      if (focusId && rows.some((r: { id?: string }) => r.id === focusId)) {
        setOpen(true);
        setExpandedId(focusId);
        window.setTimeout(() => document.getElementById(`opname-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
      }
    });
    return () => {
      alive = false;
    };
  }, [focusId]);

  const [completingId, setCompletingId] = useState<string | null>(null);
  const complete = async (id: string) => {
    if (completingId) return;
    setCompletingId(id);
    try {
      const res = await fetch(`/api/stock-opnames/${id}/complete`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      showAlert(t("inventory.opname.completeMsg", "Selesai. {n} item disesuaikan.").replace("{n}", String(data.itemsApplied)));
      load();
    } finally {
      setCompletingId(null);
    }
  };

  type OpnameItem = { id: string; productId: string; systemQty: number; actualQty: number; differenceQty: number };
  const startEdit = (o: { id: string; items?: OpnameItem[] }) => {
    setExpandedId(o.id);
    setEditingId(o.id);
    setEditCounts(Object.fromEntries((o.items ?? []).map((i) => [i.id, String(i.actualQty)])));
  };
  const saveEdit = async (o: { id: string; status: string; items?: OpnameItem[] }) => {
    if (savingId) return;
    const items = o.items ?? [];
    const changes: { itemId: string; actualQty: number }[] = [];
    for (const i of items) {
      const raw = (editCounts[i.id] ?? "").trim();
      const n = Number(raw);
      if (raw === "" || !Number.isInteger(n) || n < 0) return showAlert(t("inventory.opname.editInvalid", "Hasil hitung fisik harus bilangan bulat 0 atau lebih."));
      if (n !== i.actualQty) changes.push({ itemId: i.id, actualQty: n });
    }
    if (changes.length === 0) {
      setEditingId(null);
      return;
    }
    if (
      o.status === "completed" &&
      !(await showConfirm(
        t("inventory.opname.editConfirm", "Simpan koreksi {n} hasil hitung? Selisih koreksinya (hitung baru − hitung lama) langsung diterapkan ke stok saat ini dan dicatat sebagai Koreksi Persediaan. Penjualan & belanja setelah opname tidak berubah. Tercatat di log audit.").replace("{n}", String(changes.length)),
        { confirmLabel: t("inventory.opname.editSave", "Simpan Koreksi") }
      ))
    )
      return;
    setSavingId(o.id);
    try {
      const res = await fetch(`/api/stock-opnames/${o.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: changes }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      setEditingId(null);
      load();
      onChanged?.();
    } finally {
      setSavingId(null);
    }
  };
  const remove = async (o: { id: string; status: string; opnameDate: string; items?: OpnameItem[] }) => {
    if (savingId) return;
    const changed = (o.items ?? []).filter((i) => i.differenceQty !== 0).length;
    const msg =
      o.status === "completed"
        ? t("inventory.opname.deleteConfirmApplied", "Hapus stock opname {date}? {n} penyesuaian stok dari opname ini DIBATALKAN: stok dikembalikan sebesar selisihnya dan jurnal pembalik Koreksi Persediaan dicatat. Penjualan & belanja setelahnya tetap. Tidak bisa dibatalkan; tercatat di log audit.")
        : t("inventory.opname.deleteConfirmDraft", "Hapus draf stock opname {date}? Stok tidak berubah.");
    if (!(await showConfirm(msg.replace("{date}", new Date(o.opnameDate).toLocaleString("id-ID")).replace("{n}", String(changed)), { tone: "danger", confirmLabel: t("inventory.opname.deleteButton", "Hapus") }))) return;
    setSavingId(o.id);
    try {
      const res = await fetch(`/api/stock-opnames/${o.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      if (editingId === o.id) setEditingId(null);
      load();
      onChanged?.();
    } finally {
      setSavingId(null);
    }
  };

  const reclassify = async () => {
    if (reclassBusy) return;
    if (!(await showConfirm(t("inventory.opname.reclassConfirm", "Pindahkan selisih stock opname & Penyesuaian Barang lama dari Laba Rugi ke Koreksi Persediaan? Stok tidak berubah — hanya jurnalnya. Barang rusak/waste tetap di Laba Rugi. Jurnal lama dibatalkan dan dicatat ulang pada tanggal yang sama."), { confirmLabel: t("inventory.opname.reclassButton", "Pindahkan ke Koreksi Persediaan") }))) return;
    setReclassBusy(true);
    try {
      const res = await fetch("/api/stock-opnames/reclassify", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      const parts = [
        data.moved > 0
          ? t("inventory.opname.reclassDone", "{n} jurnal koreksi stok dipindahkan ke Koreksi Persediaan (Rp{amount}). Laba Rugi tidak lagi memuat selisih opname/penyesuaian stok.").replace("{n}", String(data.moved)).replace("{amount}", Math.abs(data.amount).toLocaleString("id-ID"))
          : t("inventory.opname.reclassNone", "Tidak ada jurnal opname lama yang perlu dipindahkan."),
      ];
      if (data.duplicatesVoided > 0) parts.push(t("inventory.opname.dupVoided", "{n} jurnal ganda (akibat tombol diklik berulang) dibatalkan.").replace("{n}", String(data.duplicatesVoided)));
      showAlert(parts.join(" "));
    } finally {
      setReclassBusy(false);
    }
  };

  if (opnames.length === 0 && !canManage) return null;
  const drafts = opnames.filter((o) => o.status !== "completed").length;
  const reclassBox = canManage && (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-lg border border-neutral-800 p-3">
      <p className="text-xs text-neutral-400">{t("inventory.opname.reclassHint", "Selisih opname & Penyesuaian Barang lama tercatat di Laba Rugi (Kerugian Stock Opname / Penyusutan Persediaan) sehingga laba bisa minus atau HPP minus. Pindahkan ke Koreksi Persediaan.")}</p>
      <Button variant="secondary" className="text-xs shrink-0" onClick={reclassify} disabled={reclassBusy}>
        {reclassBusy ? t("inventory.opname.reclassBusy", "Memindahkan...") : t("inventory.opname.reclassButton", "Pindahkan ke Koreksi Persediaan")}
      </Button>
    </div>
  );
  if (opnames.length === 0) return <Card>{reclassBox}</Card>;

  return (
    <Card className="space-y-3">
      {reclassBox}
      <button className="w-full flex items-center justify-between text-left" onClick={() => setOpen((v) => !v)}>
        <span className="font-medium">
          {t("inventory.opname.historyTitle", "Riwayat Stock Opname")} <span className="text-xs text-neutral-500">({opnames.length})</span>
          {drafts > 0 && <span className="ml-2 text-xs text-amber-300">{t("inventory.opname.draftCount", "{n} draf belum diterapkan").replace("{n}", String(drafts))}</span>}
        </span>
        <span className="text-xs text-neutral-500">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="space-y-2">
          {opnames.map((o) => {
            const items = (o.items ?? []) as OpnameItem[];
            const editing = editingId === o.id;
            const over = items.filter((i) => i.differenceQty > 0);
            const under = items.filter((i) => i.differenceQty < 0);
            const expanded = expandedId === o.id;
            return (
              <div key={o.id} id={`opname-${o.id}`} className={`rounded-lg border p-3 ${focusId === o.id ? "border-cyan-500/60" : "border-neutral-800"}`}>
                <div className="flex items-center justify-between gap-2">
                  <button className="text-left flex-1" onClick={() => setExpandedId(expanded ? null : o.id)}>
                    <div className="text-sm">{t("inventory.opname.headerLine", "Opname {date} — {n} item").replace("{date}", new Date(o.opnameDate).toLocaleString("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })).replace("{n}", String(items.length))}</div>
                    <div className="text-[11px] text-neutral-500">{t("inventory.opname.byLine", "Dicatat oleh {name}").replace("{name}", o.staffName ?? "-")}</div>
                    <div className="text-xs text-neutral-500 mt-0.5">
                      {over.length > 0 && <span className="text-emerald-400">{t("inventory.opname.overCount", "{n} selisih lebih").replace("{n}", String(over.length))}</span>}
                      {over.length > 0 && under.length > 0 && " · "}
                      {under.length > 0 && <span className="text-red-400">{t("inventory.opname.underCount", "{n} selisih kurang").replace("{n}", String(under.length))}</span>}
                      {over.length === 0 && under.length === 0 && t("inventory.opname.noDifference", "Tidak ada selisih")}
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge status={o.status === "completed" ? "available" : "pending"}>{o.status}</Badge>
                    {canManage && o.status !== "completed" && !editing && <Button className="text-xs" disabled={completingId !== null} onClick={() => complete(o.id)}>{t("inventory.opname.applyButton", "Terapkan Penyesuaian")}</Button>}
                    {isOwner && !editing && items.length > 0 && (
                      <button className="text-xs text-cyan-400 hover:underline" disabled={savingId !== null} onClick={() => startEdit(o)}>{t("inventory.opname.editButton", "Edit")}</button>
                    )}
                    {isOwner && !editing && (
                      <button className="text-xs text-red-400 hover:underline disabled:opacity-60" disabled={savingId !== null} onClick={() => remove(o)}>
                        {savingId === o.id ? t("inventory.opname.deleting", "Menghapus...") : t("inventory.opname.deleteButton", "Hapus")}
                      </button>
                    )}
                  </div>
                </div>
                {editing && (
                  <div className="mt-3 pt-3 border-t border-neutral-800 space-y-2">
                    <div className="text-xs text-amber-300">
                      {o.status === "completed"
                        ? t("inventory.opname.editHintApplied", "Koreksi hasil hitung: selisih koreksi langsung diterapkan ke stok saat ini dan dicatat sebagai Koreksi Persediaan.")
                        : t("inventory.opname.editHintDraft", "Draf belum diterapkan — mengubah angka tidak mengubah stok sampai diterapkan.")}
                    </div>
                    {items.map((i) => (
                      <div key={i.id} className="flex items-center justify-between text-xs gap-2">
                        <span className="flex-1 min-w-0 truncate">{productName(i.productId)}</span>
                        <span className="text-neutral-500 whitespace-nowrap">{t("inventory.opname.systemShort", "sistem {system}").replace("{system}", String(i.systemQty))}</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          className="w-20 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs"
                          value={editCounts[i.id] ?? ""}
                          onChange={(e) => setEditCounts((c) => ({ ...c, [i.id]: e.target.value }))}
                          aria-label={t("inventory.count.physical", "Fisik")}
                        />
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <Button className="text-xs" disabled={savingId !== null} onClick={() => saveEdit(o)}>
                        {savingId === o.id ? t("inventory.opname.saving", "Menyimpan...") : t("inventory.opname.editSave", "Simpan Koreksi")}
                      </Button>
                      <Button variant="secondary" className="text-xs" disabled={savingId !== null} onClick={() => setEditingId(null)}>
                        {t("inventory.action.cancel", "Batal")}
                      </Button>
                    </div>
                  </div>
                )}
                {expanded && !editing && items.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-neutral-800 space-y-1">
                    {items.filter((i) => i.differenceQty !== 0).length === 0 && <div className="text-xs text-neutral-500">{t("inventory.opname.allMatch", "Semua item cocok dengan stok sistem — tidak ada selisih.")}</div>}
                    {items.map((i) => i.differenceQty === 0 ? null : (
                      <div key={i.id} className="flex items-center justify-between text-xs gap-2">
                        <span>{productName(i.productId)}</span>
                        <span className="text-neutral-500">{t("inventory.opname.compareLine", "sistem {system} → fisik {actual}").replace("{system}", String(i.systemQty)).replace("{actual}", String(i.actualQty))}</span>
                        <span className={i.differenceQty > 0 ? "text-emerald-400 font-medium" : "text-red-400 font-medium"}>
                          {i.differenceQty > 0 ? t("inventory.opname.diffMore", "+{d} (lebih)").replace("{d}", String(i.differenceQty)) : t("inventory.opname.diffLess", "{d} (kurang)").replace("{d}", String(i.differenceQty))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

async function getOutletId() {
  const res = await fetch("/api/outlets/default");
  return (await res.json()).id;
}
