"use client";
import { PrintReceiptButton } from "@/components/printer/PrintReceiptButton";
import { CameraScanner } from "@/components/scanner/CameraScanner";
import { ScanLine, Plus } from "lucide-react";
import "@/lib/i18n/dict-scanner";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { fetchJsonArray } from "@/lib/api/fetch-json";
import { usePollingWhenVisible } from "@/lib/api/use-polling";
import { usePaymentMethods } from "@/lib/payments/use-payment-methods";
import { PaymentInstructions } from "@/components/payments/PaymentInstructions";
import { confirmPaymentReceived } from "@/lib/payments/confirm-client";
import { showAlert } from "@/lib/ui/dialog";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import "@/lib/i18n/dict-pos";
import { useAuth } from "@/lib/auth/client";
import { buildOrderTimeLabel } from "@/lib/pos/open-order-label";
import type { DateFormatStyle } from "@/lib/format/date";
import { PageGuide } from "@/components/dashboard/PageGuide";
import Link from "next/link";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { QuickAddProduct } from "./quick-add-product";
import { ProductCollection, ViewModeSwitcher, usePosViewMode } from "./product-views";
import { groupProductsByCategory, matchesProductQuery, sortProductsByName } from "@/lib/pos/product-search";
import "@/lib/i18n/dict-setup";

interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  stockQty: number;
  /** Negatif = stok tidak dilacak (lib/inventory/stock-tracking-rules.ts). */
  lowStockThreshold?: number;
  isActive: boolean;
  sku?: string | null;
  barcode?: string | null;
}

/** Pencarian (multi kata, SKU/barcode) & urutan abjad — lib/pos/product-search.ts, dipakai juga panel F&B Rental. */
const matchesQuery = matchesProductQuery;

interface CartLine {
  productId?: string;
  description: string;
  qty: number;
  unitPrice: number;
}

interface OpenOrder {
  id: string;
  total: number;
  source: string;
  rentalSessionId: string | null;
  createdAt: string;
  // Diisi GET /api/orders untuk order dari Rental PS.
  rentalUnitName?: string | null;
  rentalCustomerName?: string | null;
  rentalStartedAt?: string | null;
  rentalEndedAt?: string | null;
}


/**
 * Cashier's in-progress order (cart + discount/voucher/tax/method) draft,
 * kept in localStorage so switching to another page (or an accidental
 * refresh) before hitting "Bayar" doesn't wipe out items already scanned.
 * Cleared naturally once checkout succeeds and these fields reset to empty.
 */
const POS_DRAFT_KEY = "pos_draft_v1";
interface PosDraft {
  cart: CartLine[];
  discount: number;
  voucherCode: string;
  voucherDiscount: number;
  voucherMsg: string;
  applyTax: boolean;
  applyServiceCharge: boolean;
  method: string;
}

export default function PosPage() {
  const { t } = useDashboardLang();
  const { user } = useAuth();
  const dateStyle = (user?.dateFormat as DateFormatStyle | undefined) ?? "dmy";
  const durationUnits = { h: t("pos.openOrder.hourUnit", "j"), m: t("pos.openOrder.minuteUnit", "m") };
  const { formatMoney: rupiah } = useCurrency();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState("cash");
  // The outlet's active methods from /dashboard/payments (with their QRIS/rekening instructions) —
  // see usePaymentMethods. Never a hardcoded list.
  const { methods, find: findMethod } = usePaymentMethods();
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherDiscount, setVoucherDiscount] = useState(0);
  const [voucherMsg, setVoucherMsg] = useState("");
  const [applyTax, setApplyTax] = useState(false);
  const [applyServiceCharge, setApplyServiceCharge] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState<any>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = usePosViewMode();
  // Split pembayaran (mis. tunai sebagian + QRIS): baris terakhir otomatis menerima sisa tagihan
  // sebenarnya dari server (pajak/service charge ikut dihitung di sana).
  const [splitMode, setSplitMode] = useState(false);
  const [splitRows, setSplitRows] = useState<{ method: string; amount: number }[]>([]);
  const [splitPending, setSplitPending] = useState<{ id: string; method: string; amount: number }[]>([]);
  const isFirstRender = useRef(true);
  // Fokus otomatis ke kolom cari/scan hanya di layar lebar — di ponsel autofocus langsung memunculkan
  // keyboard dan menutupi separuh layar.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) searchRef.current?.focus();
  }, []);

  const loadOpenOrders = () => fetchJsonArray("/api/orders?status=open").then(setOpenOrders);
  const loadProducts = () =>
    fetchJsonArray("/api/products").then((rows) => {
      setProducts(rows.filter((p: Product) => p.isActive && p.category !== "device_rental"));
      setProductsLoaded(true);
    });
  // "Tambah menu cepat" — hanya untuk peran yang boleh mengubah katalog/harga (server memeriksa juga).
  const role = (user?.role ?? "cashier") as StaffRole;
  const canAddProduct = hasPermission(role, "manage_inventory_purchasing") || hasPermission(role, "manage_pricing_promo");
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [productsLoaded, setProductsLoaded] = useState(false);

  // Restore any in-progress order left over from before navigating away.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(POS_DRAFT_KEY);
    if (!saved) return;
    try {
      const draft: Partial<PosDraft> = JSON.parse(saved);
      if (draft.cart?.length) setCart(draft.cart);
      if (draft.discount) setDiscount(draft.discount);
      if (draft.voucherCode) setVoucherCode(draft.voucherCode);
      if (draft.voucherDiscount) setVoucherDiscount(draft.voucherDiscount);
      if (draft.voucherMsg) setVoucherMsg(draft.voucherMsg);
      if (draft.applyTax) setApplyTax(draft.applyTax);
      if (draft.applyServiceCharge) setApplyServiceCharge(draft.applyServiceCharge);
      if (draft.method) setMethod(draft.method);
    } catch {
      // corrupted draft — ignore, start fresh
    }
  }, []);

  // Persist on every change, skipping the very first render (initial default
  // state, before the restore effect above has had a chance to apply).
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (typeof window === "undefined") return;
    const draft: PosDraft = { cart, discount, voucherCode, voucherDiscount, voucherMsg, applyTax, applyServiceCharge, method };
    window.localStorage.setItem(POS_DRAFT_KEY, JSON.stringify(draft));
  }, [cart, discount, voucherCode, voucherDiscount, voucherMsg, applyTax, applyServiceCharge, method]);

  useEffect(() => {
    // device_rental products (PlayStation/console gear) are scoped to Home
    // Rental + the Rental page's own session/accessory system — they're not
    // sellable through the generic F&B/retail cashier, so exclude them here
    // regardless of what's in the Produk catalog.
    loadProducts();
    loadOpenOrders();
  }, []);

  usePollingWhenVisible(loadOpenOrders, 5000);


  const addToCart = (p: Product) => {
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === p.id);
      if (existing) return prev.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l));
      return [...prev, { productId: p.id, description: p.name, qty: 1, unitPrice: p.price }];
    });
  };

  const updateQty = (productId: string, qty: number) => {
    setCart((prev) => (qty <= 0 ? prev.filter((l) => l.productId !== productId) : prev.map((l) => (l.productId === productId ? { ...l, qty } : l))));
  };

  const subtotal = cart.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  const estimatedTotal = Math.max(0, subtotal - discount - voucherDiscount);

  const checkVoucher = async () => {
    if (!voucherCode) return;
    const outletId = await getOutletId();
    const res = await fetch("/api/vouchers/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outletId, code: voucherCode, subtotal }),
    });
    const result = await res.json();
    if (result.valid) {
      setVoucherDiscount(result.discountAmount);
      setVoucherMsg(t("pos.voucherOk", "Voucher OK: -{amount}").replace("{amount}", rupiah(result.discountAmount)));
    } else {
      setVoucherDiscount(0);
      setVoucherMsg(result.reason);
    }
  };

  /**
   * Membayar satu order dengan beberapa metode. Semua baris kecuali yang terakhir memakai jumlah yang
   * diketik kasir; baris terakhir menerima SISA tagihan sebenarnya (`orderTotal`). Tunai langsung
   * dikonfirmasi (uang sudah di tangan); metode lain menunggu "Tandai Diterima".
   */
  const paySplit = async (orderId: string, orderTotal: number): Promise<boolean> => {
    const rows = splitRows.filter((r, i) => i === splitRows.length - 1 || r.amount > 0);
    let allocated = 0;
    const pending: { id: string; method: string; amount: number }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const isLast = i === rows.length - 1;
      const amount = isLast ? Math.round(orderTotal - allocated) : Math.min(rows[i].amount, orderTotal - allocated);
      if (amount <= 0) continue;
      const res = await fetch(`/api/orders/${orderId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: rows[i].method, amount }),
      });
      const payment = await res.json();
      if (!res.ok) {
        await showAlert(payment.error);
        setSplitPending(pending);
        return false;
      }
      allocated += amount;
      if (rows[i].method === "cash") await fetch(`/api/payments/${payment.id}/confirm-cash`, { method: "POST" });
      else pending.push({ id: payment.id, method: rows[i].method, amount });
    }
    setSplitPending(pending);
    return true;
  };

  const startSplit = () => {
    const firstNonCash = methods.find((m) => m.value !== "cash")?.value ?? "cash";
    const half = Math.round(estimatedTotal / 2);
    setSplitRows([{ method: "cash", amount: half }, { method: firstNonCash, amount: Math.max(0, estimatedTotal - half) }]);
    setSplitMode(true);
  };

  const checkout = async () => {
    // Guards against a double/triple-tap firing a second checkout before the first request even
    // lands — the backend now also closes this race server-side for the payment step itself (see
    // the advisory-lock comment on initiatePayment in lib/payments/index.ts), but this avoids
    // creating a second duplicate ORDER too, and avoids the confusing "did that even register?"
    // UX that prompts a repeat click in the first place.
    if (cart.length === 0 || checkoutBusy) return;
    setCheckoutBusy(true);
    try {
      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outletId: await getOutletId(),
          items: cart,
          discount,
          voucherCode: voucherDiscount > 0 ? voucherCode : undefined,
          applyTax,
          applyServiceCharge,
          source: "pos",
        }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok) return showAlert(order.error);

      if (splitMode && splitRows.length > 1) {
        await paySplit(order.id, order.total);
        setCheckoutResult({ order, payment: null, split: true });
        setCart([]);
        setDiscount(0);
        setVoucherCode("");
        setVoucherDiscount(0);
        setVoucherMsg("");
        setSplitMode(false);
        setSplitRows([]);
        loadOpenOrders();
        return;
      }

      const payRes = await fetch(`/api/orders/${order.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method }),
      });
      const payment = await payRes.json();
      setCheckoutResult({ order, payment });
      setCart([]);
      setDiscount(0);
      setVoucherCode("");
      setVoucherDiscount(0);
      setVoucherMsg("");
      loadOpenOrders();
    } finally {
      setCheckoutBusy(false);
    }
  };

  const payOpenOrder = async (orderId: string) => {
    if (payingOrderId) return; // same double-tap guard as checkout() above
    setPayingOrderId(orderId);
    try {
      if (splitMode && splitRows.length > 1) {
        const total = openOrders.find((o) => o.id === orderId)?.total ?? 0;
        await paySplit(orderId, total);
        setCheckoutResult({ order: { id: orderId }, payment: null, split: true });
        setSplitMode(false);
        setSplitRows([]);
        loadOpenOrders();
        return;
      }
      const res = await fetch(`/api/orders/${orderId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method }),
      });
      const payment = await res.json();
      if (!res.ok) return showAlert(payment.error);
      if (method === "cash") {
        await fetch(`/api/payments/${payment.id}/confirm-cash`, { method: "POST" });
      } else {
        // Non-cash (QRIS/transfer/e-wallet): show where the customer pays + "Tandai Diterima",
        // same panel as a fresh checkout — the payment stays pending until the cashier confirms.
        setCheckoutResult({ order: { id: orderId }, payment });
      }
      loadOpenOrders();
    } finally {
      setPayingOrderId(null);
    }
  };

  /** Marks a pending non-cash payment as received once the money has actually arrived. */
  const confirmPendingPayment = async (paymentId: string, paymentMethod: string, amount: number) => {
    if (confirmingPayment) return;
    setConfirmingPayment(true);
    try {
      // Non-cash asks for the QRIS/transfer reference first — see confirmPaymentReceived.
      const ok = await confirmPaymentReceived(paymentId, paymentMethod, { methodLabel: findMethod(paymentMethod)?.label, amountLabel: rupiah(amount) });
      if (!ok) return;
      const rest = splitPending.filter((p) => p.id !== paymentId);
      setSplitPending(rest);
      if (rest.length === 0) setCheckoutResult(null);
      loadOpenOrders();
    } finally {
      setConfirmingPayment(false);
    }
  };

  /*
   * FITUR "GABUNG ORDER" DAN "SPLIT BILL" DIHAPUS (2026-09-20, atas permintaan pemilik).
   *
   * Dulu ada dua fungsi di sini: mergeSelected() menggabungkan beberapa order terbuka jadi satu, dan
   * splitOrder() memecah satu order jadi N bagian. Keduanya bekerja dengan pola yang sama —
   * membuat order BARU, lalu men-set order asalnya jadi status "cancelled".
   *
   * Keuangannya sebenarnya tidak pernah ganda: setiap laporan pendapatan menyaring status
   * "cancelled" (lihat validTransactions di lib/reports/transactions.ts), dan order yang dibatalkan
   * tidak pernah menghasilkan jurnal karena jurnal hanya diposting saat pembayaran diterima.
   *
   * Yang membuat keduanya harus pergi adalah apa yang TERLIHAT. Satu pembayaran nyata meninggalkan
   * N+1 baris di Transaction Center — N order lama berstatus "Dibatalkan" plus order barunya.
   * Pemilik yang melihat tujuh baris untuk satu rombongan wajar menyimpulkan transaksinya terhitung
   * berkali-kali. Sistem billing yang angkanya harus "dipercaya dulu, dijelaskan belakangan" sudah
   * gagal pada tugas utamanya, terlepas dari apakah totalnya benar. Khusus Gabung, ada cacat kedua:
   * order gabungan dari lebih dari satu sesi kehilangan orders.rentalSessionId (satu order hanya
   * punya satu FK sesi), sehingga dilabeli "F&B" walau isinya belasan baris rental.
   *
   * Ada satu risiko nyata juga: kedua fungsi itu TIDAK dibungkus db.transaction. Kalau prosesnya
   * mati setelah order baru tersimpan tapi sebelum order asal dibatalkan, tagihan benar-benar
   * terhitung dua kali — keduanya berstatus "open" dan keduanya bisa dibayar. Endpoint
   * /api/diagnostics/duplicate-orders dibuat khusus untuk mencari sisa kasus seperti itu.
   *
   * Gantinya, tanpa merusak jejak:
   *  - Beberapa pelanggan ingin bayar sekaligus → bayar tiap bill berurutan di kasir yang sama.
   *  - Satu rombongan ingin bayar terpisah → buat bill terpisah sejak awal, jangan dipecah belakangan.
   *  - Satu rombongan di satu sesi → tambahkan semuanya ke satu bill sejak awal; satu bill per sesi
   *    memang sudah perilaku bawaan sistem ini (getOpenBillForSession di lib/pos/bill.ts).
   *
   * Order gabungan/hasil split yang SUDAH terbentuk sebelum tanggal ini tetap ada di database dan
   * harus tetap tampil serta bisa dikoreksi, jadi kode yang menanganinya sengaja TIDAK dihapus —
   * lihat komentar di dashboard/transactions/page.tsx dan
   * api/transactions/[id]/items/[itemId]/route.ts.
   */

  const filteredProducts = sortProductsByName(products.filter((p) => matchesQuery(p, search)));
  const isSearching = search.trim().length > 0;

  // Kategori urut abjad, produk di tiap kategori urut abjad nama.
  const grouped = groupProductsByCategory(filteredProducts);

  /**
   * Barcode-scanner-friendly: a scanner types the code then sends Enter.
   * On Enter, prefer an exact SKU/barcode match (what a real scan produces);
   * if the search just narrows down to one item, add that one too so typing
   * a code by hand and hitting Enter works the same way.
   */
  const [scanOpen, setScanOpen] = useState(false);
  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = products.find((p) => (p.barcode && p.barcode.toLowerCase() === q) || (p.sku && p.sku.toLowerCase() === q));
    if (exact) {
      addToCart(exact);
      setSearch("");
      return;
    }
    if (filteredProducts.length === 1) {
      addToCart(filteredProducts[0]);
      setSearch("");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6 pb-20 lg:pb-0">
      <div className="lg:col-span-2 space-y-4 lg:space-y-6">
        <div>
          <h1 className="gm-display text-2xl font-bold gm-gradient-title">{t("pos.title", "Kasir (POS)")}</h1>
          <p className="text-sm text-neutral-500">{t("pos.subtitle", "Makanan & minuman. Sewa perangkat dikelola di Home Rental / halaman Rental, bukan di sini.")}</p>
        </div>

        <PageGuide page="pos" title={t("pos.title", "Kasir (POS)")} />

        <div className="flex gap-2">
          <input
            ref={searchRef}
            className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2.5 sm:py-2 text-sm"
            placeholder={t("pos.searchPlaceholder", "Cari nama produk (bisa beberapa kata) atau scan barcode...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={onSearchKeyDown}
          />
          {/* Scan barcode pakai kamera HP/laptop (tanpa alat scanner) — components/scanner. */}
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 text-sm text-cyan-200 hover:bg-cyan-500/20"
            title={t("scanner.button", "Scan kamera")}
          >
            <ScanLine size={16} /> <span className="hidden sm:inline">{t("scanner.button", "Scan kamera")}</span>
          </button>
          {canAddProduct && (
            <button
              type="button"
              onClick={() => setShowQuickAdd(true)}
              className="shrink-0 flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 text-sm text-emerald-200 hover:bg-emerald-500/20"
              title={t("setup.quickProduct.button", "Tambah menu")}
            >
              <Plus size={16} /> <span className="hidden sm:inline">{t("setup.quickProduct.button", "Tambah menu")}</span>
            </button>
          )}
        </div>
        {productsLoaded && products.length > 0 && (
          <div className="flex justify-end">
            <ViewModeSwitcher mode={viewMode} onChange={setViewMode} />
          </div>
        )}
        <CameraScanner
          open={scanOpen}
          onClose={() => setScanOpen(false)}
          mode="continuous"
          hint={t("scanner.hintProduct", "Arahkan kamera ke barcode produk.")}
          onCode={(code) => {
            const q = code.toLowerCase();
            const exact = products.find((p) => (p.barcode && p.barcode.toLowerCase() === q) || (p.sku && p.sku.toLowerCase() === q));
            if (!exact) return t("scanner.notFound", "Kode {code} tidak ditemukan di produk.").replace("{code}", code);
            addToCart(exact);
            return t("scanner.added", "Ditambahkan: {name}").replace("{name}", exact.name);
          }}
        />
        {showQuickAdd && (
          <QuickAddProduct
            onClose={() => setShowQuickAdd(false)}
            onCreated={(p) => {
              loadProducts();
              setCart((prev) => [...prev, { productId: p.id, description: p.name, qty: 1, unitPrice: p.price }]);
            }}
          />
        )}

        {isSearching ? (
          <div>
            <h2 className="text-sm font-medium text-neutral-400 mb-2">{t("pos.searchResults", "Hasil pencarian ({n})").replace("{n}", String(filteredProducts.length))}</h2>
            {filteredProducts.length === 0 ? (
              <div className="text-sm text-neutral-500 py-4 text-center rounded-xl border border-neutral-800 bg-neutral-900/60">{t("pos.noMatchingProducts", "Tidak ada produk yang cocok.")}</div>
            ) : (
              <ProductCollection items={filteredProducts} mode={viewMode === "grid" ? "list" : viewMode} onAdd={(p) => addToCart(p as Product)} formatMoney={rupiah} />
            )}
          </div>
        ) : productsLoaded && products.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-700 bg-neutral-900/40 p-6 text-center space-y-3">
            <div className="text-sm font-medium text-neutral-200">{t("setup.pos.emptyTitle", "Belum ada menu untuk dijual")}</div>
            <p className="text-xs text-neutral-500">
              {canAddProduct
                ? t("setup.pos.emptyBody", "Tambahkan menu makanan/minuman pertama Anda di sini, atau impor banyak menu sekaligus dari Excel.")
                : t("setup.pos.emptyBodyCashier", "Minta pemilik atau manajer menambahkan menu di Inventory.")}
            </p>
            {canAddProduct && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setShowQuickAdd(true)}>{t("setup.quickProduct.title", "Tambah menu cepat")}</Button>
                <Link
                  href="/dashboard/inventory"
                  className="rounded-lg px-3 py-2 text-sm font-medium bg-white/5 border border-white/10 text-neutral-100 hover:bg-white/10"
                >
                  {t("setup.quickProduct.importLink", "Banyak menu? Import dari Excel")}
                </Link>
              </div>
            )}
          </div>
        ) : (
          grouped.map(({ category, label, items }) => (
            <div key={category}>
              <h2 className="text-sm font-medium text-neutral-400 uppercase mb-2">{label}</h2>
              <ProductCollection items={items} mode={viewMode} onAdd={(p) => addToCart(p as Product)} formatMoney={rupiah} />
            </div>
          ))
        )}
      </div>

      <div className="h-fit space-y-4 lg:sticky lg:top-16">
      <Card className="space-y-4 scroll-mt-16" id="pos-cart">
        <h2 className="font-medium">{t("pos.cart", "Keranjang")}</h2>
        {cart.length === 0 && <p className="text-sm text-neutral-500">{t("pos.emptyCart", "Belum ada item.")}</p>}
        <div className="space-y-2">
          {cart.map((l) => (
            <div key={l.productId} className="flex items-center justify-between text-sm">
              <div>
                <div>{l.description}</div>
                <div className="text-xs text-neutral-500">{rupiah(l.unitPrice)} x {l.qty}</div>
              </div>
              <div className="flex items-center gap-1">
                <button className="w-6 h-6 bg-neutral-800 rounded" onClick={() => updateQty(l.productId!, l.qty - 1)}>-</button>
                <span className="w-6 text-center">{l.qty}</span>
                <button className="w-6 h-6 bg-neutral-800 rounded" onClick={() => updateQty(l.productId!, l.qty + 1)}>+</button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2 border-t border-neutral-800 pt-3">
          <div className="flex gap-2">
            <input type="number" className="w-20 shrink-0 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm" placeholder={t("pos.discountPlaceholder", "Diskon Rp")}
              value={discount || ""} onChange={(e) => setDiscount(Number(e.target.value))} />
            <input className="flex-1 min-w-0 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm uppercase" placeholder={t("pos.voucherCodePlaceholder", "Kode voucher")}
              value={voucherCode} onChange={(e) => setVoucherCode(e.target.value)} />
            <Button variant="secondary" className="shrink-0 text-xs px-2.5" onClick={checkVoucher}>{t("pos.checkVoucher", "Cek")}</Button>
          </div>
          {voucherMsg && <div className="text-xs text-neutral-500">{voucherMsg}</div>}
          <div className="flex gap-4 text-xs text-neutral-400">
            <label className="flex items-center gap-1"><input type="checkbox" checked={applyTax} onChange={(e) => setApplyTax(e.target.checked)} /> {t("pos.tax", "Pajak")}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={applyServiceCharge} onChange={(e) => setApplyServiceCharge(e.target.checked)} /> {t("pos.serviceCharge", "Service Charge")}</label>
          </div>
        </div>

        <div className="border-t border-neutral-800 pt-3 flex justify-between font-semibold">
          <span>{t("pos.estimatedTotal", "Estimasi Total")}</span>
          <span>{rupiah(estimatedTotal)}</span>
        </div>

        {splitMode ? (
          <div className="space-y-2 rounded-lg border border-cyan-400/20 bg-cyan-400/5 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-cyan-200">{t("pos.split.title", "Split pembayaran")}</span>
              <button type="button" className="text-xs text-neutral-400 hover:text-neutral-200" onClick={() => { setSplitMode(false); setSplitRows([]); }}>
                {t("pos.split.single", "Satu metode saja")}
              </button>
            </div>
            {splitRows.map((r, i) => {
              const isLast = i === splitRows.length - 1;
              const before = splitRows.slice(0, i).reduce((sum, x) => sum + (x.amount || 0), 0);
              return (
                <div key={i} className="flex gap-2">
                  {isLast ? (
                    <div className="w-28 shrink-0 rounded-lg border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-300" title={t("pos.split.restHint", "Baris terakhir otomatis menerima sisa tagihan (termasuk pajak/service charge).")}>
                      {cart.length > 0 ? rupiah(Math.max(0, estimatedTotal - before)) : t("pos.split.restLabel", "Sisa tagihan")}
                    </div>
                  ) : (
                    <input
                      type="number"
                      className="w-28 shrink-0 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm"
                      value={r.amount || ""}
                      onChange={(e) => setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, amount: Math.max(0, Number(e.target.value)) } : x)))}
                    />
                  )}
                  <select
                    className="min-w-0 flex-1 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-sm"
                    value={r.method}
                    onChange={(e) => setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, method: e.target.value } : x)))}
                  >
                    {methods.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                  {splitRows.length > 2 && (
                    <button type="button" className="shrink-0 text-xs text-rose-300" onClick={() => setSplitRows((rows) => rows.filter((_, j) => j !== i))} aria-label={t("pos.split.remove", "Hapus")}>
                      ✕
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              className="text-xs text-cyan-300 hover:underline"
              onClick={() => setSplitRows((rows) => [...rows.slice(0, -1), { method: "cash", amount: 0 }, rows[rows.length - 1]])}
            >
              {t("pos.split.add", "+ Tambah metode")}
            </button>
            <p className="text-[11px] text-neutral-500">{t("pos.split.restHint", "Baris terakhir otomatis menerima sisa tagihan (termasuk pajak/service charge).")}</p>
            {splitRows.filter((r, i) => r.method !== "cash" && (i < splitRows.length - 1 ? r.amount > 0 : true)).map((r, i) => (
              <PaymentInstructions key={`${r.method}-${i}`} method={findMethod(r.method)} amount={r.amount} compact />
            ))}
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs text-neutral-500">{t("pos.paymentMethod", "Metode Pembayaran")}</label>
              <button type="button" className="text-xs text-cyan-300 hover:underline" onClick={startSplit}>
                {t("pos.split.toggle", "Split (mis. tunai + QRIS)")}
              </button>
            </div>
            <select
              className="w-full mt-1 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {methods.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>
        )}
        {!splitMode && <PaymentInstructions method={findMethod(method)} amount={estimatedTotal} />}

        <Button className="w-full" onClick={checkout} disabled={cart.length === 0 || checkoutBusy}>
          {checkoutBusy
            ? t("pos.payBusy", "Memproses...")
            : splitMode
              ? t("pos.split.payButton", "Bayar split {amount}").replace("{amount}", rupiah(estimatedTotal))
              : t("pos.payButton", "Bayar {amount}").replace("{amount}", rupiah(estimatedTotal))}
        </Button>

        {checkoutResult && (
          <div className="text-xs text-neutral-400 border-t border-neutral-800 pt-3 space-y-1">
            <div>{t("pos.orderCreated", "Order #{id} dibuat.").replace("{id}", checkoutResult.order.id.slice(0, 8))}</div>
            {checkoutResult.split && (
              <div className="space-y-2 pt-1">
                {splitPending.length === 0 ? (
                  <div className="text-emerald-300">{t("pos.split.done", "Split pembayaran tercatat. Tunai sudah dikonfirmasi.")}</div>
                ) : (
                  splitPending.map((p) => (
                    <div key={p.id} className="space-y-1 rounded-lg border border-amber-400/20 bg-amber-500/5 p-2">
                      <div className="text-amber-200">{t("pos.split.awaiting", "Menunggu {method} — {amount}").replace("{method}", findMethod(p.method)?.label ?? p.method).replace("{amount}", rupiah(p.amount))}</div>
                      <PaymentInstructions method={findMethod(p.method)} amount={p.amount} compact />
                      <Button className="w-full" disabled={confirmingPayment} onClick={() => confirmPendingPayment(p.id, p.method, p.amount)}>
                        {confirmingPayment ? t("pos.payBusy", "Memproses...") : t("pos.markReceived", "Tandai Diterima")}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}
            {checkoutResult.payment && checkoutResult.payment.method !== "cash" && checkoutResult.payment.status === "pending" && (
              <div className="space-y-2 pt-1">
                <PaymentInstructions method={findMethod(checkoutResult.payment.method)} amount={checkoutResult.payment.amount} />
                <Button className="w-full" disabled={confirmingPayment} onClick={() => confirmPendingPayment(checkoutResult.payment.id, checkoutResult.payment.method, checkoutResult.payment.amount)}>
                  {confirmingPayment ? t("pos.payBusy", "Memproses...") : t("pos.markReceived", "Tandai Diterima")}
                </Button>
              </div>
            )}
            {checkoutResult.payment && checkoutResult.payment.method === "cash" && (
              <Button
                variant="secondary"
                className="w-full mt-1"
                onClick={async () => {
                  await fetch(`/api/payments/${checkoutResult.payment.id}/confirm-cash`, { method: "POST" });
                  setCheckoutResult(null);
                }}
              >
                {t("pos.confirmCashReceived", "Konfirmasi Cash Diterima")}
              </Button>
            )}
            {/* Mengikuti cara cetak perangkat ini: dialog print (PC) atau Bluetooth/RawBT (HP & aplikasi Android). */}
            <PrintReceiptButton orderId={checkoutResult.order.id} label={t("pos.printReceipt", "Cetak Struk")} className="block w-full text-center text-emerald-400 underline mt-1 disabled:opacity-50" />
          </div>
        )}
      </Card>
        {/* Order terbuka di kolom kanan, di bawah keranjang — daftar produk di kiri tetap bebas
            untuk transaksi kasir. Daftar bisa digulir sendiri supaya tidak memanjangkan kolom. */}
        {openOrders.length > 0 && (
          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-neutral-400">{t("pos.openOrders", "Order Terbuka (belum dibayar)")}</h2>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-200">{openOrders.length}</span>
            </div>
            <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
              {openOrders.map((o) => (
                <div key={o.id} className="flex items-start justify-between gap-2 border-b border-neutral-900 pb-2 text-xs">
                  {/* Checkbox "pilih untuk digabung" dan tombol "Split" dihapus bersama kedua fitur
                      itu — lihat komentar panjang di atas filteredProducts. Tiap bill sekarang
                      selalu dibayar sendiri-sendiri, sehingga satu pembayaran = satu baris di
                      Transaction Center, tanpa baris "Dibatalkan" yang menyertainya. */}
                  {(() => {
                    // Order dari Rental PS: tampilkan unit PS, pelanggan, tanggal, jam mulai–selesai, dan lama main.
                    // Order F&B biasa: tanggal & jam order dibuat.
                    const time = o.rentalSessionId
                      ? buildOrderTimeLabel(o.rentalStartedAt ?? o.createdAt, o.rentalEndedAt, { dateStyle, units: durationUnits })
                      : buildOrderTimeLabel(o.createdAt, null, { dateStyle, units: durationUnits });
                    return (
                      <div className="min-w-0">
                        <div className="text-sm">
                          {o.rentalSessionId ? t("pos.orderTypeRental", "Rental") : t("pos.orderTypeFnb", "F&B")}
                          {o.rentalUnitName ? <span className="font-medium text-cyan-300"> · {o.rentalUnitName}</span> : null}
                          <span className="font-medium"> — {rupiah(o.total)}</span>
                        </div>
                        <div className="text-neutral-500 mt-0.5">
                          #{o.id.slice(0, 8)}
                          {time ? ` · ${time.date} · ${time.timeRange}${time.duration ? ` (${time.duration})` : ""}` : ""}
                          {o.rentalCustomerName ? ` · ${o.rentalCustomerName}` : ""}
                        </div>
                      </div>
                    );
                  })()}
                  <Button variant="secondary" className="shrink-0 px-2 py-1 text-xs" onClick={() => payOpenOrder(o.id)} disabled={payingOrderId === o.id}>
                    {payingOrderId === o.id
                      ? t("pos.payBusy", "Memproses...")
                      : splitMode
                        ? t("pos.split.payOpen", "Bayar (split)")
                        : t("pos.payWithMethod", "Bayar ({method})").replace("{method}", method)}
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
      {/* Ponsel/tablet: keranjang ada di bawah daftar produk, jadi tampilkan bilah ringkas yang
          selalu terlihat untuk langsung loncat ke keranjang & bayar. */}
      {cart.length > 0 && (
        <button
          type="button"
          onClick={() => document.getElementById("pos-cart")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="lg:hidden fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_30px_rgba(0,0,0,0.5)]"
        >
          <span>{t("pos.cart", "Keranjang")} ({cart.reduce((n, l) => n + l.qty, 0)})</span>
          <span>{rupiah(estimatedTotal)} →</span>
        </button>
      )}
    </div>
  );
}

async function getOutletId() {
  const res = await fetch("/api/outlets/default");
  const data = await res.json();
  return data.id;
}
