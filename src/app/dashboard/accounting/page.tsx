"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { ProcessingOverlay } from "@/components/ui/ProcessingOverlay";
import { confirmPaymentReceived } from "@/lib/payments/confirm-client";
import { fetchJsonArray, fetchJsonObject } from "@/lib/api/fetch-json";
import { useApi } from "@/lib/api/use-api";
import { useAuth } from "@/lib/auth/client";
import { hasPermission } from "@/lib/auth/permissions";
import { PeriodBar, PeriodPreset, resolvePeriodPreset, describePeriod } from "@/components/reports/PeriodPicker";
import { balanceSheetProfitLabels, formatPeriodLabel } from "@/lib/accounting/closing-split";
import { AuditTab } from "./AuditTab";
import { CalkTab } from "./CalkTab";
import { TabGuide, WorkflowGuide } from "./TabGuide";
import { HistoricalImportSection } from "./HistoricalImport";
import { MigrationSop } from "./MigrationSop";
import { ProfitLossSteps } from "./ProfitLossSteps";
import { ProfitLossMultiPeriod, type DrillTarget } from "./ProfitLossMultiPeriod";
import { cashBankOptionLabel } from "@/lib/payments/cash-bank-label";
import { BookOpen, ChevronRight, FileBarChart, HandCoins, LayoutDashboard, Lock, Settings2, ShieldCheck } from "lucide-react";
import { ACCOUNTING_OVERVIEW, accountingGroupOf, accountingTabFromSlug, accountingTabSlug, visibleAccountingGroups, type AccountingGroupId, type AccountingTab } from "@/lib/accounting/nav";
import { OverviewTab } from "./OverviewTab";
import "@/lib/i18n/dict-accounting-nav";
import Link from "next/link";
import { usePlanFeatures } from "@/lib/subscription/use-plan-features";
import { LockedFeaturePreview } from "@/components/dashboard/LockedFeaturePreview";
import "@/lib/i18n/dict-plan-preview";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { coaAccountName } from "@/lib/accounting/coa-data";
import { LEDGER_BULK_VOID_MAX, filterLedgerLines, ledgerDescriptionOptions, ledgerSourceLink, ledgerVoidPolicy, likelyDuplicateIds } from "@/lib/accounting/ledger-actions";
import { stockCardPeriodRange, type StockCardPeriodKind } from "@/lib/inventory/opname-timing";
import { outletDateYmd } from "@/lib/time/outlet-time";
import { useCurrency } from "@/lib/currency/client";
import "@/lib/i18n/dict-accounting";
import "@/lib/i18n/dict-coa";
import "@/lib/i18n/dict-expenses";
import "@/lib/i18n/dict-transactions";

// Formerly a hardcoded `const rupiah = (n) => \`Rp${...toLocaleString("id-ID")}\`` — every account
// balance on this page (Trial Balance, P&L, Neraca, Arus Kas, Piutang/Hutang, Jurnal, Saldo Awal)
// was always shown in Rupiah/id-ID formatting regardless of the outlet's own country/currency
// setting (see lib/currency/format.ts), unlike the Shift page which already reads it via
// useCurrency(). Each tab component below now calls `const { formatMoney: rupiah } = useCurrency()`
// so the same call sites automatically follow the outlet's configured currency.
const inputClsSm = "w-full rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs";
function Field({ label, children }: { label: string; children: any }) {
  return <label className="space-y-1 block"><div className="text-xs text-neutral-500">{label}</div>{children}</label>;
}
type Tab = AccountingTab;

const GROUP_META: Record<AccountingGroupId, { key: string; fallback: string; descKey: string; descFallback: string; icon: React.ReactNode }> = {
  overview: { key: "accNav.group.overview", fallback: "Ringkasan", descKey: "accNav.groupDesc.overview", descFallback: "Kinerja & kesehatan pembukuan", icon: <LayoutDashboard size={16} /> },
  statements: { key: "accNav.group.statements", fallback: "Laporan Keuangan", descKey: "accNav.groupDesc.statements", descFallback: "Laba Rugi, Neraca, Arus Kas, CALK", icon: <FileBarChart size={16} /> },
  ledger: { key: "accNav.group.ledger", fallback: "Buku Besar", descKey: "accNav.groupDesc.ledger", descFallback: "Jurnal, Neraca Saldo, daftar akun", icon: <BookOpen size={16} /> },
  arap: { key: "accNav.group.arap", fallback: "Piutang & Hutang", descKey: "accNav.groupDesc.arap", descFallback: "Tagihan pelanggan & supplier", icon: <HandCoins size={16} /> },
  control: { key: "accNav.group.control", fallback: "Kontrol & Tutup Buku", descKey: "accNav.groupDesc.control", descFallback: "Audit, rekonsiliasi, tutup periode", icon: <ShieldCheck size={16} /> },
  setup: { key: "accNav.group.setup", fallback: "Pengaturan", descKey: "accNav.groupDesc.setup", descFallback: "Pemetaan akun & migrasi data", icon: <Settings2 size={16} /> },
};

const TAB_LABEL_KEYS: Record<Tab, { key: string; fallback: string }> = {
  "Ringkasan": { key: "accNav.tab.overview", fallback: "Ringkasan Eksekutif" },
  "Chart of Accounts": { key: "accounting.tab.coa", fallback: "Chart of Accounts" },
  "Account Mapping": { key: "accounting.tab.mapping", fallback: "Account Mapping" },
  "Jurnal": { key: "accounting.tab.journal", fallback: "Jurnal" },
  "Neraca Saldo": { key: "accounting.tab.trialBalance", fallback: "Neraca Saldo" },
  "Piutang (AR)": { key: "accounting.tab.receivables", fallback: "Piutang (AR)" },
  "Hutang (AP)": { key: "accounting.tab.payables", fallback: "Hutang (AP)" },
  "Laba Rugi": { key: "accounting.tab.profitLoss", fallback: "Laba Rugi" },
  "Rekonsiliasi": { key: "accounting.tab.reconciliation", fallback: "Rekonsiliasi" },
  "Neraca": { key: "accounting.tab.balanceSheet", fallback: "Neraca" },
  "Arus Kas": { key: "accounting.tab.cashFlow", fallback: "Arus Kas" },
  "CALK (SAK EMKM)": { key: "accounting.tab.calk", fallback: "CALK (SAK EMKM)" },
  "Audit": { key: "accounting.tab.audit", fallback: "Audit" },
  "Tutup Periode": { key: "accounting.tab.periodLock", fallback: "Tutup Periode" },
  "Migrasi Data": { key: "accounting.tab.migration", fallback: "Migrasi Data" },
};

export default function AccountingPage() {
  const [outletId, setOutletId] = useState<string | null>(null);
  const [tab, setTabState] = useState<Tab>(ACCOUNTING_OVERVIEW);
  const [showWorkflow, setShowWorkflow] = useState(false);
  const { user } = useAuth();
  const { t } = useDashboardLang();
  // Paket Starter: halaman ini terbuka untuk Laba Rugi ringkas; sub-halaman pembukuan lain tetap
  // terlihat tapi menampilkan pratinjau terkunci (lihat STARTER_FEATURES di lib/subscription/pricing.ts).
  const plan = usePlanFeatures();
  const fullBooks = plan.has("accounting");
  const [tabChosen, setTabChosen] = useState(false);
  const role = (user?.role ?? "cashier") as any;
  const isMigrationRole = role === "superuser" || role === "owner";
  const canSeePeriodLock = hasPermission(role, "close_period") || hasPermission(role, "reopen_period");
  const groups = visibleAccountingGroups((tb) => (tb !== "Migrasi Data" || isMigrationRole) && (tb !== "Tutup Periode" || canSeePeriodLock));
  const visibleTabs = groups.flatMap((g) => g.tabs);
  const isLocked = (tb: Tab) => !fullBooks && tb !== "Laba Rugi";

  // Sub-halaman tersimpan di URL (?tab=laba-rugi) — bisa dibagikan/di-bookmark dan tombol Back bekerja.
  const setTab = (tb: Tab, mode: "push" | "replace" = "push") => {
    setTabState(tb);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", accountingTabSlug(tb));
    window.history[mode === "push" ? "pushState" : "replaceState"](null, "", url);
  };
  useEffect(() => {
    const read = () => {
      const want = accountingTabFromSlug(new URLSearchParams(window.location.search).get("tab"));
      if (want) {
        setTabChosen(true);
        setTabState(want);
      }
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  useEffect(() => {
    if (plan.loaded && !fullBooks && !tabChosen) setTabState("Laba Rugi");
  }, [plan.loaded, fullBooks, tabChosen]);
  const activeTab: Tab = visibleTabs.includes(tab) ? tab : ACCOUNTING_OVERVIEW;
  const activeGroup = groups.find((g) => g.id === accountingGroupOf(activeTab)) ?? groups[0];
  const openTab = (tb: Tab) => {
    if (!visibleTabs.includes(tb)) return;
    setTabChosen(true);
    setTab(tb);
    setShowWorkflow(false);
  };
  const tabLabel = (tb: Tab) => t(TAB_LABEL_KEYS[tb].key, TAB_LABEL_KEYS[tb].fallback);

  const { data: outlet } = useApi<{ id: string }>("/api/outlets/default");
  useEffect(() => {
    if (outlet) setOutletId(outlet.id);
  }, [outlet]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="gm-display text-2xl font-bold gm-gradient-title">{t("accounting.header.title", "Accounting")}</h1>
          <p className="text-sm text-neutral-500">{t("accounting.header.subtitle", "Setiap transaksi rental & POS otomatis membuat jurnal debit/kredit di sini.")}</p>
        </div>
        <Button variant="secondary" className="text-xs flex items-center gap-1.5 print:hidden" onClick={() => setShowWorkflow((s) => !s)}>
          <BookOpen size={14} /> {showWorkflow ? t("accounting.guide.hideWorkflow", "Tutup Panduan Alur Kerja") : t("accounting.guide.showWorkflow", "Panduan Alur Kerja")}
        </Button>
      </div>

      {showWorkflow && (
        <WorkflowGuide
          onClose={() => setShowWorkflow(false)}
          shortcuts={(["Neraca Saldo", "Audit", "Laba Rugi", "Tutup Periode"] as Tab[]).filter((tb) => visibleTabs.includes(tb))}
          tabLabel={(tb) => (TAB_LABEL_KEYS[tb as Tab] ? tabLabel(tb as Tab) : tb)}
          onOpenTab={(tb) => openTab(tb as Tab)}
        />
      )}

      {/* Menu dua tingkat: kelompok → sub-halaman (2026-11-12). */}
      <nav aria-label={t("accounting.header.title", "Accounting")} className="space-y-3 print:hidden">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {groups.map((g) => {
            const meta = GROUP_META[g.id];
            const active = g.id === activeGroup.id;
            return (
              <button
                key={g.id}
                onClick={() => openTab(g.tabs.find((tb) => !isLocked(tb)) ?? g.tabs[0])}
                aria-current={active ? "page" : undefined}
                className={`group rounded-xl border p-3 text-left transition ${active ? "border-cyan-400/50 bg-gradient-to-b from-cyan-500/15 to-transparent shadow-[0_0_0_1px_rgba(34,211,238,0.15),0_12px_30px_-18px_rgba(34,211,238,0.6)]" : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]"}`}
              >
                <span className={`flex items-center gap-2 text-sm font-medium ${active ? "text-cyan-200" : "text-neutral-200"}`}>
                  <span className={`grid h-7 w-7 place-items-center rounded-lg ${active ? "bg-cyan-400/20 text-cyan-200" : "bg-white/5 text-neutral-400 group-hover:text-neutral-200"}`}>{meta.icon}</span>
                  {t(meta.key, meta.fallback)}
                </span>
                <span className="mt-1.5 block text-[11px] leading-snug text-neutral-500">{t(meta.descKey, meta.descFallback)}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs text-neutral-500">
            {t(GROUP_META[activeGroup.id].key, GROUP_META[activeGroup.id].fallback)}
            <ChevronRight size={12} />
          </span>
          <div className="flex gap-1 overflow-x-auto rounded-full border border-white/10 bg-white/[0.02] p-1">
            {activeGroup.tabs.map((tb) => (
              <button
                key={tb}
                onClick={() => openTab(tb)}
                aria-current={activeTab === tb ? "page" : undefined}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition ${activeTab === tb ? "bg-cyan-400/15 text-cyan-200 shadow-[0_0_0_1px_rgba(34,211,238,0.35)]" : "text-neutral-400 hover:text-neutral-100"}`}
              >
                {tabLabel(tb)}
                {isLocked(tb) && <Lock size={11} className="inline ml-1 -mt-0.5 text-amber-300/80" />}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {outletId && activeTab !== ACCOUNTING_OVERVIEW && <TabGuide key={activeTab} tab={activeTab} label={tabLabel(activeTab)} />}

      {!outletId ? null : isLocked(activeTab) ? (
        <LockedFeaturePreview feature="accounting" compact note={t("planPreview.accountingTab", "Tab ini bagian dari pembukuan lengkap paket Pro. Laba Rugi ringkas tetap terbuka di paket Anda.")} />
      ) : activeTab === ACCOUNTING_OVERVIEW ? (
        <OverviewTab onOpen={openTab} />
      ) : activeTab === "Chart of Accounts" ? (
        <ChartOfAccountsTab outletId={outletId} />
      ) : activeTab === "Account Mapping" ? (
        <AccountMappingTab outletId={outletId} />
      ) : activeTab === "Jurnal" ? (
        <JournalTab outletId={outletId} />
      ) : activeTab === "Neraca Saldo" ? (
        <TrialBalanceTab outletId={outletId} />
      ) : activeTab === "Piutang (AR)" ? (
        <ReceivablesTab outletId={outletId} />
      ) : activeTab === "Hutang (AP)" ? (
        <PayablesTab outletId={outletId} />
      ) : activeTab === "Laba Rugi" ? (
        <ProfitLossTab outletId={outletId} />
      ) : activeTab === "Rekonsiliasi" ? (
        <ReconciliationTab outletId={outletId} />
      ) : activeTab === "Neraca" ? (
        <BalanceSheetTab outletId={outletId} />
      ) : activeTab === "Arus Kas" ? (
        <CashFlowTab outletId={outletId} />
      ) : activeTab === "CALK (SAK EMKM)" ? (
        <CalkTab />
      ) : activeTab === "Audit" ? (
        <AuditTab />
      ) : activeTab === "Tutup Periode" ? (
        <PeriodLockTab />
      ) : (
        <DataMigrationTab outletId={outletId} />
      )}
    </div>
  );
}

interface AccountRow {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: string;
  parentId: string | null;
  isPostingAllowed: boolean;
  isActive: boolean;
  isSystemAccount: boolean;
  costCenter: string | null;
  taxCode: string | null;
}

const TYPE_LABEL_KEYS: Record<string, { key: string; fallback: string }> = {
  asset: { key: "accounting.type.asset", fallback: "Aset" },
  liability: { key: "accounting.type.liability", fallback: "Liabilitas" },
  equity: { key: "accounting.type.equity", fallback: "Ekuitas" },
  revenue: { key: "accounting.type.revenue", fallback: "Pendapatan" },
  expense: { key: "accounting.type.expense", fallback: "Beban" },
};
const emptyAccountForm = { code: "", name: "", type: "asset", parentId: "", isPostingAllowed: true, costCenter: "", taxCode: "" };

/** Full Chart of Accounts CRUD: search/filter, tree + flat list view, create/edit/archive/delete, Header vs Posting Account distinction (headers group children in the tree and can never receive a journal posting — enforced server-side too). */
function ChartOfAccountsTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [view, setView] = useState<"tree" | "list">("tree");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [showInactive, setShowInactive] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyAccountForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState(emptyAccountForm);
  // Raw (untranslated) stored name of the account currently being edited, e.g. "CURRENT ASSETS"
  // for a default/system account whose editForm.name is displaying the localized "ASET LANCAR".
  // Needed so saveEdit can tell "user left the translated name untouched" apart from "user typed
  // a real rename" — see saveEdit below and the coaAccountName() doc comment in coa-data.ts.
  const [editOriginalRawName, setEditOriginalRawName] = useState<string | null>(null);

  const load = () => { fetchJsonArray(`/api/accounting/coa?outletId=${outletId}`).then(setRows); };
  useEffect(load, [outletId]);

  const createAccount = async () => {
    if (!form.code || !form.name) return showAlert(t("accounting.coa.alertRequiredFields", "Kode dan nama akun wajib diisi."));
    const res = await fetch("/api/accounting/coa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, outletId, parentId: form.parentId || null }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    setForm(emptyAccountForm);
    setShowForm(false);
    load();
  };

  const startEdit = (a: AccountRow) => {
    setEditingId(a.id);
    setEditOriginalRawName(a.name);
    setEditForm({ code: a.code, name: coaAccountName(t, a), type: a.type, parentId: a.parentId ?? "", isPostingAllowed: a.isPostingAllowed, costCenter: a.costCenter ?? "", taxCode: a.taxCode ?? "" });
  };
  const cancelEdit = () => { setEditingId(null); setEditForm(emptyAccountForm); setEditOriginalRawName(null); };
  const saveEdit = async (id: string) => {
    // If the name field still shows exactly the localized default name we pre-filled it with,
    // send the original raw (English) name back unchanged so the account stays recognized as a
    // default account in coaAccountName() and keeps translating in every language. Only send the
    // edited text verbatim when the user actually typed something different — a real rename.
    const nameUnchanged = editOriginalRawName !== null && editForm.name === coaAccountName(t, { code: editForm.code, name: editOriginalRawName });
    const nameToSave = nameUnchanged ? editOriginalRawName! : editForm.name;
    const res = await fetch(`/api/accounting/coa/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...editForm, name: nameToSave, parentId: editForm.parentId || null }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    cancelEdit();
    load();
  };
  const toggleActive = async (a: AccountRow) => {
    const res = await fetch(`/api/accounting/coa/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !a.isActive }) });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };
  const deleteAccount = async (a: AccountRow) => {
    if (!await showConfirm(t("accounting.coa.confirmDelete", 'Hapus akun "{account}"?').replace("{account}", `${a.code} — ${coaAccountName(t, a)}`))) return;
    const res = await fetch(`/api/accounting/coa/${a.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    if (data.softDeleted) showAlert(t("accounting.coa.archivedNotice", '"{name}" sudah pernah dipakai di jurnal, jadi diarsipkan (bukan dihapus permanen) agar riwayat jurnal tetap aman.').replace("{name}", coaAccountName(t, a)));
    load();
  };

  const matchesFilter = (a: AccountRow) => {
    if (!showInactive && !a.isActive) return false;
    if (typeFilter !== "all" && a.type !== typeFilter) return false;
    if (search && !`${a.code} ${a.name} ${coaAccountName(t, a)}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  };

  const byParent = new Map<string, AccountRow[]>();
  for (const a of rows) {
    if (!showInactive && !a.isActive) continue;
    const key = a.parentId ?? "__root__";
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(a);
  }
  for (const list of byParent.values()) list.sort((x, y) => x.code.localeCompare(y.code));

  // Tree mode used to ignore `search`/`typeFilter` entirely (only List mode applied them via
  // `matchesFilter`), so typing e.g. "wallet" left every unrelated Liabilitas row visible in the
  // tree. Fix: when a search term or type filter is active, only show accounts that themselves
  // match, plus their ancestor chain (so the tree stays navigable instead of orphaning matches).
  const searchActive = Boolean(search) || typeFilter !== "all";
  const matchesSearchType = (a: AccountRow) => {
    if (typeFilter !== "all" && a.type !== typeFilter) return false;
    if (search && !`${a.code} ${a.name} ${coaAccountName(t, a)}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  };
  const accountById = new Map(rows.map((a) => [a.id, a]));
  let treeVisibleIds: Set<string> | null = null;
  let treeMatchIds: Set<string> | null = null;
  if (searchActive) {
    treeVisibleIds = new Set<string>();
    treeMatchIds = new Set<string>();
    for (const a of rows) {
      if (!showInactive && !a.isActive) continue;
      if (!matchesSearchType(a)) continue;
      treeMatchIds.add(a.id);
      let cur: AccountRow | undefined = a;
      while (cur) {
        treeVisibleIds.add(cur.id);
        cur = cur.parentId ? accountById.get(cur.parentId) : undefined;
      }
    }
  }
  const childrenFor = (id: string) => {
    const list = byParent.get(id) ?? [];
    return treeVisibleIds ? list.filter((c) => treeVisibleIds!.has(c.id)) : list;
  };
  const treeRootList = treeVisibleIds ? (byParent.get("__root__") ?? []).filter((a) => treeVisibleIds!.has(a.id)) : (byParent.get("__root__") ?? []);

  const potentialParents = rows.filter((a) => a.isActive).sort((x, y) => x.code.localeCompare(y.code));

  const renderRow = (a: AccountRow, depth: number, recurse: boolean): any => (
    <div key={a.id}>
      {editingId === a.id ? (
        <div className="py-2 space-y-2 border-b border-neutral-900" style={{ paddingLeft: depth * 16 }}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input className="rounded bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs font-mono" value={editForm.code} onChange={(e) => setEditForm({ ...editForm, code: e.target.value })} placeholder={t("accounting.coa.placeholderCode", "Kode")} />
            <input className="rounded bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs col-span-2" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder={t("accounting.coa.placeholderName", "Nama")} />
            <select className="rounded bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs" value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}>
              {Object.entries(TYPE_LABEL_KEYS).map(([k, meta]) => <option key={k} value={k}>{t(meta.key, meta.fallback)}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <SearchableSelect
              className="col-span-2 text-xs"
              value={editForm.parentId}
              onChange={(v) => setEditForm({ ...editForm, parentId: v })}
              placeholder={t("accounting.coa.noParentOption", "(Tanpa induk / top-level)")}
              allowClear
              clearLabel={t("accounting.coa.noParentOption", "(Tanpa induk / top-level)")}
              options={potentialParents.filter((p) => p.id !== a.id).map((p) => ({ value: p.id, label: `${p.code} — ${coaAccountName(t, p)}` }))}
            />
            <label className="flex items-center gap-1 text-xs text-neutral-400"><input type="checkbox" checked={editForm.isPostingAllowed} onChange={(e) => setEditForm({ ...editForm, isPostingAllowed: e.target.checked })} /> {t("accounting.coa.postingAccountLabel", "Posting Account")}</label>
            <input className="rounded bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs" value={editForm.costCenter} onChange={(e) => setEditForm({ ...editForm, costCenter: e.target.value })} placeholder={t("accounting.coa.placeholderCostCenter", "Cost Center")} />
          </div>
          <div className="flex gap-2">
            <Button className="text-xs" onClick={() => saveEdit(a.id)}>{t("accounting.common.save", "Simpan")}</Button>
            <Button variant="ghost" className="text-xs" onClick={cancelEdit}>{t("accounting.common.cancel", "Batal")}</Button>
          </div>
        </div>
      ) : (
        <div className={`flex items-center justify-between py-1.5 border-b border-neutral-900 text-sm gap-2 ${!a.isActive ? "opacity-40" : ""} ${treeMatchIds && recurse && !treeMatchIds.has(a.id) ? "opacity-50" : ""}`} style={{ paddingLeft: depth * 16 }}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-xs text-neutral-500 w-14 shrink-0">{a.code}</span>
            <span className={`truncate ${!a.isPostingAllowed ? "font-semibold text-neutral-300" : ""}`}>{coaAccountName(t, a)}</span>
            {!a.isPostingAllowed && <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 shrink-0">{t("accounting.coa.headerBadge", "Header")}</span>}
            {!a.isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-900/40 text-red-400 shrink-0">{t("accounting.coa.inactiveBadge", "Nonaktif")}</span>}
            {treeMatchIds && recurse && !treeMatchIds.has(a.id) && <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 shrink-0">{t("accounting.coa.ancestorBadge", "induk")}</span>}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-xs text-neutral-500 mr-2 hidden sm:inline">{TYPE_LABEL_KEYS[a.type] ? t(TYPE_LABEL_KEYS[a.type].key, TYPE_LABEL_KEYS[a.type].fallback) : a.type}</span>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => startEdit(a)}>{t("accounting.common.edit", "Edit")}</Button>
            <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => toggleActive(a)}>{a.isActive ? t("accounting.coa.archiveButton", "Arsipkan") : t("accounting.coa.activateButton", "Aktifkan")}</Button>
            <Button variant="ghost" className="text-xs px-2 py-1 text-red-400" onClick={() => deleteAccount(a)}>{t("accounting.common.delete", "Hapus")}</Button>
          </div>
        </div>
      )}
      {recurse && childrenFor(a.id).map((child) => renderRow(child, depth + 1, true))}
    </div>
  );

  const flatFiltered = rows.filter(matchesFilter).sort((x, y) => x.code.localeCompare(y.code));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("accounting.coa.searchPlaceholder", "Cari kode/nama akun...")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">{t("accounting.coa.allTypes", "Semua Tipe")}</option>
          {Object.entries(TYPE_LABEL_KEYS).map(([k, meta]) => <option key={k} value={k}>{t(meta.key, meta.fallback)}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs text-neutral-400"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> {t("accounting.coa.showInactiveLabel", "Tampilkan nonaktif")}</label>
        <div className="flex-1" />
        <div className="flex rounded-lg overflow-hidden border border-neutral-700">
          <button className={`px-3 py-1.5 text-xs ${view === "tree" ? "bg-emerald-600 text-white" : "bg-neutral-800 text-neutral-400"}`} onClick={() => setView("tree")}>{t("accounting.coa.viewTree", "Tree")}</button>
          <button className={`px-3 py-1.5 text-xs ${view === "list" ? "bg-emerald-600 text-white" : "bg-neutral-800 text-neutral-400"}`} onClick={() => setView("list")}>{t("accounting.coa.viewList", "List")}</button>
        </div>
        <Button className="text-xs" onClick={() => setShowForm((s) => !s)}>{showForm ? t("accounting.common.close", "Tutup") : t("accounting.coa.newAccountButton", "+ Akun Baru")}</Button>
      </div>

      {showForm && (
        <Card className="space-y-2 border-emerald-500/40">
          <h2 className="font-medium text-sm">{t("accounting.coa.newAccountHeading", "Akun Baru")}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm font-mono" placeholder={t("accounting.coa.placeholderCodeExample", "Kode (mis. 4650)")} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            <input className="col-span-2 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("accounting.coa.placeholderAccountName", "Nama akun")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {Object.entries(TYPE_LABEL_KEYS).map(([k, meta]) => <option key={k} value={k}>{t(meta.key, meta.fallback)}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <SearchableSelect
              className="col-span-2"
              value={form.parentId}
              onChange={(v) => setForm({ ...form, parentId: v })}
              placeholder={t("accounting.coa.noParentOption", "(Tanpa induk / top-level)")}
              allowClear
              clearLabel={t("accounting.coa.noParentOption", "(Tanpa induk / top-level)")}
              options={potentialParents.map((p) => ({ value: p.id, label: `${p.code} — ${coaAccountName(t, p)}` }))}
            />
            <label className="flex items-center gap-1 text-xs text-neutral-400"><input type="checkbox" checked={form.isPostingAllowed} onChange={(e) => setForm({ ...form, isPostingAllowed: e.target.checked })} /> {t("accounting.coa.postingAccountLabel", "Posting Account")}</label>
            <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("accounting.coa.placeholderCostCenterOptional", "Cost Center (opsional)")} value={form.costCenter} onChange={(e) => setForm({ ...form, costCenter: e.target.value })} />
          </div>
          <p className="text-xs text-neutral-500">{t("accounting.coa.postingHelperText", 'Uncheck "Posting Account" untuk membuat akun Header (grouping) — header tidak bisa menerima jurnal langsung, hanya mengelompokkan akun turunannya di tree view.')}</p>
          <Button className="text-xs" onClick={createAccount}>{t("accounting.coa.saveAccountButton", "Simpan Akun")}</Button>
        </Card>
      )}

      <Card className="!p-0 overflow-hidden">
        <div className="max-h-[65vh] overflow-y-auto px-3">
          {view === "tree"
            ? treeRootList.map((a) => renderRow(a, 0, true))
            : flatFiltered.map((a) => renderRow(a, 0, false))}
          {rows.length === 0 && <p className="text-sm text-neutral-500 py-6 text-center">{t("accounting.common.loading", "Memuat...")}</p>}
          {rows.length > 0 && searchActive && treeRootList.length === 0 && view === "tree" && (
            <p className="text-sm text-neutral-500 py-6 text-center">{t("accounting.coa.noMatch", "Tidak ada akun yang cocok.")}</p>
          )}
        </div>
      </Card>
    </div>
  );
}

const MAPPING_MODULE_LABEL_KEYS: Record<string, { key: string; fallback: string }> = {
  rental: { key: "accounting.mapping.module.rental", fallback: "Rental" },
  fnb: { key: "accounting.mapping.module.fnb", fallback: "F&B (Revenue)" },
  fnb_cogs: { key: "accounting.mapping.module.fnbCogs", fallback: "F&B (HPP)" },
  ppob: { key: "accounting.mapping.module.ppob", fallback: "PPOB" },
  expense: { key: "accounting.mapping.module.expense", fallback: "Expense" },
  asset: { key: "accounting.mapping.module.asset", fallback: "Asset" },
  asset_accum_depr: { key: "accounting.mapping.module.assetAccumDepr", fallback: "Akumulasi Penyusutan" },
  depreciation: { key: "accounting.mapping.module.depreciation", fallback: "Beban Penyusutan" },
  payment: { key: "accounting.mapping.module.payment", fallback: "Payment" },
  product: { key: "accounting.mapping.module.product", fallback: "Product/Inventory" },
  other: { key: "accounting.mapping.module.other", fallback: "Lainnya" },
};

/** "⚙️ ACCOUNT MAPPING" — Module → Transaction → Default Account routing so cashiers never pick a COA code manually; the posting engine reads this table first and only falls back to its hardcoded default if a row is missing/inactive. */
function AccountMappingTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const [rows, setRows] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAccountId, setEditAccountId] = useState("");
  // Nama transaksi dan label kini ikut bisa diubah — sebelumnya Edit hanya mengganti akun tujuan,
  // sehingga satu huruf yang salah ketik di kunci transaksi memaksa baris itu dihapus dan dibuat
  // ulang dari nol.
  const [editKey, setEditKey] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ module: "rental", transactionKey: "", accountId: "", label: "" });

  const load = () => {
    fetchJsonArray(`/api/account-mappings?outletId=${outletId}`).then(setRows);
    fetchJsonArray(`/api/accounting/coa?outletId=${outletId}`).then(setAccounts);
  };
  useEffect(load, [outletId]);

  const postableAccounts = accounts.filter((a) => a.isPostingAllowed && a.isActive).sort((x, y) => x.code.localeCompare(y.code));

  const createMapping = async () => {
    if (!form.transactionKey || !form.accountId) return showAlert(t("accounting.mapping.alertRequiredFields", "Transaction key dan akun tujuan wajib diisi."));
    const res = await fetch("/api/account-mappings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, outletId }) });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    setForm({ module: "rental", transactionKey: "", accountId: "", label: "" });
    setShowForm(false);
    load();
  };

  const saveEdit = async (id: string) => {
    if (!editKey.trim()) return showAlert(t("accounting.mapping.alertKeyRequired", "Nama transaksi tidak boleh kosong."));
    const res = await fetch(`/api/account-mappings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      // label sengaja dikirim null saat dikosongkan, bukan string kosong — kolomnya nullable dan
      // tabel menampilkan "-" untuk null, jadi mengosongkannya harus benar-benar mengosongkan.
      body: JSON.stringify({ accountId: editAccountId, transactionKey: editKey.trim(), label: editLabel.trim() || null }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    setEditingId(null);
    load();
  };

  const toggleActive = async (m: any) => {
    const res = await fetch(`/api/account-mappings/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !m.isActive }) });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  const deleteMapping = async (m: any) => {
    if (!await showConfirm(t("accounting.mapping.confirmDelete", 'Hapus mapping "{label}"? Modul ini akan kembali memakai akun default bawaan sistem.').replace("{label}", m.label ?? m.transactionKey))) return;
    const res = await fetch(`/api/account-mappings/${m.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  const grouped = new Map<string, any[]>();
  for (const m of rows) {
    if (!grouped.has(m.module)) grouped.set(m.module, []);
    grouped.get(m.module)!.push(m);
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-neutral-500">
        {t("accounting.mapping.explainer", "Kasir dan modul lain (Rental, F&B, PPOB, Expense, Asset, Payment) tidak pernah memilih akun COA secara manual — sistem otomatis memilih akun dari tabel ini berdasarkan modul + jenis transaksi. Ubah baris di bawah untuk mengarahkan transaksi ke akun COA lain; hapus baris untuk kembali ke akun default bawaan sistem.")}
      </p>

      {/*
       * Peringatan ini ada karena kolom "Transaksi" kini bisa diubah, dan namanya menyesatkan.
       * Isinya bukan label bebas melainkan KUNCI PENCARIAN yang dipakai kode: getMappedAccountId()
       * mencari baris berdasarkan modul + kunci ini. Mengubahnya menjadi teks yang tidak dikenali
       * kode TIDAK menimbulkan galat apa pun — barisnya sekadar berhenti dipakai, dan modulnya
       * diam-diam kembali ke akun default bawaan. Kegagalan yang tidak bersuara seperti itu bisa
       * berbulan-bulan tidak ketahuan, jadi harus dikatakan di muka.
       */}
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-neutral-300">
        <span className="font-semibold text-amber-300">{t("accounting.mapping.keyWarningTitle", "Tentang kolom \"Transaksi\":")}</span>{" "}
        {t("accounting.mapping.keyWarningBody", "kolom ini bukan sekadar nama — ini kunci yang dicari sistem saat memilih akun. Kalau diganti jadi kata yang tidak dikenali sistem, barisnya berhenti dipakai tanpa pesan error apa pun, dan transaksinya kembali memakai akun default bawaan. Kolom \"Label\" aman diubah sesuka Anda; itu murni nama tampilan.")}
      </div>

      <div className="flex justify-end">
        <Button className="text-xs" onClick={() => setShowForm((s) => !s)}>{showForm ? t("accounting.common.close", "Tutup") : t("accounting.mapping.newMappingButton", "+ Mapping Baru")}</Button>
      </div>

      {showForm && (
        <Card className="space-y-2 border-emerald-500/40">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })}>
              {Object.entries(MAPPING_MODULE_LABEL_KEYS).map(([k, meta]) => <option key={k} value={k}>{t(meta.key, meta.fallback)}</option>)}
            </select>
            <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("accounting.mapping.placeholderTransactionKey", "Transaction key (mis. ps5, food, pulsa)")} value={form.transactionKey} onChange={(e) => setForm({ ...form, transactionKey: e.target.value })} />
            <SearchableSelect
              className="col-span-2"
              value={form.accountId}
              onChange={(v) => setForm({ ...form, accountId: v })}
              placeholder={t("accounting.mapping.chooseTargetAccount", "Pilih akun tujuan...")}
              options={postableAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${coaAccountName(t, a)}` }))}
            />
          </div>
          <input className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" placeholder={t("accounting.mapping.placeholderLabel", "Label (opsional, mis. Rental PS5)")} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <Button className="text-xs" onClick={createMapping}>{t("accounting.mapping.saveMappingButton", "Simpan Mapping")}</Button>
        </Card>
      )}

      {[...grouped.entries()].map(([module, list]) => (
        <Card key={module}>
          <h2 className="font-medium text-sm mb-2">{MAPPING_MODULE_LABEL_KEYS[module] ? t(MAPPING_MODULE_LABEL_KEYS[module].key, MAPPING_MODULE_LABEL_KEYS[module].fallback) : module}</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500 border-b border-neutral-800">
                <th className="py-2">{t("accounting.mapping.table.transaction", "Transaksi")}</th><th>{t("accounting.mapping.table.label", "Label")}</th><th>{t("accounting.mapping.table.targetAccount", "Akun Tujuan")}</th><th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id} className={`border-b border-neutral-900 ${!m.isActive ? "opacity-40" : ""}`}>
                  <td className="py-2 font-mono text-xs">
                    {editingId === m.id ? (
                      <input
                        className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs font-mono"
                        value={editKey}
                        onChange={(e) => setEditKey(e.target.value)}
                        // Kunci selalu dicari dalam huruf kecil oleh getMappedAccountId, jadi
                        // ditampilkan huruf kecil sejak diketik — bukan dikoreksi diam-diam saat
                        // disimpan, supaya yang terlihat di layar sama dengan yang tersimpan.
                        onBlur={() => setEditKey((k) => k.trim().toLowerCase())}
                      />
                    ) : (
                      m.transactionKey
                    )}
                  </td>
                  <td className="text-xs text-neutral-400">
                    {editingId === m.id ? (
                      <input
                        className="w-full rounded bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs"
                        value={editLabel}
                        placeholder={t("accounting.mapping.placeholderLabelShort", "Nama tampilan (opsional)")}
                        onChange={(e) => setEditLabel(e.target.value)}
                      />
                    ) : (
                      m.label ?? "-"
                    )}
                  </td>
                  <td className="text-xs">
                    {editingId === m.id ? (
                      <SearchableSelect
                        className="text-xs"
                        value={editAccountId}
                        onChange={setEditAccountId}
                        options={postableAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${coaAccountName(t, a)}` }))}
                      />
                    ) : (
                      <span className="font-mono">{m.accountCode}</span>
                    )}{" "}
                    {editingId !== m.id && <span className="text-neutral-500">{coaAccountName(t, { code: m.accountCode, name: m.accountName })}</span>}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {editingId === m.id ? (
                      <>
                        <Button className="text-xs px-2 py-1 mr-1" onClick={() => saveEdit(m.id)}>{t("accounting.common.save", "Simpan")}</Button>
                        <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => setEditingId(null)}>{t("accounting.common.cancel", "Batal")}</Button>
                      </>
                    ) : (
                      <>
                        <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => { setEditingId(m.id); setEditAccountId(m.accountId); setEditKey(m.transactionKey); setEditLabel(m.label ?? ""); }}>{t("accounting.common.edit", "Edit")}</Button>
                        <Button variant="ghost" className="text-xs px-2 py-1" onClick={() => toggleActive(m)}>{m.isActive ? t("accounting.mapping.deactivateButton", "Nonaktifkan") : t("accounting.coa.activateButton", "Aktifkan")}</Button>
                        <Button variant="ghost" className="text-xs px-2 py-1 text-red-400" onClick={() => deleteMapping(m)}>{t("accounting.common.delete", "Hapus")}</Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
      {rows.length === 0 && <p className="text-sm text-neutral-500">{t("accounting.mapping.emptyState", "Belum ada mapping tersimpan — sistem memakai akun default bawaan.")}</p>}
    </div>
  );
}

const SOURCE_TYPE_LABEL_KEYS: Record<string, { key: string; fallback: string }> = {
  manual: { key: "accounting.journal.source.manual", fallback: "Manual" },
  rental: { key: "accounting.journal.source.rental", fallback: "Rental" },
  pos: { key: "accounting.journal.source.pos", fallback: "POS" },
  purchase_invoice: { key: "accounting.journal.source.purchaseInvoice", fallback: "Purchase Invoice" },
  purchase_payment: { key: "accounting.journal.source.purchasePayment", fallback: "Purchase Payment" },
  purchase_return: { key: "accounting.journal.source.purchaseReturn", fallback: "Purchase Return" },
  expense: { key: "accounting.journal.source.expense", fallback: "Expense" },
  refund: { key: "accounting.journal.source.refund", fallback: "Refund" },
  asset_purchase: { key: "accounting.journal.source.assetPurchase", fallback: "Pembelian Aset" },
  asset_purchase_payment: { key: "accounting.journal.source.assetPurchasePayment", fallback: "Bayar Utang Aset" },
  historical_import: { key: "accounting.journal.source.historicalImport", fallback: "Impor Historis" },
  asset_disposal: { key: "accounting.journal.source.assetDisposal", fallback: "Pelepasan Aset" },
  depreciation: { key: "accounting.journal.source.depreciation", fallback: "Penyusutan" },
  receivable_payment: { key: "accounting.journal.source.receivablePayment", fallback: "Pelunasan Piutang" },
  opening_balance: { key: "accounting.journal.source.openingBalance", fallback: "Saldo Awal" },
  ppob: { key: "accounting.journal.source.ppob", fallback: "PPOB" },
  other_income: { key: "accounting.journal.source.otherIncome", fallback: "Pendapatan Lain-lain" },
  home_rental: { key: "accounting.journal.source.homeRental", fallback: "Home Rental" },
  membership_fee: { key: "accounting.journal.source.membershipFee", fallback: "Iuran Membership" },
  cash_deposit: { key: "accounting.journal.source.cashDeposit", fallback: "Setoran Kas" },
  cash_transfer: { key: "accounting.journal.source.cashTransfer", fallback: "Pindah Kas" },
  inventory_adjustment: { key: "accounting.journal.source.inventoryAdjustment", fallback: "Penyesuaian Persediaan" },
  time_credit: { key: "accounting.journal.source.timeCredit", fallback: "Saldo Waktu Member" },
};

const emptyJournalLine = () => ({ accountId: "", debit: "", credit: "", description: "" });

function JournalTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [entries, setEntries] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ entryDate: new Date().toISOString().slice(0, 10), reference: "", description: "", lines: [emptyJournalLine(), emptyJournalLine()] });
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();
  const role = (user?.role ?? "cashier") as any;
  const canPostManual = hasPermission(role, "post_manual_journal");

  const load = () => {
    const qs = sourceFilter === "all" ? "" : `&sourceType=${sourceFilter}`;
    fetchJsonArray(`/api/accounting/journal?outletId=${outletId}${qs}`).then(setEntries);
    fetchJsonArray(`/api/accounting/coa?outletId=${outletId}`).then(setAccounts);
  };
  useEffect(load, [outletId, sourceFilter]);

  const postableAccounts = accounts.filter((a) => a.isPostingAllowed && a.isActive).sort((x, y) => x.code.localeCompare(y.code));

  const totalDebit = form.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = form.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced = form.lines.length >= 2 && totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 1;

  const addLine = () => setForm({ ...form, lines: [...form.lines, emptyJournalLine()] });
  const removeLine = (i: number) => setForm({ ...form, lines: form.lines.filter((_, idx) => idx !== i) });
  const updateLine = (i: number, patch: Partial<ReturnType<typeof emptyJournalLine>>) =>
    setForm({ ...form, lines: form.lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)) });

  const submitManual = async () => {
    if (!form.description) return showAlert(t("accounting.journal.alertDescriptionRequired", "Deskripsi jurnal wajib diisi."));
    if (!isBalanced) return showAlert(t("accounting.journal.alertMustBalance", "Total debit dan kredit harus sama dan lebih dari 0."));
    setSaving(true);
    try {
      const res = await fetch("/api/accounting/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outletId, entryDate: new Date(form.entryDate).toISOString(), reference: form.reference || undefined, description: form.description, lines: form.lines }),
      });
      const data = await res.json();
      if (!res.ok) return showAlert(data.error);
      setForm({ entryDate: new Date().toISOString().slice(0, 10), reference: "", description: "", lines: [emptyJournalLine(), emptyJournalLine()] });
      setShowForm(false);
      load();
    } finally {
      setSaving(false);
    }
  };

  const voidEntry = async (e: any) => {
    const reason = await showPrompt(t("accounting.journal.voidPrompt", 'Alasan pembatalan jurnal "{description}"?').replace("{description}", e.description), { tone: "danger", multiline: true, confirmLabel: "Void" });
    if (reason === null) return;
    const res = await fetch(`/api/accounting/journal/${e.id}/void`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason || undefined }) });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
          <option value="all">{t("accounting.journal.allSources", "Semua Sumber")}</option>
          <option value="manual">{t(SOURCE_TYPE_LABEL_KEYS.manual.key, SOURCE_TYPE_LABEL_KEYS.manual.fallback)}</option>
          {Object.entries(SOURCE_TYPE_LABEL_KEYS).filter(([k]) => k !== "manual").map(([k, meta]) => <option key={k} value={k}>{t(meta.key, meta.fallback)}</option>)}
        </select>
        <div className="flex-1" />
        {canPostManual && <Button className="text-xs" onClick={() => setShowForm((s) => !s)}>{showForm ? t("accounting.common.close", "Tutup") : t("accounting.journal.newManualButton", "+ Jurnal Manual")}</Button>}
      </div>

      {showForm && (
        <Card className="space-y-3 border-emerald-500/40">
          <h2 className="font-medium text-sm">{t("accounting.journal.formHeading", "Input Jurnal Manual")}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <Field label={t("accounting.journal.fieldDate", "Tanggal")}><input type="date" className={inputClsSm} value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} /></Field>
            <Field label={t("accounting.journal.fieldReference", "Referensi (opsional)")}><input className={inputClsSm} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
            <Field label={t("accounting.journal.fieldDescription", "Deskripsi")}><input className={inputClsSm} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={t("accounting.journal.placeholderDescriptionExample", "mis. Penyesuaian saldo kas")} /></Field>
          </div>

          <div className="space-y-2">
            {form.lines.map((line, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center border-b border-neutral-800/60 pb-2 sm:border-0 sm:pb-0">
                <SearchableSelect
                  className="col-span-12 sm:col-span-4"
                  value={line.accountId}
                  onChange={(v) => updateLine(i, { accountId: v })}
                  placeholder={t("accounting.common.chooseAccount", "Pilih akun...")}
                  options={postableAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${coaAccountName(t, a)}` }))}
                />
                <input className={`${inputClsSm} col-span-12 sm:col-span-2`} placeholder={t("accounting.journal.placeholderKeterangan", "Keterangan")} value={line.description} onChange={(e) => updateLine(i, { description: e.target.value })} />
                <input type="number" className={`${inputClsSm} col-span-5 sm:col-span-2`} placeholder={t("accounting.common.debit", "Debit")} value={line.debit} onChange={(e) => updateLine(i, { debit: e.target.value, credit: e.target.value ? "" : line.credit })} />
                <input type="number" className={`${inputClsSm} col-span-5 sm:col-span-2`} placeholder={t("accounting.common.credit", "Kredit")} value={line.credit} onChange={(e) => updateLine(i, { credit: e.target.value, debit: e.target.value ? "" : line.debit })} />
                <button className="col-span-2 text-xs text-red-400 hover:underline" onClick={() => removeLine(i)} disabled={form.lines.length <= 2}>{t("accounting.journal.removeLineButton", "Hapus baris")}</button>
              </div>
            ))}
          </div>
          <Button variant="secondary" className="text-xs" onClick={addLine}>{t("accounting.journal.addLineButton", "+ Tambah Baris")}</Button>

          <div className="flex items-center justify-between text-sm border-t border-neutral-800 pt-2">
            <div className="flex gap-4">
              <span>{t("accounting.common.totalDebitLabel", "Total Debit:")} <strong>{rupiah(totalDebit)}</strong></span>
              <span>{t("accounting.common.totalCreditLabel", "Total Kredit:")} <strong>{rupiah(totalCredit)}</strong></span>
            </div>
            <span className={isBalanced ? "text-emerald-400" : "text-red-400"}>{isBalanced ? t("accounting.common.balanceOk", "Balance ✓") : t("accounting.journal.notBalanced", "Belum balance")}</span>
          </div>

          <Button onClick={submitManual} disabled={saving || !isBalanced}>{saving ? t("accounting.common.saving", "Menyimpan...") : t("accounting.journal.postButton", "Posting Jurnal")}</Button>
        </Card>
      )}

      {entries.length === 0 && <p className="text-sm text-neutral-500">{t("accounting.journal.emptyState", "Belum ada jurnal.")}</p>}
      {entries.map((e) => (
        <Card key={e.id}>
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="text-sm font-medium">{e.description}</div>
              <div className="text-xs text-neutral-500">{e.reference} · {new Date(e.entryDate).toLocaleString("id-ID")} · {SOURCE_TYPE_LABEL_KEYS[e.sourceType] ? t(SOURCE_TYPE_LABEL_KEYS[e.sourceType].key, SOURCE_TYPE_LABEL_KEYS[e.sourceType].fallback) : e.sourceType}</div>
            </div>
            <div className="flex items-center gap-2">
              {e.status === "void" && <span className="text-xs text-red-400">{t("accounting.journal.voidBadge", "VOID")}</span>}
              {e.status !== "void" && e.sourceType === "manual" && canPostManual && (
                <Button variant="ghost" className="text-xs px-2 py-1 text-red-400" onClick={() => voidEntry(e)}>{t("accounting.journal.voidButton", "Batalkan")}</Button>
              )}
            </div>
          </div>
          <table className="w-full text-xs">
            <tbody>
              {e.lines.map((l: any) => (
                <tr key={l.id} className="border-t border-neutral-900">
                  <td className="py-1 font-mono">{l.accountCode}</td>
                  <td>{l.accountCode ? coaAccountName(t, { code: l.accountCode, name: l.accountName }) : l.accountName}</td>
                  <td className="text-right">{l.debit > 0 ? rupiah(l.debit) : ""}</td>
                  <td className="text-right">{l.credit > 0 ? rupiah(l.credit) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
    </div>
  );
}

function DownloadButtons({ outletId, reportType, from, to, showZero }: { outletId: string; reportType: string; from?: string; to?: string; showZero?: boolean }) {
  const { t, lang } = useDashboardLang();
  const plan = usePlanFeatures();
  if (!plan.has("accounting")) {
    // Ekspor laporan termasuk pembukuan lengkap (Pro) — tombolnya tetap terlihat, terkunci.
    return (
      <Link href="/dashboard/billing" className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200 hover:bg-amber-500/10">
        <Lock size={12} /> {t("planPreview.exportLocked", "Ekspor PDF/Excel (Pro)")}
      </Link>
    );
  }
  const qs = new URLSearchParams({ outletId, type: reportType, lang, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(showZero ? { showZero: "1" } : {}) });
  return (
    <div className="flex gap-2">
      <a href={`/api/accounting/reports/export?${qs}&format=xlsx`} target="_blank" rel="noreferrer">
        <Button variant="secondary" className="text-xs">{t("accounting.download.excel", "Download Excel")}</Button>
      </a>
      <a href={`/api/accounting/reports/export?${qs}&format=pdf`} target="_blank" rel="noreferrer">
        <Button variant="secondary" className="text-xs">{t("accounting.download.pdf", "Download PDF")}</Button>
      </a>
    </div>
  );
}

function usePeriodState(defaultPreset: PeriodPreset = "this_month") {
  const [preset, setPreset] = useState<PeriodPreset>(defaultPreset);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const { from, to } = resolvePeriodPreset(preset, customFrom, customTo);
  return { preset, setPreset, customFrom, setCustomFrom, customTo, setCustomTo, from, to };
}

function TrialBalanceTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [rows, setRows] = useState<any[]>([]);
  const [showZero, setShowZero] = useState(false);
  const period = usePeriodState("this_month");
  // Drill-down per akun — komponen AccountLedgerModal yang sama sudah dipakai Laba Rugi dan Neraca;
  // Neraca Saldo satu-satunya laporan yang belum punya, padahal justru di sinilah angka mentah
  // debit/kredit paling sering memunculkan pertanyaan "ini isinya apa".
  const [drillDown, setDrillDown] = useState<{ accountId: string; code: string; name: string; balance: number } | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams({ outletId, ...(period.from ? { from: period.from } : {}), ...(period.to ? { to: period.to } : {}) });
    fetchJsonArray(`/api/accounting/trial-balance?${qs}`).then(setRows);
  }, [outletId, period.from, period.to]);

  const totalDebit = rows.filter((r) => r.isPostingAllowed).reduce((s, r) => s + r.debit, 0);
  const totalCredit = rows.filter((r) => r.isPostingAllowed).reduce((s, r) => s + r.credit, 0);

  const byId = new Map(rows.map((r) => [r.accountId, r]));
  const childrenOf = new Map<string, any[]>();
  for (const r of rows) {
    const key = r.parentId ?? "__root__";
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key)!.push(r);
  }
  for (const list of childrenOf.values()) list.sort((a, b) => a.code.localeCompare(b.code));

  const amountsCache = new Map<string, { debit: number; credit: number; balance: number }>();
  const computeAmounts = (id: string): { debit: number; credit: number; balance: number } => {
    if (amountsCache.has(id)) return amountsCache.get(id)!;
    const row = byId.get(id);
    let result: { debit: number; credit: number; balance: number };
    if (row?.isPostingAllowed) {
      result = { debit: row.debit, credit: row.credit, balance: row.balance };
    } else {
      const kids = childrenOf.get(id) ?? [];
      result = kids.reduce((acc, k) => { const a = computeAmounts(k.accountId); return { debit: acc.debit + a.debit, credit: acc.credit + a.credit, balance: acc.balance + a.balance }; }, { debit: 0, credit: 0, balance: 0 });
    }
    amountsCache.set(id, result);
    return result;
  };

  /*
   * Saldo yang BERLAWANAN ARAH dengan sifat akunnya.
   *
   * computeTrialBalance sudah menandatangani saldo sesuai normalBalance tiap akun, jadi saldo
   * NEGATIF berarti akunnya bergerak ke arah yang secara akuntansi tidak mungkin: aset yang
   * jumlahnya kurang dari nol, atau liabilitas yang justru menjadi piutang. Itu bukan sekadar angka
   * jelek — itu tanda pembukuan sudah tidak cocok dengan kenyataan fisik.
   *
   * Sebelumnya angka seperti itu tampil sebagai baris biasa, tidak berbeda dari yang lain. Pada
   * outlet XTREAM, "Saldo Provider PPOB (1151)" bernilai Rp-69.975 — saldo deposit yang mustahil
   * negatif di dunia nyata — dan tidak ada apa pun di layar yang menandainya. Penyebabnya:
   * getPpobProviderSaldoBalance() di lib/ppob/engine.ts memang dibuat untuk menjaga hal ini, tapi
   * tidak pernah dipanggil dari mana pun, jadi tidak ada yang mencegah saldo menembus nol.
   *
   * Dicek di sini, pada tampilan Neraca Saldo, dan bukan hanya untuk PPOB: pemeriksaan ini berlaku
   * untuk SETIAP akun, sehingga kelas kesalahan yang sama akan ketahuan di mana pun ia muncul lain
   * kali — bukan hanya di satu modul yang kebetulan sedang diperiksa.
   *
   * Akun kontra-pendapatan (49xx, mis. Diskon Penjualan) memang bersaldo berlawanan secara
   * rancangan dan sengaja dikecualikan.
   */
  const isContraAccount = (code: string) => code.startsWith("49");
  const abnormalRows: { code: string; name: string; balance: number }[] = [];
  for (const r of rows) {
    if (!r.isPostingAllowed || isContraAccount(r.code)) continue;
    if (r.balance < -0.5) abnormalRows.push({ code: r.code, name: coaAccountName(t, r), balance: r.balance });
  }
  abnormalRows.sort((a, b) => a.balance - b.balance);

  const renderNode = (r: any, depth: number): any => {
    const amounts = computeAmounts(r.accountId);
    const isZero = amounts.debit === 0 && amounts.credit === 0;
    if (isZero && !showZero) return null;
    const kids = childrenOf.get(r.accountId) ?? [];
    const isAbnormal = r.isPostingAllowed && !isContraAccount(r.code) && amounts.balance < -0.5;
    /*
     * Hanya akun yang boleh diposting yang bisa diklik. Akun induk (ASET LANCAR, LIABILITAS, dst.)
     * tidak pernah punya baris jurnal sendiri — angkanya murni penjumlahan anak-anaknya — jadi
     * membuka drill-down di sana hanya akan menampilkan daftar kosong dan terasa seperti rusak.
     */
    const canDrill = r.isPostingAllowed && !isZero;
    return (
      <Fragment key={r.accountId}>
        <tr
          className={`border-b border-neutral-900 ${!r.isPostingAllowed ? "font-semibold text-neutral-300" : ""} ${canDrill ? "cursor-pointer hover:bg-neutral-800/60 transition-colors" : ""}`}
          onClick={canDrill ? () => setDrillDown({ accountId: r.accountId, code: r.code, name: coaAccountName(t, r), balance: amounts.balance }) : undefined}
          title={canDrill ? t("accounting.trialBalance.drillDownRowTitle", "Klik untuk melihat isinya") : undefined}
        >
          <td className="py-1.5 font-mono text-xs" style={{ paddingLeft: depth * 16 }}>{r.code}</td>
          <td className="text-sm">{coaAccountName(t, r)}</td>
          <td className="text-right text-sm">{amounts.debit ? rupiah(amounts.debit) : ""}</td>
          <td className="text-right text-sm">{amounts.credit ? rupiah(amounts.credit) : ""}</td>
          <td className={`text-right text-sm font-medium ${isAbnormal ? "text-amber-400" : ""}`}>
            {amounts.balance ? rupiah(amounts.balance) : ""}
            {isAbnormal && <span className="ml-1" title={t("accounting.trialBalance.abnormalTooltip", "Saldo berlawanan arah — lihat peringatan di atas tabel.")}>⚠</span>}
          </td>
        </tr>
        {kids.map((k) => renderNode(k, depth + 1))}
      </Fragment>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodBar preset={period.preset} setPreset={period.setPreset} customFrom={period.customFrom} setCustomFrom={period.setCustomFrom} customTo={period.customTo} setCustomTo={period.setCustomTo} />
        <DownloadButtons outletId={outletId} reportType="trial-balance" from={period.from} to={period.to} showZero={showZero} />
      </div>
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1 text-xs text-neutral-400"><input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} /> {t("accounting.trialBalance.showZeroLabel", "Tampilkan akun bersaldo nol (terinci lengkap)")}</label>
        <span className="text-xs text-neutral-500">{t("accounting.common.periodPrefix", "Periode:")} {describePeriod(period.preset, period.from, period.to, lang)}</span>
      </div>
      <p className="text-[11px] text-neutral-600">{t("accounting.trialBalance.drillDownHint", "Klik baris akun mana pun untuk melihat jurnal yang menyusun angkanya pada periode ini (audit trail). Akun induk yang dicetak tebal hanya menjumlahkan turunannya, jadi tidak bisa diklik.")}</p>

      {/* "Balance ✓" di kaki tabel hanya menjamin total debit = total kredit. Itu jaminan yang
          jauh lebih lemah daripada kelihatannya: pembukuan bisa seimbang sempurna sambil
          menyatakan saldo kas atau deposit bernilai negatif. Peringatan ini menutup celah itu. */}
      {abnormalRows.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <div className="text-sm font-semibold text-amber-300">
            {t("accounting.trialBalance.abnormalTitle", "{n} akun bersaldo berlawanan arah").replace("{n}", String(abnormalRows.length))}
          </div>
          <p className="text-xs text-neutral-300 mt-1">
            {t("accounting.trialBalance.abnormalBody", "Aset tidak bisa bernilai kurang dari nol, dan liabilitas tidak bisa menjadi piutang. Saldo seperti ini berarti ada transaksi yang belum tercatat — paling sering: setoran/top-up yang sudah dilakukan di dunia nyata tapi belum dimasukkan ke sistem. Pembukuan tetap seimbang, jadi \"Balance ✓\" di bawah tidak akan menangkapnya.")}
          </p>
          <ul className="mt-2 space-y-1">
            {abnormalRows.map((r) => (
              <li key={r.code} className="text-xs flex justify-between gap-4">
                <span className="text-neutral-300"><span className="font-mono text-neutral-500">{r.code}</span> {r.name}</span>
                <span className="text-amber-400 font-medium">{rupiah(r.balance)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

    <Card>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-neutral-500 border-b border-neutral-800">
            {/* Judul kolom diberi keterangan kecil. Tiga kali dalam satu hari pemilik outlet
                menyimpulkan ada hutang/aset besar dari kolom Debit dan Kredit, padahal keduanya
                perputaran dan yang menjawab "berapa sisanya" adalah kolom Saldo. Menjelaskannya
                berulang kali lewat percakapan bukan solusi; menuliskannya di judul kolom adalah. */}
            <th className="py-2">{t("accounting.trialBalance.table.code", "Kode")}</th>
            <th>{t("accounting.trialBalance.table.account", "Akun")}</th>
            <th className="text-right">
              {t("accounting.common.debit", "Debit")}
              <div className="text-[10px] font-normal text-neutral-600">{t("accounting.trialBalance.table.turnoverNote", "perputaran")}</div>
            </th>
            <th className="text-right">
              {t("accounting.common.credit", "Kredit")}
              <div className="text-[10px] font-normal text-neutral-600">{t("accounting.trialBalance.table.turnoverNote", "perputaran")}</div>
            </th>
            <th className="text-right">
              {t("accounting.trialBalance.table.balance", "Saldo")}
              <div className="text-[10px] font-normal text-neutral-600">{t("accounting.trialBalance.table.balanceNote", "sisa sebenarnya")}</div>
            </th>
          </tr>
        </thead>
        <tbody>
          {(childrenOf.get("__root__") ?? []).map((r) => renderNode(r, 0))}
        </tbody>
        <tfoot>
          <tr className="border-t border-neutral-800 font-semibold">
            <td colSpan={2} className="py-2">{t("accounting.trialBalance.table.total", "Total")}</td>
            <td className="text-right">{rupiah(totalDebit)}</td>
            <td className="text-right">{rupiah(totalCredit)}</td>
            <td className={`text-right ${Math.abs(totalDebit - totalCredit) < 1 ? "text-emerald-400" : "text-red-400"}`}>
              {Math.abs(totalDebit - totalCredit) < 1 ? t("accounting.common.balanceOk", "Balance ✓") : t("accounting.trialBalance.notBalanced", "TIDAK BALANCE")}
            </td>
          </tr>
        </tfoot>
      </table>
    </Card>

    {drillDown && (
      <AccountLedgerModal
        outletId={outletId}
        accountId={drillDown.accountId}
        code={drillDown.code}
        name={drillDown.name}
        balance={drillDown.balance}
        from={period.from}
        to={period.to}
        periodLabel={describePeriod(period.preset, period.from, period.to, lang)}
        totalLabel={t("accounting.trialBalance.drillDownTotal", "Saldo (sesuai Neraca Saldo)")}
        onClose={() => setDrillDown(null)}
      />
    )}
    </div>
  );
}

const AGING_LABEL_KEYS: Record<string, { key: string; fallback: string }> = {
  current: { key: "accounting.aging.current", fallback: "Belum Jatuh Tempo" },
  d1_30: { key: "accounting.aging.d1_30", fallback: "1-30 Hari" },
  d31_60: { key: "accounting.aging.d31_60", fallback: "31-60 Hari" },
  d60plus: { key: "accounting.aging.d60plus", fallback: ">60 Hari" },
};

function AgingCards({ buckets }: { buckets: Record<string, number> }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {Object.entries(AGING_LABEL_KEYS).map(([key, meta]) => (
        <Card key={key} className="text-center py-3">
          <div className={`text-lg font-semibold ${key === "d60plus" ? "text-red-400" : key === "d31_60" ? "text-amber-400" : ""}`}>{rupiah(buckets[key] ?? 0)}</div>
          <div className="text-xs text-neutral-500">{t(meta.key, meta.fallback)}</div>
        </Card>
      ))}
    </div>
  );
}

function ReceivablesTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const [collectFor, setCollectFor] = useState<{ id: string; orderId: string | null; outstanding: number; method: string; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const collectFormRef = useRef<HTMLDivElement | null>(null);

  const load = () => {
    fetchJsonObject(`/api/accounting/receivables?outletId=${outletId}`).then(setData);
  };
  useEffect(load, [outletId]);

  // Form pelunasan dirender di ATAS tabel, jadi pada daftar piutang yang panjang ia bisa terbuka di
  // luar layar dan menekan "Terima Bayar" terasa seperti tidak terjadi apa-apa. Digulirkan ke
  // pandangan setiap kali dibuka.
  useEffect(() => {
    if (collectFor) collectFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [collectFor?.id]);

  /*
   * Pelunasan piutang berjalan dalam DUA panggilan: membuat pembayaran, lalu mengonfirmasinya.
   *
   * BUG YANG DIPERBAIKI DI SINI (2026-09-22). Versi sebelumnya memeriksa hasil panggilan pertama,
   * tapi panggilan kedua ditulis begitu saja:
   *
   *     await fetch(`/api/payments/${payment.id}/confirm-cash`, { method: "POST" });
   *     setCollectFor(null);
   *     load();
   *
   * Hasilnya tidak pernah dilihat. Kalau konfirmasi gagal — apa pun sebabnya — form tetap ditutup
   * dan daftar tetap dimuat ulang, sehingga dari sisi pemakai: klik, form hilang, piutangnya masih
   * di situ, tanpa satu pun pesan. Persis keluhan "tidak bisa klik, tidak sukses".
   *
   * Yang lebih merusak: pembayaran dari panggilan PERTAMA sudah terlanjur dibuat dan tertinggal
   * berstatus pending. Setiap klik berikutnya menambah satu lagi. Diam-diam menumpuk pembayaran
   * menggantung adalah kegagalan yang jauh lebih mahal daripada sekadar tombol yang tidak jalan.
   *
   * Sekarang kedua panggilan diperiksa, pesan galat aslinya ditampilkan apa adanya, dan form hanya
   * ditutup kalau benar-benar berhasil — supaya "tidak terjadi apa-apa" tidak pernah lagi bisa
   * disalahartikan sebagai berhasil.
   */
  const collect = async () => {
    if (!collectFor?.orderId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${collectFor.orderId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: collectFor.method, amount: collectFor.amount }),
      });
      const payment = await res.json();
      if (!res.ok) {
        return showAlert(
          t("accounting.receivables.collectFailedCreate", "Gagal mencatat pembayaran: {pesan}").replace("{pesan}", payment?.error ?? t("accounting.common.unknownCause", "penyebab tidak diketahui"))
        );
      }

      if (collectFor.method !== "cash") {
        // Non-cash: confirm with the QRIS/transfer reference (required server-side). Previously a
        // non-cash collection was created and then never confirmed — the receivable stayed open.
        const ok = await confirmPaymentReceived(payment.id, collectFor.method, { amountLabel: rupiah(collectFor.amount) });
        if (!ok) return;
      } else {
        const confirmRes = await fetch(`/api/payments/${payment.id}/confirm-cash`, { method: "POST" });
        if (!confirmRes.ok) {
          const confirmErr = await confirmRes.json().catch(() => ({}));
          return showAlert(
            t(
              "accounting.receivables.collectFailedConfirm",
              "Pembayaran sudah dibuat tapi GAGAL dikonfirmasi: {pesan}. Pembayaran itu kini berstatus menunggu — jangan tekan tombol ini berulang kali, karena tiap klik menambah satu pembayaran menggantung. Cek halaman Pembayaran untuk menyelesaikannya."
            ).replace("{pesan}", confirmErr?.error ?? `HTTP ${confirmRes.status}`)
          );
        }
      }

      setCollectFor(null);
      load();
    } catch (err: unknown) {
      // Gangguan jaringan pun harus terlihat — tanpa ini, koneksi putus juga tampak seperti
      // tombol yang tidak berfungsi.
      showAlert(t("accounting.receivables.collectFailedNetwork", "Gagal menghubungi server: {pesan}").replace("{pesan}", err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="text-sm text-neutral-500">{t("accounting.common.loading", "Memuat...")}</div>;

  return (
    <div className="space-y-4">
      <p className="text-xs text-neutral-500">{t("accounting.receivables.explainer", "Piutang tercipta otomatis saat order/rental dibayar sebagian — sisa tagihan dibukukan ke akun 1141 Piutang Pelanggan. Terima pelunasan langsung dari sini lewat mekanisme pembayaran yang sama, tidak perlu input ulang.")}</p>
      <Card className="text-center py-4">
        <div className="text-2xl font-bold text-amber-400">{rupiah(data.totalOutstanding)}</div>
        <div className="text-xs text-neutral-500">{t("accounting.receivables.totalOutstanding", "Total Piutang Outstanding ({count} tagihan)").replace("{count}", String(data.count))}</div>
      </Card>
      <AgingCards buckets={data.agingBuckets} />

      {/* Form muncul DI ATAS tabel. Kalau pemakai sedang menggulir di daftar piutang yang panjang,
          menekan "Terima Bayar" terasa seperti tidak terjadi apa-apa — formnya terbuka di luar
          layar. Karena itu setiap kali form dibuka, ia digulirkan ke pandangan. */}
      {busy && (
        <ProcessingOverlay
          message={t("accounting.receivables.processing", "Memproses pembayaran piutang...")}
          hint={t("accounting.receivables.processingHint", "Mencatat pembayaran dan jurnalnya. Jangan tutup atau muat ulang halaman ini.")}
        />
      )}
      {collectFor && (
        <div ref={collectFormRef}>
        <Card className="space-y-3 border-emerald-500/40">
          <h2 className="font-medium">{t("accounting.receivables.collectFormHeading", "Terima Pembayaran Piutang")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <div className="text-xs font-medium text-neutral-300">{t("accounting.receivables.fieldAmount", "Jumlah diterima (Rp)")}</div>
              <input
                type="number"
                className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm"
                value={collectFor.amount}
                max={collectFor.outstanding}
                onChange={(e) => setCollectFor({ ...collectFor, amount: Number(e.target.value) })}
              />
              <div className="text-[11px] text-neutral-500">
                {t("accounting.receivables.fieldAmountHint", "Sisa tagihan {sisa}. Boleh diisi lebih kecil kalau pelanggan bayar sebagian.").replace("{sisa}", rupiah(collectFor.outstanding))}
              </div>
            </label>
            <label className="space-y-1 block">
              <div className="text-xs font-medium text-neutral-300">{t("accounting.receivables.fieldMethod", "Dibayar dengan apa?")}</div>
              <select className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={collectFor.method} onChange={(e) => setCollectFor({ ...collectFor, method: e.target.value })}>
                <option value="cash">{t("accounting.common.methodCash", "Cash")}</option>
                <option value="transfer">{t("accounting.common.methodTransfer", "Transfer")}</option>
                <option value="qris">{t("accounting.common.methodQris", "QRIS")}</option>
                <option value="card">{t("accounting.common.methodCard", "Kartu")}</option>
              </select>
              {/* Jawaban atas pertanyaan yang sebelumnya tidak dijawab di mana pun pada layar ini:
                  uangnya masuk ke kas yang mana. Ditentukan oleh Account Mapping, bukan dipilih di
                  sini — jadi yang bisa dan harus dilakukan layar ini adalah menyebutkannya. */}
              <div className="text-[11px] text-neutral-500">
                {data.paymentDestinations?.[collectFor.method]
                  ? t("accounting.receivables.destinationHint", "Uang masuk ke: {akun}. Diatur di tab Account Mapping (modul \"payment\").")
                      .replace("{akun}", `${data.paymentDestinations[collectFor.method].name} (${data.paymentDestinations[collectFor.method].code})`)
                  : t("accounting.receivables.destinationUnknown", "Tujuan kas untuk metode ini belum diatur — cek tab Account Mapping.")}
              </div>
            </label>
          </div>
          <div className="flex gap-2">
            <Button onClick={collect} disabled={busy}>{busy ? t("accounting.common.processing", "Memproses...") : t("accounting.receivables.collectButton", "Terima Pembayaran")}</Button>
            <Button variant="ghost" onClick={() => setCollectFor(null)}>{t("accounting.common.cancel", "Batal")}</Button>
          </div>
        </Card>
        </div>
      )}

      {/* Piutang yatim: transaksinya sudah dihapus permanen, jadi tidak ada order untuk dibayar.
          Ditampilkan terang-terangan di atas tabel supaya angkanya tidak diam-diam menggelembungkan
          Total Piutang Outstanding tanpa penjelasan. */}
      {data.orphanCount > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <div className="text-sm font-semibold text-amber-300">
            {t("accounting.receivables.orphanTitle", "{n} piutang tidak bisa ditagih lewat tombol").replace("{n}", String(data.orphanCount))}
          </div>
          <p className="text-xs text-neutral-300 mt-1">
            {t("accounting.receivables.orphanBody", "Transaksi asalnya sudah dihapus permanen, jadi tidak ada order yang bisa dibayar. Nilainya masih terhitung di Total Piutang Outstanding di atas. Kalau pelanggan memang sudah tidak berhutang, catat penghapusannya lewat jurnal manual; kalau masih berhutang, buat ulang transaksinya di Kasir.")}
          </p>
        </Card>
      )}

      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-neutral-500 border-b border-neutral-800">
              <th className="py-2">{t("accounting.receivables.table.customer", "Customer")}</th><th>{t("accounting.receivables.table.outstanding", "Outstanding")}</th><th>{t("accounting.receivables.table.dueDate", "Jatuh Tempo")}</th><th>{t("accounting.receivables.table.age", "Umur")}</th><th></th>
            </tr>
          </thead>
          <tbody>
            {data.detail.map((r: any) => (
              <tr key={r.id} className="border-b border-neutral-900">
                <td className="py-2 text-xs">{r.customerName}</td>
                <td className="text-xs">{rupiah(r.outstanding)}</td>
                <td className="text-xs">{r.dueDate ? new Date(r.dueDate).toLocaleDateString(DATE_LOCALE[lang]) : "-"}</td>
                <td className={`text-xs ${r.agingBucket === "d60plus" ? "text-red-400" : r.agingBucket === "d31_60" ? "text-amber-400" : ""}`}>
                  {r.daysOverdue > 0 ? t("accounting.receivables.daysOverdue", "{n} hari").replace("{n}", String(r.daysOverdue)) : t("accounting.receivables.notYetDue", "Belum jatuh tempo")}
                </td>
                <td className="text-right">
                  {/* Versi lama: `{r.orderId && <Button/>}` — baris tanpa orderId, atau yang
                      ordernya sudah dihapus, tampil sebagai sel KOSONG tanpa keterangan apa pun.
                      Dari sisi pemakai itu tidak bisa dibedakan dari tombol yang rusak, dan itulah
                      yang dilaporkan. Sekarang alasannya selalu tertulis. */}
                  {r.orderExists ? (
                    <Button
                      variant="secondary"
                      className="text-xs px-2 py-1"
                      onClick={() => setCollectFor({ id: r.id, orderId: r.orderId, outstanding: r.outstanding, method: "cash", amount: r.outstanding })}
                    >
                      {t("accounting.receivables.collectRowButton", "Terima Bayar")}
                    </Button>
                  ) : (
                    <span className="text-[11px] text-amber-400/80">
                      {t("accounting.receivables.orderMissing", "Transaksi sudah dihapus")}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {data.detail.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-neutral-500">{t("accounting.receivables.emptyState", "Tidak ada piutang outstanding.")}</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function PayablesTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const [cashBankAccounts, setCashBankAccounts] = useState<any[]>([]);
  const [payFor, setPayFor] = useState<{ type: string; id: string; outstanding: number; method: string; amount: number; cashBankAccountId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();

  const load = () => {
    fetchJsonObject(`/api/accounting/payables?outletId=${outletId}`).then(setData);
    fetchJsonArray(`/api/cash-bank-accounts?outletId=${outletId}`).then(setCashBankAccounts);
  };
  useEffect(load, [outletId]);

  const pay = async () => {
    if (!payFor) return;
    if (!payFor.cashBankAccountId) return showAlert(t("accounting.payables.alertChooseCashBank", "Pilih akun kas/bank."));
    setBusy(true);
    try {
      const url =
        payFor.type === "purchase_invoice"
          ? `/api/purchase-invoices/${payFor.id}/pay`
          : payFor.type === "asset_purchase"
            ? `/api/asset-purchases/${payFor.id}/pay`
            : `/api/expenses/${payFor.id}/pay`;
      const body =
        payFor.type === "purchase_invoice" || payFor.type === "asset_purchase"
          ? { amount: payFor.amount, method: payFor.method, cashBankAccountId: payFor.cashBankAccountId, staffUserId: user?.id }
          : { method: payFor.method, cashBankAccountId: payFor.cashBankAccountId };
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await res.json();
      if (!res.ok) return showAlert(result.error);
      setPayFor(null);
      load();
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="text-sm text-neutral-500">{t("accounting.common.loading", "Memuat...")}</div>;
  const typeLabelKeys: Record<string, { key: string; fallback: string }> = {
    purchase_invoice: { key: "accounting.payables.typeSupplierDebt", fallback: "Hutang Supplier" },
    expense: { key: "accounting.payables.typeExpenseDebt", fallback: "Expense (Hutang Lain-lain)" },
    asset_purchase: { key: "accounting.payables.typeAssetPurchaseDebt", fallback: "Hutang Pembelian Aset" },
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-neutral-500">{t("accounting.payables.explainer", "Gabungan hutang supplier (purchase invoice), hutang pembelian aset, dan expense yang dicatat sebagai hutang — pembayaran tetap lewat mekanisme masing-masing yang sudah ada, tampilan ini hanya konsolidasi + aging supaya tidak perlu buka dua tempat terpisah.")}</p>
      <Card className="text-center py-4">
        <div className="text-2xl font-bold text-amber-400">{rupiah(data.totalOutstanding)}</div>
        <div className="text-xs text-neutral-500">{t("accounting.payables.totalOutstanding", "Total Hutang Outstanding ({count} tagihan)").replace("{count}", String(data.count))}</div>
      </Card>
      <AgingCards buckets={data.agingBuckets} />

      {payFor && (
        <Card className="space-y-2 border-emerald-500/40">
          <h2 className="font-medium">{t("accounting.payables.payFormHeading", "Bayar Hutang")}</h2>
          <div className="grid grid-cols-3 gap-2">
            {(payFor.type === "purchase_invoice" || payFor.type === "asset_purchase") && (
              <input type="number" className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={payFor.amount} onChange={(e) => setPayFor({ ...payFor, amount: Number(e.target.value) })} />
            )}
            <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm" value={payFor.method} onChange={(e) => setPayFor({ ...payFor, method: e.target.value })}>
              <option value="cash">{t("accounting.common.methodCash", "Cash")}</option>
              <option value="bank">{t("accounting.common.methodBank", "Bank")}</option>
              <option value="transfer">{t("accounting.common.methodTransfer", "Transfer")}</option>
            </select>
            <SearchableSelect
              value={payFor.cashBankAccountId}
              onChange={(v) => setPayFor({ ...payFor, cashBankAccountId: v })}
              placeholder={t("accounting.payables.cashBankAccountOption", "Akun Kas/Bank")}
              options={cashBankAccounts.map((c: any) => ({ value: c.id, label: cashBankOptionLabel(t, c) }))}
            />
          </div>
          <div className="flex gap-2">
            <Button onClick={pay} disabled={busy}>{busy ? t("accounting.common.processing", "Memproses...") : t("accounting.payables.payButton", "Bayar")}</Button>
            <Button variant="ghost" onClick={() => setPayFor(null)}>{t("accounting.common.cancel", "Batal")}</Button>
          </div>
        </Card>
      )}

      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-neutral-500 border-b border-neutral-800">
              <th className="py-2">{t("accounting.payables.table.type", "Tipe")}</th><th>{t("accounting.payables.table.payee", "Payee")}</th><th>{t("accounting.payables.table.reference", "Referensi")}</th><th>{t("accounting.payables.table.outstanding", "Outstanding")}</th><th>{t("accounting.payables.table.age", "Umur")}</th><th></th>
            </tr>
          </thead>
          <tbody>
            {data.detail.map((r: any) => (
              <tr key={`${r.type}-${r.id}`} className="border-b border-neutral-900">
                <td className="py-2 text-xs">{typeLabelKeys[r.type] ? t(typeLabelKeys[r.type].key, typeLabelKeys[r.type].fallback) : r.type}</td>
                <td className="text-xs">{r.payee}</td>
                <td className="text-xs font-mono">{r.reference}</td>
                <td className="text-xs">{rupiah(r.amount)}</td>
                <td className={`text-xs ${r.agingBucket === "d60plus" ? "text-red-400" : r.agingBucket === "d31_60" ? "text-amber-400" : ""}`}>
                  {r.daysOverdue > 0 ? t("accounting.receivables.daysOverdue", "{n} hari").replace("{n}", String(r.daysOverdue)) : t("accounting.receivables.notYetDue", "Belum jatuh tempo")}
                </td>
                <td className="text-right">
                  <Button
                    variant="secondary"
                    className="text-xs px-2 py-1"
                    onClick={() => setPayFor({ type: r.type, id: r.id, outstanding: r.amount, method: "cash", amount: r.amount, cashBankAccountId: "" })}
                  >
                    {t("accounting.payables.payButton", "Bayar")}
                  </Button>
                </td>
              </tr>
            ))}
            {data.detail.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-neutral-500">{t("accounting.payables.emptyState", "Tidak ada hutang outstanding.")}</td></tr>}
          </tbody>
        </table>
      </Card>

      {data.awaitingApproval?.length > 0 && (
        <Card className="border-amber-500/30">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
            <h2 className="font-medium text-amber-300">
              {t("accounting.payables.awaitingHeading", "Menunggu Approval — belum menjadi hutang ({count} · {amount})").replace("{count}", String(data.awaitingApproval.length)).replace("{amount}", rupiah(data.awaitingApprovalTotal))}
            </h2>
            <a href="/dashboard/expenses" className="text-xs text-cyan-400 hover:underline">{t("accounting.payables.awaitingOpenExpenses", "Buka Expense Management →")}</a>
          </div>
          <p className="text-[11px] text-neutral-500 mb-2">{t("accounting.payables.awaitingExplainer", "Expense \"Belum dibayar (hutang)\" ini belum di-approve, jadi belum dijurnal dan belum dihitung di total hutang maupun Neraca. Setelah di-approve, otomatis pindah ke daftar hutang di atas dan bisa dibayar dari sini.")}</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500 border-b border-neutral-800">
                <th className="py-2">{t("accounting.payables.table.reference", "Referensi")}</th><th>{t("accounting.payables.table.payee", "Payee")}</th><th>{t("accounting.payables.awaitingDate", "Tanggal")}</th><th>{t("accounting.payables.awaitingAmount", "Nominal")}</th><th>{t("accounting.payables.awaitingStatus", "Status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.awaitingApproval.map((r: any) => (
                <tr key={r.id} className="border-b border-neutral-900">
                  <td className="py-2 text-xs font-mono">{r.reference}</td>
                  <td className="text-xs">{r.payee}{r.description ? <span className="text-neutral-500"> — {r.description}</span> : null}</td>
                  <td className="text-xs">{new Date(r.expenseDate).toLocaleDateString(DATE_LOCALE[lang])}</td>
                  <td className="text-xs">{rupiah(r.amount)}</td>
                  <td className="text-xs text-amber-300">{r.status === "draft" ? t("accounting.payables.awaitingDraft", "Draft") : t("accounting.payables.awaitingPending", "Menunggu approval")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}


function ProfitLossTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [pl, setPl] = useState<any>(null);
  const period = usePeriodState("this_month");
  const [compareMode, setCompareMode] = useState(false);
  // Drill-down target for the audit-trail modal below — only meaningful in single-period mode
  // (compareMode shows several periods side by side, so "which period's transactions" would be
  // ambiguous for a click).
  // from/to/periodLabel diisi oleh tabel multi-periode (kolom yang diklik); kosong = periode tunggal.
  const [drillDown, setDrillDown] = useState<(Omit<DrillTarget, "periodLabel"> & { periodLabel?: string }) | null>(null);

  useEffect(() => {
    if (compareMode) return;
    const qs = new URLSearchParams({ outletId, ...(period.from ? { from: period.from } : {}), ...(period.to ? { to: period.to } : {}) });
    fetchJsonObject(`/api/accounting/profit-loss?${qs}`).then(setPl);
  }, [outletId, period.from, period.to, compareMode]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!compareMode ? (
          <PeriodBar preset={period.preset} setPreset={period.setPreset} customFrom={period.customFrom} setCustomFrom={period.setCustomFrom} customTo={period.customTo} setCustomTo={period.setCustomTo} />
        ) : <span className="text-sm font-medium">{t("accounting.pl.multiPeriodMode", "Mode Multi-Periode")}</span>}
        <div className="flex items-center gap-2">
          {!compareMode && <DownloadButtons outletId={outletId} reportType="profit-loss" from={period.from} to={period.to} />}
          <Button variant="secondary" className="text-xs" onClick={() => setCompareMode((c) => !c)}>
            {compareMode ? t("accounting.pl.compareToggleOff", "Kembali ke Periode Tunggal") : t("accounting.pl.compareToggleOn", "Bandingkan Multi-Periode")}
          </Button>
        </div>
      </div>

      {compareMode && <ProfitLossMultiPeriod outletId={outletId} rupiah={rupiah} onDrill={(d) => setDrillDown(d)} />}

      {!compareMode && pl && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card><div className="text-xs text-neutral-500">{t("accounting.pl.operatingRevenueCard", "Pendapatan Usaha (Net)")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(pl.netRevenue)}</div></Card>
          <Card><div className="text-xs text-neutral-500">{t("accounting.pl.grossProfit", "Laba Kotor")}</div><div className="text-xl font-bold">{rupiah(pl.grossProfit)}</div></Card>
          <Card><div className="text-xs text-neutral-500">{t("accounting.pl.operatingProfit", "Laba Usaha")}</div><div className="text-xl font-bold">{rupiah(pl.operatingProfit ?? 0)}</div></Card>
          <Card><div className="text-xs text-neutral-500">{t("accounting.pl.netProfit", "Laba Bersih")}</div><div className={`text-xl font-bold ${pl.netProfit >= 0 ? "text-emerald-400" : "text-red-400"}`}>{rupiah(pl.netProfit)}</div></Card>

          {/* Ada penjualan barang tapi nol HPP — Laba Kotor di kartu atas karenanya sama persis
              dengan Total Pendapatan, seolah marginnya 100%. Diberi tahu terang-terangan, karena
              angka yang salah tapi terlihat normal jauh lebih berbahaya daripada angka kosong. */}
          {pl.cogsWarning && (
            <Card className="col-span-2 lg:col-span-4 border-amber-500/40 bg-amber-500/5">
              <div className="text-sm font-semibold text-amber-300">
                {t("accounting.pl.cogsMissingTitle", "HPP belum terhitung — Laba Kotor di atas belum mencerminkan modal barang")}
              </div>
              <p className="text-sm text-neutral-300 mt-1">
                {t("accounting.pl.cogsMissingBody", "Ada penjualan barang senilai {revenue} pada periode ini, tapi HPP-nya nol karena {n} produk aktif masih kosong Harga Modal-nya. Selama itu kosong, setiap penjualannya dihitung untung penuh.")
                  .replace("{revenue}", rupiah(pl.cogsWarning.goodsRevenue))
                  .replace("{n}", String(pl.cogsWarning.productsWithoutCostPrice))}
              </p>
              <p className="text-xs text-neutral-500 mt-2">
                {t("accounting.pl.cogsMissingFix", "Isi Harga Modal di Inventory Control → Produk, atau catat pembelian lewat Belanja Supplier supaya terisi otomatis. HPP hanya terhitung untuk penjualan SETELAH Harga Modal terisi — transaksi lama tidak berubah sendiri.")}
              </p>
            </Card>
          )}

          <Card className="col-span-2 lg:col-span-4">
            <div className="text-xs text-neutral-500 mb-2">{t("accounting.common.periodPrefix", "Periode:")} {describePeriod(period.preset, period.from, period.to, lang)}</div>

            {pl.totalDiscount > 0 && (
              <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-sm space-y-1">
                <div className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-1">{t("accounting.pl.grossDiscountNetHeading", "Gross → Discount → Net")}</div>
                <div className="flex justify-between"><span className="text-neutral-400">{t("accounting.pl.grossSales", "Gross Sales")}</span><span>{rupiah(pl.grossRevenue)}</span></div>
                <div className="flex justify-between text-amber-400"><span>{t("accounting.pl.discount", "Discount")}</span><span>-{rupiah(pl.totalDiscount)}</span></div>
                <div className="flex justify-between font-semibold pt-1 border-t border-amber-500/20"><span>{t("accounting.pl.netSales", "Net Sales")}</span><span className="text-emerald-400">{rupiah(pl.netRevenue)}</span></div>
              </div>
            )}

            <p className="text-[11px] text-neutral-600 mb-2">{t("accounting.pl.drillDownHint", "Klik baris mana pun untuk melihat transaksi/jurnal yang menyusun angka itu (audit trail).")}</p>

            {pl.sections ? (
              <ProfitLossSteps pl={pl} rupiah={rupiah} onRow={(r) => setDrillDown({ accountId: r.accountId, code: r.code, name: coaAccountName(t, r), balance: r.balance })} />
            ) : null}
          </Card>
        </div>
      )}

      {drillDown && (
        <AccountLedgerModal
          outletId={outletId}
          accountId={drillDown.accountId}
          code={drillDown.code}
          name={drillDown.name}
          balance={drillDown.balance}
          from={drillDown.periodLabel ? drillDown.from : period.from}
          to={drillDown.periodLabel ? drillDown.to : period.to}
          periodLabel={drillDown.periodLabel ?? describePeriod(period.preset, period.from, period.to, lang)}
          totalLabel={t("accounting.pl.drillDownTotal", "Total (sesuai Laba Rugi)")}
          onClose={() => setDrillDown(null)}
        />
      )}
    </div>
  );
}

/**
 * Shared drill-down modal for BOTH the Laba Rugi (P&L) and Neraca (Balance Sheet) tabs — shows
 * every journal line behind the clicked account's balance for the given date range (P&L: a
 * from/to period; Neraca: from=undefined/to=asOf, since a balance sheet account balance is
 * cumulative-to-date, not period-scoped) — see getAccountLedgerDetail's doc comment
 * (lib/accounting/reports.ts) for the Header-account recursion and why voided entries are
 * deliberately still included (an owner auditing the books needs to see corrections, not have
 * them silently hidden).
 */
function AccountLedgerModal({
  outletId,
  accountId,
  code,
  name,
  balance,
  from,
  to,
  periodLabel,
  totalLabel,
  onClose,
  onChanged,
  extraAccountIds,
}: {
  outletId: string;
  accountId: string;
  /** Akun lain yang saldonya disajikan di baris ini (Neraca: 3400 minus di Modal Pemilik). */
  extraAccountIds?: string[];
  code: string;
  name: string;
  balance: number;
  from?: string;
  to?: string;
  periodLabel: string;
  totalLabel: string;
  onClose: () => void;
  /** Dipanggil setelah jurnal dihapus dari rincian — induk memuat ulang laporannya (saldo berubah). */
  onChanged?: () => void;
}) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const { user } = useAuth();
  // Hapus (void) jurnal dari rincian: Owner/Superuser saja — dicek ulang di /api/accounting/ledger/void.
  const isOwner = user?.role === "owner" || user?.role === "superuser";
  const [lines, setLines] = useState<AccountLedgerLine[] | null>(null);
  // Default hides cancelled pairs (a voided entry + its reversal) — same rows the Neraca Saldo
  // excludes, so this list adds up to the balance shown. Tick to audit what was cancelled.
  const [showCancelled, setShowCancelled] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  // Filter rincian (di klien, atas baris yang sudah dimuat): periode WIB per tanggal/bulan/tahun,
  // keterangan persis, dan pencarian bebas. Hapus massal hanya untuk baris yang TERLIHAT.
  const today = outletDateYmd(new Date());
  const [periodKind, setPeriodKind] = useState<StockCardPeriodKind>("all");
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const [descFilter, setDescFilter] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    const also = (extraAccountIds ?? []).join(",");
    const qs = new URLSearchParams({ outletId, accountId, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(showCancelled ? { includeCancelled: "1" } : {}), ...(also ? { alsoAccountIds: also } : {}) });
    fetchJsonObject<{ lines: AccountLedgerLine[] }>(`/api/accounting/profit-loss/account-detail?${qs}`).then((r) => setLines(r?.lines ?? []));
  }, [outletId, accountId, from, to, showCancelled, reloadKey, extraAccountIds]);

  const total = lines?.reduce((s, l) => s + l.amount, 0) ?? 0;
  // Jurnal yang kemungkinan tercatat ganda (opname terposting dua kali / penyesuaian terkirim dua kali).
  const duplicates = lines ? likelyDuplicateIds(lines) : new Set<string>();
  const duplicateLines = (lines ?? []).filter((l) => duplicates.has(l.journalEntryId) && ledgerVoidPolicy(l, { isDuplicate: true }) === "journal");
  const duplicateTotal = duplicateLines.reduce((s, l) => s + l.amount, 0);

  const range = stockCardPeriodRange(periodKind, periodKind === "day" ? day : periodKind === "month" ? month : year);
  const filterActive = !!range || !!descFilter || query.trim() !== "";
  const shown = lines ? filterLedgerLines(lines, { range, description: descFilter, query }) : null;
  const shownTotal = shown?.reduce((s, l) => s + l.amount, 0) ?? 0;
  const descOptions = lines ? ledgerDescriptionOptions(lines) : [];
  const yearOptions = [...new Set([today.slice(0, 4), ...(lines ?? []).map((l) => outletDateYmd(new Date(l.entryDate)).slice(0, 4))])].sort().reverse();
  // Kandidat hapus massal = baris terlihat yang boleh dibatalkan dari rincian (satu per jurnal).
  const bulkCandidates = isOwner && shown
    ? [...new Map(shown.filter((l) => ledgerVoidPolicy(l, { isDuplicate: duplicates.has(l.journalEntryId) }) === "journal").map((l) => [l.journalEntryId, l] as const)).values()]
    : [];
  const selectedLines = bulkCandidates.filter((l) => selected.has(l.journalEntryId));
  const selectedTotal = selectedLines.reduce((s, l) => s + l.amount, 0);
  const allSelected = bulkCandidates.length > 0 && selectedLines.length === bulkCandidates.length;
  const toggleOne = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(bulkCandidates.map((l) => l.journalEntryId)));

  const voidEntries = async (entries: AccountLedgerLine[], confirmText: string, defaultReason?: string) => {
    if (entries.length === 0 || voidingId) return;
    if (entries.length > LEDGER_BULK_VOID_MAX) {
      await showAlert(t("accounting.ledger.bulkTooMany", "Maksimal {max} jurnal sekali hapus. Persempit filternya atau kurangi pilihan.").replace("{max}", String(LEDGER_BULK_VOID_MAX)));
      return;
    }
    if (!(await showConfirm(confirmText, { tone: "danger" }))) return;
    const reason = await showPrompt(t("accounting.ledger.voidReasonPrompt", "Alasan (tercatat di jurnal & audit log):"), {
      tone: "danger",
      multiline: true,
      required: true,
      defaultValue: defaultReason ?? (duplicates.has(entries[0].journalEntryId) ? t("accounting.ledger.voidReasonDuplicate", "Jurnal tercatat ganda") : ""),
    });
    if (reason === null) return;
    setVoidingId(entries[0].journalEntryId);
    let done = 0;
    if (entries.length > 1) setProgress({ done, total: entries.length });
    try {
      for (const e of entries) {
        const res = await fetch("/api/accounting/ledger/void", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ journalEntryId: e.journalEntryId, reason }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          await showAlert(
            entries.length > 1
              ? t("accounting.ledger.bulkStopped", "Berhenti di jurnal ke-{n} dari {total}: {error}. Jurnal sebelumnya sudah terhapus.")
                  .replace("{n}", String(done + 1))
                  .replace("{total}", String(entries.length))
                  .replace("{error}", data.error ?? res.statusText)
              : data.error ?? res.statusText
          );
          break;
        }
        done += 1;
        if (entries.length > 1) setProgress({ done, total: entries.length });
      }
    } finally {
      setVoidingId(null);
      setProgress(null);
      setSelected(new Set());
      setLines(null);
      setReloadKey((k) => k + 1);
      onChanged?.();
    }
  };
  const voidOne = (l: AccountLedgerLine) =>
    voidEntries(
      [l],
      t(
        "accounting.ledger.voidConfirm",
        "Hapus jurnal \"{desc}\" ({amount})? Jurnal tidak dihapus permanen: NEXBILL memposting jurnal pembalik bertanggal sama sehingga saldonya kembali seperti sebelum jurnal ini ada, dan jejaknya tetap di tab Jurnal. Stok barang TIDAK berubah — untuk membatalkan stok sekaligus, hapus stock opname-nya dari Riwayat Stock Opname (tombol Buka)."
      )
        .replace("{desc}", l.description)
        .replace("{amount}", rupiah(l.amount))
    );

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-1">
          <div>
            <h2 className="font-medium">
              <span className="font-mono text-xs text-neutral-500 mr-1.5">{code}</span>
              {name}
            </h2>
            <p className="text-xs text-neutral-500">{periodLabel}</p>
          </div>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-200 text-sm">{t("transactions.detail.close", "Tutup")}</button>
        </div>
        <div className="flex justify-between text-sm font-semibold border-b border-neutral-800 pb-2 mb-2">
          <span>{totalLabel}</span>
          <span>{rupiah(balance)}</span>
        </div>
        <label className="flex items-center gap-2 text-xs text-neutral-500 mb-2 cursor-pointer select-none">
          <input type="checkbox" checked={showCancelled} onChange={(e) => { setLines(null); setShowCancelled(e.target.checked); }} />
          {t("accounting.ledger.showCancelled", "Tampilkan transaksi yang dibatalkan beserta jurnal pembaliknya (untuk audit — tidak mengubah saldo)")}
        </label>

        {/*
         * Ringkasan "bertambah / berkurang / sisa" dalam satu baris.
         *
         * Tanpa ini, sebuah akun yang sepanjang bulan bergerak Rp1,3 juta lalu berakhir di nol
         * hanya menampilkan deretan angka besar dengan total Rp0 di bawahnya — dan pembacanya wajar
         * menyimpulkan ada yang tidak beres, karena dua angka itu terlihat saling bertentangan.
         * Padahal keduanya benar dan menjawab pertanyaan yang berbeda: berapa yang sempat bergerak,
         * versus berapa yang tersisa. Dinyatakan terang-terangan supaya tidak perlu disimpulkan
         * sendiri.
         */}
        {lines !== null && lines.length > 0 && !filterActive && (() => {
          const naik = lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0);
          const turun = lines.filter((l) => l.amount < 0).reduce((s, l) => s - l.amount, 0);
          if (naik === 0 || turun === 0) return null;
          return (
            <div className="rounded-lg bg-neutral-800/50 px-3 py-2 mb-3 text-xs text-neutral-300">
              {t("accounting.ledger.turnoverSummary", "Selama periode ini akun bertambah {naik} dan berkurang {turun}, sehingga tersisa {sisa}. Angka besar di kolom Debit/Kredit Neraca Saldo adalah pergerakan itu — bukan sisanya.")
                .replace("{naik}", rupiah(naik))
                .replace("{turun}", rupiah(turun))
                .replace("{sisa}", rupiah(balance))}
            </div>
          );
        })()}

        {duplicateLines.length > 0 && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 mb-3 text-xs text-amber-100 space-y-1.5">
            <div>
              {t("accounting.ledger.duplicateSummary", "{n} jurnal kemungkinan tercatat ganda (total {amount}) — biasanya stock opname yang terposting dua kali atau penyesuaian stok yang terkirim dua kali. Cek dulu lewat tombol Buka.")
                .replace("{n}", String(duplicateLines.length))
                .replace("{amount}", rupiah(duplicateTotal))}
            </div>
            {isOwner && (
              <button
                type="button"
                disabled={!!voidingId}
                onClick={() =>
                  voidEntries(
                    duplicateLines,
                    t("accounting.ledger.voidDuplicatesConfirm", "Hapus {n} jurnal yang ditandai ganda (total {amount})? Jurnal asli (yang tercatat pertama) tetap. Setiap jurnal dibatalkan dengan jurnal pembalik, stok tidak berubah.")
                      .replace("{n}", String(duplicateLines.length))
                      .replace("{amount}", rupiah(duplicateTotal)),
                    t("accounting.ledger.voidReasonDuplicate", "Jurnal tercatat ganda")
                  )
                }
                className="rounded-md border border-amber-400/40 px-2 py-1 font-medium hover:bg-amber-500/20 disabled:opacity-50"
              >
                {voidingId ? t("accounting.ledger.voiding", "Menghapus…") : t("accounting.ledger.voidDuplicates", "Hapus semua yang ditandai ganda")}
              </button>
            )}
          </div>
        )}

        {lines !== null && lines.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
            <select value={periodKind} onChange={(e) => setPeriodKind(e.target.value as StockCardPeriodKind)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1">
              <option value="all">{t("accounting.ledger.filterAllDates", "Semua tanggal")}</option>
              <option value="day">{t("accounting.ledger.filterDay", "Per tanggal")}</option>
              <option value="month">{t("accounting.ledger.filterMonth", "Per bulan")}</option>
              <option value="year">{t("accounting.ledger.filterYear", "Per tahun")}</option>
            </select>
            {periodKind === "day" && <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1" />}
            {periodKind === "month" && <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1" />}
            {periodKind === "year" && (
              <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1">
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            )}
            <select value={descFilter} onChange={(e) => setDescFilter(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 max-w-[14rem]">
              <option value="">{t("accounting.ledger.filterAllDescriptions", "Semua keterangan")}</option>
              {descOptions.map((o) => (
                <option key={o.label} value={o.label}>
                  {o.label} ({o.count})
                </option>
              ))}
            </select>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("accounting.ledger.filterSearch", "Cari keterangan / referensi…")}
              className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 min-w-[10rem] flex-1"
            />
            {filterActive && (
              <button
                type="button"
                onClick={() => {
                  setPeriodKind("all");
                  setDescFilter("");
                  setQuery("");
                }}
                className="text-sky-400 hover:underline"
              >
                {t("accounting.ledger.filterReset", "Reset filter")}
              </button>
            )}
          </div>
        )}

        {bulkCandidates.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-3 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs">
            <label className="flex cursor-pointer select-none items-center gap-2 text-neutral-300">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={!!voidingId} />
              {t("accounting.ledger.bulkSelectAll", "Pilih semua yang bisa dihapus ({n})").replace("{n}", String(bulkCandidates.length))}
            </label>
            <button
              type="button"
              disabled={selectedLines.length === 0 || !!voidingId}
              onClick={() =>
                voidEntries(
                  selectedLines,
                  t("accounting.ledger.bulkConfirm", "Hapus {n} jurnal terpilih (total {amount})? Setiap jurnal dibatalkan dengan jurnal pembalik bertanggal sama sehingga saldonya kembali — jejaknya tetap di tab Jurnal. Stok barang TIDAK berubah.")
                    .replace("{n}", String(selectedLines.length))
                    .replace("{amount}", rupiah(selectedTotal)),
                  ""
                )
              }
              className="rounded-md border border-red-400/40 px-2 py-1 font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-40"
            >
              {progress
                ? t("accounting.ledger.bulkProgress", "Menghapus {done}/{total}…").replace("{done}", String(progress.done)).replace("{total}", String(progress.total))
                : t("accounting.ledger.bulkDelete", "Hapus terpilih ({n} · {amount})").replace("{n}", String(selectedLines.length)).replace("{amount}", rupiah(selectedTotal))}
            </button>
            <span className="text-neutral-500">{t("accounting.ledger.bulkHint2", "Hanya baris yang terlihat sesuai filter: jurnal manual dan jurnal persediaan yang tercatat ganda. Jurnal persediaan lain dibatalkan dari Kartu Stok supaya stok dan Neraca tetap sama.")}</span>
          </div>
        )}

        {lines === null || shown === null ? (
          <p className="text-sm text-neutral-500 py-4 text-center">{t("transactions.loading", "Memuat...")}</p>
        ) : lines.length === 0 ? (
          <p className="text-sm text-neutral-500 py-4 text-center">{t("accounting.pl.drillDownEmpty", "Tidak ada transaksi pada periode ini.")}</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-neutral-500 py-4 text-center">{t("accounting.ledger.filterEmpty", "Tidak ada baris yang cocok dengan filter.")}</p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-neutral-500 border-b border-neutral-800">
                {isOwner && <th className="w-6 py-1.5" />}
                <th className="py-1.5">{t("accounting.pl.drillDown.date", "Tanggal")}</th>
                <th className="py-1.5">{t("accounting.pl.drillDown.description", "Keterangan")}</th>
                <th className="py-1.5">{t("accounting.pl.drillDown.reference", "Referensi")}</th>
                <th className="py-1.5 text-right">{t("accounting.pl.drillDown.amount", "Nominal")}</th>
                <th className="py-1.5 text-right">{t("accounting.ledger.actions", "Aksi")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((l, i) => {
                const link = ledgerSourceLink(l);
                const policy = ledgerVoidPolicy(l, { isDuplicate: duplicates.has(l.journalEntryId) });
                const isDup = duplicates.has(l.journalEntryId);
                return (
                  <tr
                    key={`${l.journalEntryId}-${i}`}
                    className={`border-b border-neutral-900 ${l.status === "void" ? "opacity-40" : ""} ${isDup ? "bg-amber-500/5" : ""}`}
                  >
                    {isOwner && (
                      <td className="py-1.5 pr-1 align-top">
                        {policy === "journal" && (
                          <input
                            type="checkbox"
                            aria-label={t("accounting.ledger.bulkSelectRow", "Pilih baris ini")}
                            checked={selected.has(l.journalEntryId)}
                            onChange={() => toggleOne(l.journalEntryId)}
                            disabled={!!voidingId}
                          />
                        )}
                      </td>
                    )}
                    <td className="py-1.5 whitespace-nowrap align-top">{new Date(l.entryDate).toLocaleString("id-ID")}</td>
                    <td className="py-1.5 align-top">
                      <span className={l.status === "void" ? "line-through" : ""}>{l.lineDescription || l.description}</span>
                      {l.status === "void" && <span className="ml-1.5 text-[10px] text-red-400">{t("accounting.pl.drillDown.void", "(dibatalkan)")}</span>}
                      {isDup && <span className="ml-1.5 rounded bg-amber-500/20 px-1 text-[10px] text-amber-200">{t("accounting.ledger.duplicateBadge", "kemungkinan ganda")}</span>}
                      {pl_accountLedgerSourceLabel(l) && <div className="text-[10px] text-neutral-600">{pl_accountLedgerSourceLabel(l)}</div>}
                    </td>
                    <td className="py-1.5 align-top font-mono text-[10px] text-neutral-500">{l.reference ?? "-"}</td>
                    <td className="py-1.5 text-right align-top">{rupiah(l.amount)}</td>
                    <td className="py-1.5 pl-2 text-right align-top whitespace-nowrap">
                      {link && (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t("accounting.pl.drillDown.openHint", "Buka detail transaksi di tab baru")}
                          className="text-sky-400 hover:underline"
                        >
                          {t("accounting.ledger.open", "Buka")}
                        </a>
                      )}
                      {isOwner && policy === "journal" && (
                        <button
                          type="button"
                          disabled={!!voidingId}
                          onClick={() => voidOne(l)}
                          className="ml-2 text-red-400 hover:underline disabled:opacity-50"
                        >
                          {voidingId === l.journalEntryId ? t("accounting.ledger.voiding", "Menghapus…") : t("accounting.ledger.void", "Hapus")}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold border-t border-neutral-800">
                <td colSpan={isOwner ? 4 : 3} className="py-2">
                  {filterActive
                    ? t("accounting.ledger.filterTotal", "Total {n} baris sesuai filter").replace("{n}", String(shown.length))
                    : t("accounting.pl.drillDown.totalLines", "Total baris di atas")}
                </td>
                <td className="py-2 text-right">{rupiah(filterActive ? shownTotal : total)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </div>
  );
}

interface AccountLedgerLine {
  journalEntryId: string;
  entryDate: string;
  reference: string | null;
  description: string;
  sourceType: string;
  sourceId: string | null;
  status: "posted" | "void";
  voidReason: string | null;
  lineDescription: string | null;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  isReversal?: boolean;
  amount: number;
}

/** Short "Order abc12345 (pos)" style label under a drill-down row, when the entry traces back to a specific order — helps the owner cross-reference into Transaction Center without this modal needing a full link/navigation. */
function pl_accountLedgerSourceLabel(l: AccountLedgerLine): string | null {
  if (!l.sourceId) return null;
  return `${l.sourceType} · ${l.sourceId.slice(0, 8)}`;
}

interface ReconciliationRow {
  orderId: string;
  type: "rental" | "fnb" | "product" | "ppob";
  status: string;
  businessDate: string;
  transactionsTotal: number;
  glEntryDate: string | null;
  glRevenue: number | null;
  reconciliationStatus: "match" | "pending_payment" | "date_mismatch" | "amount_mismatch" | "missing_gl" | "cancelled_with_gl";
}
interface OrphanRow {
  orderId: string;
  glEntryDate: string;
  glRevenue: number;
}
interface ReconciliationData {
  rows: ReconciliationRow[];
  orphans: OrphanRow[];
  summary: {
    totalOrders: number;
    match: number;
    pendingPayment: number;
    dateMismatch: number;
    amountMismatch: number;
    missingGl: number;
    cancelledWithGl: number;
    orphanGl: number;
    netAmountDelta: number;
  };
}

const RECON_BADGE: Record<ReconciliationRow["reconciliationStatus"], { badge: string; key: string; fallback: string }> = {
  match: { badge: "success", key: "accounting.recon.status.match", fallback: "Cocok" },
  pending_payment: { badge: "pending", key: "accounting.recon.status.pendingPayment", fallback: "Menunggu Pembayaran" },
  date_mismatch: { badge: "pending", key: "accounting.recon.status.dateMismatch", fallback: "Beda Tanggal" },
  amount_mismatch: { badge: "failed", key: "accounting.recon.status.amountMismatch", fallback: "Beda Nominal" },
  missing_gl: { badge: "failed", key: "accounting.recon.status.missingGl", fallback: "Belum Terposting" },
  cancelled_with_gl: { badge: "failed", key: "accounting.recon.status.cancelledWithGl", fallback: "Dibatalkan tapi Masih di Jurnal" },
};

/**
 * Answers the recurring "apakah harus dihapus atau di edit?" question directly, per status —
 * every one of these four is resolved the SAME safe way (the "Sinkronkan Ulang Jurnal" button,
 * backed by resyncOrderJournal: void the stale entry, then repost fresh unless the order is
 * cancelled — see that function's own doc comment), never by hand-editing or hand-deleting a
 * posted journal line/entry, which this codebase deliberately never allows anywhere.
 */
const RECON_GUIDANCE: Partial<Record<ReconciliationRow["reconciliationStatus"], { titleKey: string; titleFallback: string; descKey: string; descFallback: string }>> = {
  missing_gl: {
    titleKey: "accounting.recon.guide.missingGl.title",
    titleFallback: "Belum Terposting",
    descKey: "accounting.recon.guide.missingGl.desc",
    descFallback: 'Order ini sudah dibayar (Lunas/Sebagian) tapi belum punya jurnal sama sekali — biasanya karena proses posting otomatis sempat gagal diam-diam. Tidak perlu hapus atau edit apa pun secara manual: klik "Sinkronkan Ulang Jurnal" pada baris order tersebut.',
  },
  amount_mismatch: {
    titleKey: "accounting.recon.guide.amountMismatch.title",
    titleFallback: "Beda Nominal",
    descKey: "accounting.recon.guide.amountMismatch.desc",
    descFallback: 'Nominal di jurnal berbeda dari total transaksi saat ini — biasanya karena order ini pernah dikoreksi (Koreksi Nominal Rental / Koreksi Pembayaran / Hapus Item) setelah jurnal lamanya sudah terlanjur terposting. Tidak perlu hapus/edit jurnal secara manual: klik "Sinkronkan Ulang Jurnal" untuk membatalkan jurnal lama dan memposting ulang sesuai data order yang sekarang.',
  },
  date_mismatch: {
    titleKey: "accounting.recon.guide.dateMismatch.title",
    titleFallback: "Beda Tanggal",
    descKey: "accounting.recon.guide.dateMismatch.desc",
    descFallback: 'Tanggal jurnal berbeda hari dari Business Date order — sering kali WAJAR: pembayaran piutang/tempo yang baru dilunasi belakangan, atau periode akuntansi bulan tersebut sudah ditutup saat jurnal diposting (jurnal otomatis jatuh ke tanggal hari ini). Cek dulu apakah ini memang kasus wajar itu sebelum bertindak. Kalau memang perlu diperbaiki, klik "Sinkronkan Ulang Jurnal" — jurnal akan diposting ulang dengan tanggal Business Date order, selama periode akuntansinya masih terbuka.',
  },
  cancelled_with_gl: {
    titleKey: "accounting.recon.guide.cancelledWithGl.title",
    titleFallback: "Dibatalkan tapi Masih di Jurnal",
    descKey: "accounting.recon.guide.cancelledWithGl.desc",
    descFallback: 'Order ini berstatus Dibatalkan, tapi masih ada revenue tercatat di jurnal — seharusnya jurnalnya ikut dibatalkan otomatis saat order dibatalkan. Tidak perlu hapus manual: klik "Sinkronkan Ulang Jurnal" untuk membatalkan jurnal ini (order yang dibatalkan tidak akan diposting ulang, karena memang seharusnya tidak punya revenue).',
  },
};

/**
 * Order-level reconciliation between this Accounting module (GL, posting/entryDate) and
 * Transaction Center (Business Date) for the same period — see the doc comment atop
 * lib/reports/reconciliation.ts. Built so a summary-card-level gap ("Rental beda Rp44.000") can be
 * traced down to the exact order(s) responsible, and so a genuine bug (missing_gl,
 * cancelled_with_gl) is visually distinct from an expected, by-design difference
 * (pending_payment) instead of both looking like the same kind of "mismatch".
 */
function ReconciliationTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<ReconciliationData | null>(null);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const period = usePeriodState("today");

  const load = () => {
    if (!period.from || !period.to) return;
    setLoading(true);
    const qs = new URLSearchParams({ outletId, from: period.from, to: period.to });
    fetchJsonObject<ReconciliationData>(`/api/accounting/reconciliation?${qs}`)
      .then(setData)
      .finally(() => setLoading(false));
  };

  useEffect(load, [outletId, period.from, period.to]);

  // "Sinkronkan Ulang Jurnal" on any missing_gl/amount_mismatch/date_mismatch/cancelled_with_gl
  // row — calls resyncOrderJournal (void the stale entry if any, then repost fresh unless the
  // order is cancelled) instead of leaving the merchant stuck staring at a gap they have no way to
  // act on beyond hand-editing a journal (never allowed in this codebase — see
  // resyncOrderJournal's own doc comment for why a plain "call postSalesJournal again" wouldn't
  // actually fix anything except missing_gl, due to its idempotency guard). Surfaces whatever the
  // server found — a real thrown error, "nothing to post yet", or success — instead of that reason
  // only ever reaching a server console log.
  const resyncJournal = async (orderId: string) => {
    setRetrying(orderId);
    try {
      const res = await fetch("/api/accounting/reconciliation/retry-posting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const result = await res.json();
      if (!res.ok || result.error) {
        showAlert(result.error || t("accounting.recon.retryFailed", "Gagal menyinkronkan jurnal."));
        return;
      }
      showAlert(result.note || t("accounting.recon.retrySuccess", "Jurnal berhasil disinkronkan ulang."));
      load();
    } finally {
      setRetrying(null);
    }
  };

  const interesting = data?.rows.filter((r) => r.reconciliationStatus !== "match" && r.reconciliationStatus !== "pending_payment") ?? [];
  const pending = data?.rows.filter((r) => r.reconciliationStatus === "pending_payment") ?? [];
  const matched = data?.rows.filter((r) => r.reconciliationStatus === "match") ?? [];
  // Which guidance cards to show — only for statuses actually present in this period's "Perlu
  // Diperiksa" list, so an outlet with a clean amount_mismatch-free history isn't shown irrelevant
  // guidance every time it opens this tab.
  const activeGuidanceStatuses = [...new Set(interesting.map((r) => r.reconciliationStatus))].filter((s): s is keyof typeof RECON_GUIDANCE => s in RECON_GUIDANCE);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodBar preset={period.preset} setPreset={period.setPreset} customFrom={period.customFrom} setCustomFrom={period.setCustomFrom} customTo={period.customTo} setCustomTo={period.setCustomTo} />
      </div>

      <p className="text-xs text-neutral-500">
        {t(
          "accounting.recon.intro",
          "Membandingkan setiap order pada periode ini antara Halaman Transaksi (Business Date) dan Jurnal Accounting (Posting Date). \"Cocok\" dan \"Menunggu Pembayaran\" adalah hal wajar — status lain layak diperiksa."
        )}
      </p>

      {loading ? (
        <div className="text-sm text-neutral-500 py-4 text-center">{t("transactions.loading", "Memuat...")}</div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.stat.total", "Total Order")}</div><div className="text-lg font-bold">{data.summary.totalOrders}</div></Card>
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.status.match", "Cocok")}</div><div className="text-lg font-bold text-emerald-400">{data.summary.match}</div></Card>
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.status.pendingPayment", "Menunggu Pembayaran")}</div><div className="text-lg font-bold text-amber-400">{data.summary.pendingPayment}</div></Card>
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.status.dateMismatch", "Beda Tanggal")}</div><div className="text-lg font-bold text-amber-400">{data.summary.dateMismatch}</div></Card>
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.status.amountMismatch", "Beda Nominal")}</div><div className="text-lg font-bold text-rose-400">{data.summary.amountMismatch}</div></Card>
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.status.missingGl", "Belum Terposting")}</div><div className="text-lg font-bold text-rose-400">{data.summary.missingGl}</div></Card>
            <Card><div className="text-[11px] text-neutral-500">{t("accounting.recon.status.cancelledWithGl", "Batal tapi di Jurnal")}</div><div className="text-lg font-bold text-rose-400">{data.summary.cancelledWithGl + data.summary.orphanGl}</div></Card>
          </div>

          <Card>
            <div className="flex items-center justify-between text-sm">
              <span className="text-neutral-400">{t("accounting.recon.netDelta", "Selisih bersih (Jurnal − Transaksi) untuk periode ini")}</span>
              <span className={`font-bold ${Math.abs(data.summary.netAmountDelta) < 1 ? "text-emerald-400" : "text-rose-400"}`}>{rupiah(data.summary.netAmountDelta)}</span>
            </div>
          </Card>

          {interesting.length === 0 && data.orphans.length === 0 ? (
            <Card className="text-sm text-emerald-400 text-center py-4">{t("accounting.recon.allClear", "Tidak ada order bermasalah pada periode ini — hanya \"Cocok\" dan \"Menunggu Pembayaran\".")}</Card>
          ) : (
            <>
              {(activeGuidanceStatuses.length > 0 || data.orphans.length > 0) && (
                <Card className="space-y-3 border-amber-500/20 bg-amber-500/5">
                  <h2 className="text-sm font-semibold text-amber-300">{t("accounting.recon.guideHeading", "Panduan Penyelesaian — Tidak Perlu Hapus/Edit Manual")}</h2>
                  <p className="text-xs text-neutral-400">
                    {t("accounting.recon.guideIntro", 'Semua status di bawah ini diselesaikan dengan CARA YANG SAMA: klik tombol "Sinkronkan Ulang Jurnal" pada baris order terkait. Jangan pernah menghapus atau mengedit baris jurnal secara manual — sistem ini tidak mendukung itu, dan bisa membuat pembukuan tidak seimbang.')}
                  </p>
                  <div className="space-y-2">
                    {activeGuidanceStatuses.map((status) => {
                      const g = RECON_GUIDANCE[status]!;
                      return (
                        <div key={status} className="text-xs border-l-2 border-amber-500/40 pl-3 py-0.5">
                          <div className="font-semibold text-neutral-200">{t(g.titleKey, g.titleFallback)}</div>
                          <div className="text-neutral-400 mt-0.5">{t(g.descKey, g.descFallback)}</div>
                        </div>
                      );
                    })}
                    {data.orphans.length > 0 && (
                      <div className="text-xs border-l-2 border-amber-500/40 pl-3 py-0.5">
                        <div className="font-semibold text-neutral-200">{t("accounting.recon.status.orphan", "Order Tak Ditemukan")}</div>
                        <div className="text-neutral-400 mt-0.5">
                          {t(
                            "accounting.recon.guide.orphan.desc",
                            "Biasanya BUKAN error: order-nya tetap ada, hanya saja Business Date-nya jatuh di hari lain, jadi tidak muncul bersama jurnalnya pada periode yang sama — cek order tersebut di periode Business Date yang sesuai. Tidak ada tombol otomatis untuk ini karena order-nya sendiri tidak salah. Kalau order-nya memang sudah tidak ada sama sekali (terhapus), hubungi tim teknis untuk membatalkan jurnal yatim ini secara manual."
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              )}
            <Card className="overflow-x-auto">
              <h2 className="text-sm font-semibold mb-2 text-rose-300">{t("accounting.recon.needsReview", "Perlu Diperiksa")}</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-500 border-b border-neutral-800">
                    <th className="py-2">{t("accounting.recon.col.order", "Order")}</th>
                    <th>{t("accounting.recon.col.type", "Jenis")}</th>
                    <th>{t("accounting.recon.col.businessDate", "Business Date")}</th>
                    <th>{t("accounting.recon.col.glDate", "Tgl. Jurnal")}</th>
                    <th className="text-right">{t("accounting.recon.col.txTotal", "Total Transaksi")}</th>
                    <th className="text-right">{t("accounting.recon.col.glRevenue", "Revenue Jurnal")}</th>
                    <th>{t("accounting.recon.col.status", "Status")}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {interesting.map((r) => (
                    <tr key={r.orderId} className="border-b border-neutral-900">
                      <td className="py-2 font-mono text-xs">{r.orderId.slice(0, 8)}</td>
                      <td className="capitalize">{r.type}</td>
                      <td className="whitespace-nowrap">{new Date(r.businessDate).toLocaleString("id-ID")}</td>
                      <td className="whitespace-nowrap">{r.glEntryDate ? new Date(r.glEntryDate).toLocaleString("id-ID") : "-"}</td>
                      <td className="text-right">{rupiah(r.transactionsTotal)}</td>
                      <td className="text-right">{r.glRevenue !== null ? rupiah(r.glRevenue) : "-"}</td>
                      <td><Badge status={RECON_BADGE[r.reconciliationStatus].badge}>{t(RECON_BADGE[r.reconciliationStatus].key, RECON_BADGE[r.reconciliationStatus].fallback)}</Badge></td>
                      <td>
                        {r.reconciliationStatus in RECON_GUIDANCE && (
                          <button
                            className="text-xs px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 whitespace-nowrap"
                            disabled={retrying === r.orderId}
                            onClick={() => resyncJournal(r.orderId)}
                          >
                            {retrying === r.orderId ? t("accounting.recon.retrying", "Menyinkronkan...") : t("accounting.recon.retryButton", "Sinkronkan Ulang Jurnal")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {data.orphans.map((o) => (
                    <tr key={`orphan-${o.orderId}`} className="border-b border-neutral-900">
                      <td className="py-2 font-mono text-xs">{o.orderId.slice(0, 8)}</td>
                      <td colSpan={2} className="text-neutral-500 text-xs">{t("accounting.recon.orphanNote", "Ada revenue di jurnal, tapi order ini tidak muncul di Halaman Transaksi untuk periode yang sama (Business Date-nya beda hari)")}</td>
                      <td className="whitespace-nowrap">{new Date(o.glEntryDate).toLocaleString("id-ID")}</td>
                      <td className="text-right">-</td>
                      <td className="text-right">{rupiah(o.glRevenue)}</td>
                      <td><Badge status="failed">{t("accounting.recon.status.orphan", "Order Tak Ditemukan")}</Badge></td>
                      <td></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            </>
          )}

          <details className="text-xs text-neutral-500">
            <summary className="cursor-pointer select-none">{t("accounting.recon.showMatched", "Tampilkan {n} order yang cocok/menunggu pembayaran").replace("{n}", String(matched.length + pending.length))}</summary>
            <div className="mt-2 space-y-1">
              {[...matched, ...pending].map((r) => (
                <div key={r.orderId} className="flex justify-between border-b border-neutral-900 py-1">
                  <span className="font-mono">{r.orderId.slice(0, 8)}</span>
                  <span>{rupiah(r.transactionsTotal)}</span>
                  <Badge status={RECON_BADGE[r.reconciliationStatus].badge}>{t(RECON_BADGE[r.reconciliationStatus].key, RECON_BADGE[r.reconciliationStatus].fallback)}</Badge>
                </div>
              ))}
            </div>
          </details>
        </>
      ) : null}
    </div>
  );
}

function BalanceSheetTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [bs, setBs] = useState<any>(null);
  // Neraca = posisi kumulatif per tanggal akhir periode terpilih (harian/mingguan/bulanan/custom).
  // Tanggal akhir dipotong ke akhir hari ini (Neraca tidak bisa "per 31 Oktober" saat masih 4 Oktober);
  // awal periode dipakai untuk info "Laba (rugi) periode terpilih".
  const period = usePeriodState("this_month");
  const endOfToday = (() => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.toISOString(); })();
  const asOfIso = period.to ? (period.to < endOfToday ? period.to : endOfToday) : undefined;
  const periodFromIso = period.from || undefined;
  // Drill-down target for the audit-trail modal below (shared with ProfitLossTab's
  // AccountLedgerModal) — a Neraca account's balance is cumulative-to-date (from=undefined,
  // to=asOf), not period-scoped like P&L, since a balance sheet is a snapshot, not a flow.
  const [drillDown, setDrillDown] = useState<{ accountId: string; code: string; name: string; balance: number; extraAccountIds?: string[] } | null>(null);
  // Naik setelah jurnal dihapus dari rincian — Neraca dimuat ulang dan saldo di modal ikut diperbarui.
  const [bsReload, setBsReload] = useState(0);
  useEffect(() => {
    const qs = new URLSearchParams({ outletId, ...(asOfIso ? { asOf: asOfIso } : {}), ...(periodFromIso ? { from: periodFromIso } : {}) });
    type BsRow = { accountId: string; balance: number };
    type BsLists = Partial<Record<"assetsTree" | "assets" | "liabilitiesTree" | "liabilities" | "equityTree" | "equity", BsRow[]>>;
    fetchJsonObject<BsLists>(`/api/accounting/balance-sheet?${qs}`).then((res) => {
      setBs(res);
      if (!res) return;
      const rows: BsRow[] = [res.assetsTree ?? res.assets, res.liabilitiesTree ?? res.liabilities, res.equityTree ?? res.equity].flatMap((x) => (Array.isArray(x) ? x : []));
      setDrillDown((d) => {
        if (!d) return d;
        const row = rows.find((r) => r.accountId === d.accountId);
        return row ? { ...d, balance: row.balance } : d;
      });
    });
  }, [outletId, asOfIso, periodFromIso, bsReload]);
  if (!bs) return null;

  const asOfLabel = new Date(asOfIso ?? Date.now()).toLocaleDateString(lang === "en" ? "en-US" : lang === "ms" ? "ms-MY" : lang === "th" ? "th-TH" : lang === "fil" ? "fil-PH" : lang === "vi" ? "vi-VN" : "id-ID", { day: "numeric", month: "long", year: "numeric" });
  const profitLabels = balanceSheetProfitLabels(bs, lang, t);
  const closedLabel = bs.closedThroughPeriod ? formatPeriodLabel(bs.closedThroughPeriod, lang) : "";

  // mergedAccountIds: saldo 3400 minus yang disajikan di dalam Modal Pemilik (balance-sheet-presentation.ts).
  const openDrillDown = (r: any) => setDrillDown({ accountId: r.accountId, code: r.code, name: coaAccountName(t, r), balance: r.balance, extraAccountIds: r.mergedAccountIds });
  const rowClass = "w-full flex justify-between text-sm py-1 text-left rounded hover:bg-neutral-800/60 transition-colors";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodBar preset={period.preset} setPreset={period.setPreset} customFrom={period.customFrom} setCustomFrom={period.setCustomFrom} customTo={period.customTo} setCustomTo={period.setCustomTo} />
        <DownloadButtons outletId={outletId} reportType="balance-sheet" from={periodFromIso} to={asOfIso} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-neutral-300">{t("accounting.bs.positionAsOf", "Posisi per {date}").replace("{date}", asOfLabel)}</span>
        <span className="text-neutral-500">{t("accounting.common.periodPrefix", "Periode:")} {describePeriod(period.preset, period.from, asOfIso ?? period.to, lang)}</span>
      </div>
      <div className={`rounded-lg border px-3 py-2 text-xs ${bs.asOfPeriodClosed ? "border-emerald-700/60 bg-emerald-500/10 text-emerald-300" : bs.closedThroughPeriod ? "border-sky-700/60 bg-sky-500/10 text-sky-300" : "border-neutral-700 bg-neutral-800/40 text-neutral-400"}`}>
        {bs.asOfPeriodClosed
          ? `🔒 ${t("accounting.bs.statusAsOfClosed", "Periode {period} sudah ditutup — angka Neraca per tanggal ini terkunci.").replace("{period}", closedLabel)}`
          : bs.closedThroughPeriod
            ? t("accounting.bs.statusClosedThrough", "Periode tertutup s/d {period}. Laba sampai bulan itu disajikan sebagai Laba Ditahan; yang belum ditutup hanya laba setelahnya.").replace("{period}", closedLabel)
            : t("accounting.bs.statusNoneClosed", "Belum ada periode yang ditutup — seluruh laba masih tercatat sebagai Laba Periode Berjalan. Tutup bulan yang sudah final di tab Tutup Periode.")}
        {bs.openPeriodGaps?.length > 0 && (
          <div className="mt-1 text-amber-300">⚠ {t("accounting.bs.openGaps", "Bulan sebelumnya masih terbuka: {list}. Labanya sudah ikut di Laba Ditahan, tapi sebaiknya ditutup juga agar angkanya tidak bisa berubah.").replace("{list}", bs.openPeriodGaps.map((g: string) => formatPeriodLabel(g, lang)).join(", "))}</div>
        )}
      </div>
      <p className="text-[11px] text-neutral-600">{t("accounting.bs.drillDownHint", "Klik baris mana pun untuk melihat transaksi/jurnal yang menyusun angka itu (audit trail).")}</p>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card>
        <h2 className="font-medium mb-2">{t("accounting.bs.assetsHeading", "Aset")}</h2>
        {(bs.assetsTree ?? bs.assets.filter((r: any) => r.balance !== 0)).map((r: any) => (
          <button key={r.accountId} type="button" onClick={() => openDrillDown(r)} className={`${rowClass} ${!r.isPostingAllowed ? "font-semibold text-neutral-300" : ""}`} style={{ paddingLeft: (r.depth ?? 0) * 16 }}>
            <span className="flex items-center gap-1.5"><span className="font-mono text-[10px] text-neutral-600">{r.code}</span>{coaAccountName(t, r)}</span>
            <span>{rupiah(r.balance)}</span>
          </button>
        ))}
        <div className="flex justify-between text-sm py-2 border-t border-neutral-800 font-semibold mt-2"><span>{t("accounting.bs.totalAssets", "Total Aset")}</span><span>{rupiah(bs.totalAssets)}</span></div>
      </Card>
      <Card>
        <h2 className="font-medium mb-2">{t("accounting.bs.liabilitiesEquityHeading", "Liabilitas & Ekuitas")}</h2>
        {(bs.liabilitiesTree ?? bs.liabilities.filter((r: any) => r.balance !== 0)).map((r: any) => (
          <button key={r.accountId} type="button" onClick={() => openDrillDown(r)} className={`${rowClass} ${!r.isPostingAllowed ? "font-semibold text-neutral-300" : ""}`} style={{ paddingLeft: (r.depth ?? 0) * 16 }}>
            <span className="flex items-center gap-1.5"><span className="font-mono text-[10px] text-neutral-600">{r.code}</span>{coaAccountName(t, r)}</span>
            <span>{rupiah(r.balance)}</span>
          </button>
        ))}
        {(bs.equityTree ?? bs.equity.filter((r: any) => r.balance !== 0)).map((r: any) => (
          <button key={r.accountId} type="button" onClick={() => openDrillDown(r)} className={`${rowClass} ${!r.isPostingAllowed ? "font-semibold text-neutral-300" : ""}`} style={{ paddingLeft: (r.depth ?? 0) * 16 }}>
            <span className="flex items-center gap-1.5"><span className="font-mono text-[10px] text-neutral-600">{r.code}</span>{coaAccountName(t, r)}</span>
            <span>{rupiah(r.balance)}</span>
          </button>
        ))}
        {profitLabels.retained && (
          <div className="flex justify-between text-sm py-1"><span>🔒 {profitLabels.retained}</span><span>{rupiah(bs.retainedEarningsClosed)}</span></div>
        )}
        <div className="flex justify-between text-sm py-1"><span>{profitLabels.current}</span><span>{rupiah(bs.currentPeriodNetProfit)}</span></div>
        <div className="flex justify-between text-sm py-2 border-t border-neutral-800 font-semibold mt-2">
          <span>{t("accounting.bs.totalLiabilitiesEquity", "Total Liabilitas + Ekuitas")}</span><span>{rupiah(bs.totalLiabilities + bs.totalEquityWithRetainedEarnings)}</span>
        </div>
        <div className={`text-xs mt-1 ${bs.balances ? "text-emerald-400" : "text-red-400"}`}>{bs.balances ? t("accounting.bs.balanced", "Neraca balance ✓") : t("accounting.bs.notBalanced", "TIDAK BALANCE — periksa jurnal")}</div>
      </Card>
    </div>
      {bs.periodNetProfit !== null && bs.periodNetProfit !== undefined && (
        <Card>
          <div className="flex justify-between text-sm"><span>{t("accounting.bs.periodProfit", "Laba (rugi) periode terpilih")} — {describePeriod(period.preset, period.from, asOfIso ?? period.to, lang)}</span><span className={`font-semibold ${bs.periodNetProfit < 0 ? "text-red-400" : "text-emerald-400"}`}>{rupiah(bs.periodNetProfit)}</span></div>
          <p className="text-[11px] text-neutral-600 mt-1">{t("accounting.bs.periodProfitNote", "Informasi saja — sudah termasuk dalam laba di Neraca, tidak dijumlahkan lagi.")}</p>
        </Card>
      )}

      {drillDown && (
        <AccountLedgerModal
          outletId={outletId}
          accountId={drillDown.accountId}
          extraAccountIds={drillDown.extraAccountIds}
          code={drillDown.code}
          name={drillDown.name}
          balance={drillDown.balance}
          from={undefined}
          to={asOfIso}
          periodLabel={`${t("accounting.bs.asOfPrefix", "Per Tanggal:")} ${asOfLabel}`}
          totalLabel={t("accounting.bs.drillDownTotal", "Total (sesuai Neraca)")}
          onClose={() => setDrillDown(null)}
          onChanged={() => setBsReload((k) => k + 1)}
        />
      )}
    </div>
  );
}


function CashFlowTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [cf, setCf] = useState<any>(null);
  const period = usePeriodState("this_month");

  const load = () => {
    const params = new URLSearchParams({ outletId });
    if (period.from) params.set("from", period.from);
    if (period.to) params.set("to", period.to);
    fetchJsonObject(`/api/accounting/cash-flow?${params}`).then(setCf);
  };

  useEffect(load, [outletId, period.from, period.to]);
  if (!cf) return null;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PeriodBar preset={period.preset} setPreset={period.setPreset} customFrom={period.customFrom} setCustomFrom={period.setCustomFrom} customTo={period.customTo} setCustomTo={period.setCustomTo} />
          <DownloadButtons outletId={outletId} reportType="cash-flow" from={period.from} to={period.to} />
        </div>
        <div className="text-xs text-neutral-500 mt-2">{describePeriod(period.preset, period.from, period.to, lang)}</div>
        {/* Sejak Arus Kas dihitung dari mutasi akun Kas/Bank di jurnal (bukan lagi dari tabel
            pembayaran), angka di halaman ini pasti sama dengan pergerakan akun yang sama di Neraca
            Saldo. Akunnya disebutkan supaya pemilik bisa membuktikan sendiri, bukan harus percaya. */}
        {cf.cashAccounts?.length > 0 && (
          <div className="text-[11px] text-neutral-600 mt-1">
            {t("accounting.cf.sourceNote", "Dihitung dari mutasi akun {accounts} di jurnal — totalnya selalu cocok dengan Neraca Saldo untuk periode yang sama.")
              .replace("{accounts}", cf.cashAccounts.map((a: any) => `${a.name} (${a.code})`).join(", "))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card><div className="text-xs text-neutral-500">{t("accounting.cf.cashIn", "Kas Masuk")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(cf.totalIn)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("accounting.cf.cashOut", "Kas Keluar")}</div><div className="text-xl font-bold text-red-400">{rupiah(cf.totalOut)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("accounting.cf.netCashFlow", "Arus Kas Bersih")}</div><div className={`text-xl font-bold ${cf.netCashFlow >= 0 ? "text-emerald-400" : "text-red-400"}`}>{rupiah(cf.netCashFlow)}</div></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-medium mb-2">{t("accounting.cf.cashInDetail", "Rincian Kas Masuk")}</h2>
          {cf.inByCategory.length === 0 && <p className="text-sm text-neutral-500">{t("accounting.cf.noData", "Tidak ada data.")}</p>}
          {cf.inByCategory.map((r: any) => (
            <div key={r.category} className="flex justify-between text-sm py-1 capitalize"><span>{r.category}</span><span>{rupiah(r.amount)}</span></div>
          ))}
        </Card>
        <Card>
          <h2 className="font-medium mb-2">{t("accounting.cf.cashOutDetail", "Rincian Kas Keluar")}</h2>
          {cf.outByCategory.length === 0 && <p className="text-sm text-neutral-500">{t("accounting.cf.noData", "Tidak ada data.")}</p>}
          {cf.outByCategory.map((r: any) => (
            <div key={r.category} className="flex justify-between text-sm py-1 capitalize"><span>{r.category}</span><span>{rupiah(r.amount)}</span></div>
          ))}
        </Card>
      </div>

      <Card>
        <h2 className="font-medium mb-2">{t("accounting.cf.dailyCashFlow", "Arus Kas Harian")}</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("accounting.cf.table.date", "Tanggal")}</th><th className="text-right">{t("accounting.cf.table.in", "Masuk")}</th><th className="text-right">{t("accounting.cf.table.out", "Keluar")}</th><th className="text-right">{t("accounting.cf.table.net", "Bersih")}</th></tr></thead>
          <tbody>
            {cf.byDay.map((d: any) => (
              <tr key={d.date} className="border-b border-neutral-900">
                <td className="py-2">{new Date(d.date).toLocaleDateString(DATE_LOCALE[lang])}</td>
                <td className="text-right text-emerald-400">{rupiah(d.in)}</td>
                <td className="text-right text-red-400">{rupiah(d.out)}</td>
                <td className={`text-right font-medium ${d.net >= 0 ? "" : "text-red-400"}`}>{rupiah(d.net)}</td>
              </tr>
            ))}
            {cf.byDay.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-neutral-500">{t("accounting.cf.emptyState", "Belum ada transaksi kas.")}</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// Expense recording moved to its own full module — see /dashboard/expenses (Expense Management):
// approval workflow, AP/hutang support, cost centers, recurring expenses, attachments, reports.
// This page's Jurnal/Neraca Saldo/Laba Rugi/Neraca/Arus Kas tabs pick up every expense journal
// automatically since they all read live from journalLines — nothing else here needed to change.

/**
 * "Migrasi Data" — recommended path for bringing data over from a previous
 * app: (1) Saldo Awal (Opening Balance) for account balances as of a
 * cutover date — the standard, safe way to preserve balance-sheet
 * continuity without replaying every old transaction; (2) Impor Data
 * Historis for owners who also want old Penjualan/Pembelian/Pendapatan
 * Lain-lain/Pengeluaran to show up in reports, via Excel templates. Both
 * are Owner/Superuser-only (page-level gate above) since bulk-injecting
 * financial history is high-trust, one-time work.
 */
/** Task #62 — close/reopen accounting periods (month granularity) so postJournal rejects any new posting dated inside a closed one. */
function PeriodLockTab() {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const { user } = useAuth();
  const role = (user?.role ?? "cashier") as any;
  const canClose = hasPermission(role, "close_period");
  const canReopen = hasPermission(role, "reopen_period");

  const [periods, setPeriods] = useState<any[]>([]);
  const [monthInput, setMonthInput] = useState(new Date().toISOString().slice(0, 7));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => {
    fetchJsonArray("/api/accounting/periods").then(setPeriods);
  };
  useEffect(load, []);

  const monthLabel = (period: string) => {
    const [y, m] = period.split("-");
    const idx = Number(m) - 1;
    const names = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    return idx >= 0 && idx < 12 ? `${names[idx]} ${y}` : period;
  };

  const doClose = async () => {
    const ok = await showConfirm(
      t("accounting.periodLock.confirmClose", 'Tutup periode "{period}"? Setelah ditutup, tidak ada jurnal baru (otomatis maupun manual) yang bisa diposting dengan tanggal di dalam periode ini.').replace("{period}", monthLabel(monthInput))
    );
    if (!ok) return;
    setSaving(true);
    try {
      const post = (force: boolean) =>
        fetch("/api/accounting/periods", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ period: monthInput, note: note || undefined, force }),
        });
      let res = await post(false);
      let data = await res.json();
      if (res.status === 409 && data.code === "unposted_expenses") {
        const list = (data.items as any[])
          .slice(0, 10)
          .map((r) => `• ${r.expenseNumber} — ${r.description || r.category} · ${rupiah(r.total)} (${r.status === "draft" ? "Draft" : t("accounting.payables.awaitingPending", "Menunggu approval")}${r.recordAsPayable ? `, ${t("expenses.payableTag", "Hutang")}` : ""})`)
          .join("\n");
        const force = await showConfirm(
          t("accounting.periodLock.unpostedWarning", "Masih ada {n} expense bertanggal {period} yang belum di-approve ({amount}):\n\n{list}\n\nKalau periode ditutup sekarang, expense ini nanti dibukukan dengan tanggal hari approve (bulan lain), sehingga Laba Rugi {period} kurang biaya. Sebaiknya approve/reject dulu di Expense Management.\n\nTetap tutup periode?")
            .replace("{n}", String(data.items.length))
            .replaceAll("{period}", monthLabel(monthInput))
            .replace("{amount}", rupiah(data.total))
            .replace("{list}", list),
          { tone: "danger", title: t("accounting.periodLock.unpostedTitle", "Ada expense belum di-approve"), confirmLabel: t("accounting.periodLock.closeAnyway", "Tetap Tutup") }
        );
        if (!force) return;
        res = await post(true);
        data = await res.json();
      }
      if (!res.ok) return showAlert(data.error);
      setNote("");
      load();
    } finally {
      setSaving(false);
    }
  };

  const doReopen = async (period: string) => {
    const reason = await showPrompt(t("accounting.periodLock.reopenPrompt", 'Alasan membuka kembali periode "{period}"?').replace("{period}", monthLabel(period)), { tone: "danger", multiline: true });
    if (reason === null) return;
    const res = await fetch("/api/accounting/periods/reopen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ period, note: reason || undefined }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  return (
    <div className="space-y-6">
      <Card className="border-amber-500/30">
        <h2 className="font-medium mb-1">{t("accounting.periodLock.heading", "Tutup Periode Akuntansi")}</h2>
        <p className="text-xs text-neutral-500">
          {t(
            "accounting.periodLock.description",
            "Setelah sebuah periode (bulan) ditutup, tidak ada jurnal baru yang bisa diposting dengan tanggal di dalam periode itu — baik otomatis (penjualan, expense, dst.) maupun manual. Ini menjaga laporan keuangan bulan yang sudah dilaporkan tidak berubah lagi setelahnya. Kalau ada koreksi yang perlu dicatat setelah periode ditutup, posting koreksinya dengan tanggal hari ini (periode berjalan), bukan membuka kembali periode lama, kecuali benar-benar diperlukan."
          )}
        </p>
      </Card>

      {canClose && (
        <Card className="space-y-3">
          <h2 className="font-medium text-sm">{t("accounting.periodLock.closeHeading", "Tutup Periode Baru")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Field label={t("accounting.periodLock.fieldMonth", "Bulan")}>
              <input type="month" className={inputClsSm} value={monthInput} onChange={(e) => setMonthInput(e.target.value)} />
            </Field>
            <Field label={t("accounting.periodLock.fieldNote", "Catatan (opsional)")}>
              <input className={inputClsSm} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("accounting.periodLock.placeholderNote", "mis. Sudah dilaporkan ke owner")} />
            </Field>
          </div>
          <Button onClick={doClose} disabled={saving}>{saving ? t("accounting.common.saving", "Menyimpan...") : t("accounting.periodLock.closeButton", "Tutup Periode Ini")}</Button>
        </Card>
      )}

      <Card>
        <h2 className="font-medium mb-2 text-sm">{t("accounting.periodLock.historyHeading", "Riwayat Periode")}</h2>
        {periods.length === 0 && <p className="text-sm text-neutral-500">{t("accounting.periodLock.emptyState", "Belum ada periode yang pernah ditutup — semua periode masih terbuka.")}</p>}
        <div className="space-y-2">
          {periods.map((p) => (
            <div key={p.id} className="flex items-center justify-between border-b border-neutral-800 pb-2 last:border-0">
              <div>
                <div className="text-sm font-medium">{monthLabel(p.period)}</div>
                <div className="text-xs text-neutral-500">
                  {p.status === "closed"
                    ? t("accounting.periodLock.statusClosedAt", "Ditutup {date}").replace("{date}", p.closedAt ? new Date(p.closedAt).toLocaleString("id-ID") : "-")
                    : t("accounting.periodLock.statusReopenedAt", "Dibuka kembali {date}").replace("{date}", p.reopenedAt ? new Date(p.reopenedAt).toLocaleString("id-ID") : "-")}
                  {p.note ? ` — ${p.note}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-1 rounded-full ${p.status === "closed" ? "bg-red-500/10 text-red-400" : "bg-emerald-500/10 text-emerald-400"}`}>
                  {p.status === "closed" ? t("accounting.periodLock.badgeClosed", "Tertutup") : t("accounting.periodLock.badgeOpen", "Terbuka")}
                </span>
                {p.status === "closed" && canReopen && (
                  <button className="text-xs text-amber-400 hover:underline" onClick={() => doReopen(p.period)}>
                    {t("accounting.periodLock.reopenButton", "Buka Kembali")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function DataMigrationTab({ outletId }: { outletId: string }) {
  return (
    <div className="space-y-6">
      <MigrationSop />

      <OpeningBalanceCard outletId={outletId} />

      <HistoricalImportSection />
    </div>
  );
}

function OpeningBalanceCard({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [existing, setExisting] = useState<any>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [cutoverDate, setCutoverDate] = useState(new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState<{ accountId: string; debit: string; credit: string }[]>([{ accountId: "", debit: "", credit: "" }, { accountId: "", debit: "", credit: "" }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  // Impor Saldo Awal dari Excel (template → isi → unggah): hanya MENGISI formulir di bawah; posting
  // tetap lewat tombol "Posting Saldo Awal" setelah pemilik memeriksa barisnya.
  const [importing, setImporting] = useState(false);
  const [importInfo, setImportInfo] = useState<{ count: number; errors: { row: number; message: string }[]; warnings: string[] } | null>(null);

  const importFromExcel = async (file: File) => {
    setImporting(true);
    setImportInfo(null);
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("lang", lang);
      const res = await fetch("/api/accounting/opening-balance/parse", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setMsg(data.error ?? t("accounting.openingBalance.importFailed", "Gagal membaca file."));
      const parsed = (data.lines ?? []) as { accountId: string; debit: number; credit: number }[];
      if (parsed.length > 0) {
        setLines(parsed.map((l) => ({ accountId: l.accountId, debit: l.debit > 0 ? String(l.debit) : "", credit: l.credit > 0 ? String(l.credit) : "" })));
      }
      setImportInfo({ count: parsed.length, errors: data.errors ?? [], warnings: data.warnings ?? [] });
    } catch {
      setMsg(t("accounting.openingBalance.importFailed", "Gagal membaca file."));
    } finally {
      setImporting(false);
    }
  };

  const load = () => {
    fetchJsonObject(`/api/accounting/opening-balance?outletId=${outletId}`).then(setExisting);
    fetchJsonArray(`/api/accounting/coa?outletId=${outletId}`).then(setAccounts);
  };
  useEffect(load, [outletId]);

  const postableAccounts = accounts.filter((a) => a.isPostingAllowed && a.isActive).sort((x, y) => x.code.localeCompare(y.code));
  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 1;

  const addLine = () => setLines([...lines, { accountId: "", debit: "", credit: "" }]);
  const removeLine = (i: number) => setLines(lines.filter((_, idx) => idx !== i));
  const updateLine = (i: number, patch: Partial<{ accountId: string; debit: string; credit: string }>) =>
    setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const loadAllAccounts = () => setLines(postableAccounts.map((a) => ({ accountId: a.id, debit: "", credit: "" })));

  const submit = async () => {
    setMsg("");
    if (!isBalanced) return setMsg(t("accounting.openingBalance.validationMsg", "Total debit harus sama dengan total kredit, dan lebih dari 0."));
    setSaving(true);
    const res = await fetch("/api/accounting/opening-balance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outletId, cutoverDate, lines: lines.map((l) => ({ accountId: l.accountId, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })) }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) return setMsg(data.error);
    setLines([{ accountId: "", debit: "", credit: "" }, { accountId: "", debit: "", credit: "" }]);
    load();
  };

  const voidExisting = async () => {
    const reason = (await showPrompt(t("accounting.openingBalance.voidPrompt", "Alasan void Saldo Awal ini? (mis. salah input, mau diganti)"), { tone: "danger", required: true, multiline: true, confirmLabel: "Void" })) ?? "";
    if (!reason.trim()) return;
    const res = await fetch("/api/accounting/opening-balance", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outletId, reason }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    load();
  };

  return (
    <Card>
      <h2 className="font-medium mb-1">{t("accounting.openingBalance.heading", "Saldo Awal (Opening Balance)")}</h2>
      <p className="text-xs text-neutral-500 mb-3">
        {t("accounting.openingBalance.description", "Satu jurnal berisi saldo tiap akun (Kas, Bank, Piutang, Hutang, Aset, Modal, dst.) per tanggal cutover — cara standar migrasi sistem akuntansi, tanpa perlu memindahkan tiap transaksi lama satu-satu. Total debit harus sama dengan total kredit.")}
      </p>

      {existing ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 space-y-2">
          <div className="text-sm font-medium text-emerald-400">{t("accounting.openingBalance.alreadyActive", "Saldo Awal sudah aktif ({date})").replace("{date}", new Date(existing.entry.entryDate).toLocaleDateString(DATE_LOCALE[lang]))}</div>
          <table className="w-full text-xs">
            <tbody>
              {existing.lines.map((l: any) => (
                <tr key={l.id} className="border-b border-neutral-900">
                  <td className="py-1">{l.accountCode} — {coaAccountName(t, { code: l.accountCode, name: l.accountName })}</td>
                  <td className="text-right text-emerald-400">{l.debit > 0 ? rupiah(l.debit) : ""}</td>
                  <td className="text-right text-amber-400">{l.credit > 0 ? rupiah(l.credit) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button variant="ghost" className="text-xs text-red-400" onClick={voidExisting}>{t("accounting.openingBalance.voidButton", "Batalkan Saldo Awal Ini (untuk ganti)")}</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Field label={t("accounting.openingBalance.fieldCutoverDate", "Tanggal Cutover")}>
            <input type="date" className={inputClsSm} value={cutoverDate} onChange={(e) => setCutoverDate(e.target.value)} />
          </Field>
          <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-3 space-y-2">
            <p className="text-xs text-neutral-400">{t("accounting.openingBalance.importHint", "Isi saldo per akun di template Excel, lalu unggah di sini. Tidak ada yang diposting sebelum Anda menekan Posting Saldo Awal.")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <a href={`/api/accounting/opening-balance/template?lang=${lang}`} className="text-xs rounded-lg bg-neutral-800 hover:bg-neutral-700 px-3 py-2 font-medium transition">
                {t("accounting.openingBalance.downloadTemplate", "Unduh Template Excel")}
              </a>
              <label className={`text-xs rounded-lg px-3 py-2 font-medium transition cursor-pointer ${importing ? "bg-neutral-800 text-neutral-500" : "bg-cyan-600/80 hover:bg-cyan-600 text-white"}`}>
                {importing ? t("accounting.openingBalance.importing", "Membaca file...") : t("accounting.openingBalance.importExcel", "Impor dari Excel")}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={importing}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) importFromExcel(f);
                  }}
                />
              </label>
            </div>
            {importInfo && (
              <div className="space-y-1 text-xs">
                <div className="text-emerald-400">{t("accounting.openingBalance.importResult", "{n} akun terbaca dari Excel. Periksa barisnya, lalu klik Posting Saldo Awal.").replace("{n}", String(importInfo.count))}</div>
                {importInfo.warnings.map((w, i) => (
                  <div key={`w${i}`} className="text-amber-300">{w}</div>
                ))}
                {importInfo.errors.length > 0 && (
                  <div className="text-red-400">
                    <div>{t("accounting.openingBalance.importErrorsTitle", "{n} baris tidak dipakai:").replace("{n}", String(importInfo.errors.length))}</div>
                    <ul className="list-disc pl-4">
                      {importInfo.errors.slice(0, 20).map((er, i) => (
                        <li key={`e${i}`}>{er.row > 0 ? t("accounting.openingBalance.importRow", "Baris {row}: {msg}").replace("{row}", String(er.row)).replace("{msg}", er.message) : er.message}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-neutral-500">{t("accounting.openingBalance.lineCount", "{n} baris").replace("{n}", String(lines.length))}</span>
            <div className="flex gap-2">
              <Button variant="ghost" className="text-xs" onClick={loadAllAccounts}>{t("accounting.openingBalance.loadAllAccountsButton", "Muat Semua Akun Postable")}</Button>
              <Button variant="ghost" className="text-xs" onClick={addLine}>{t("accounting.openingBalance.addLineButton", "+ Baris")}</Button>
            </div>
          </div>
          {/*
            Used to be `max-h-96 overflow-y-auto` — a short, separately-scrolling box nested
            inside the page's own scroll. Harmless with a couple of manually-added rows, but
            "Muat Semua Akun Postable" above can drop dozens of rows in here at once (one per
            postable COA account), so that inner scrollbar mostly just hid rows from view behind
            a second, easy-to-miss scroll region — exactly the "not fully visible" complaint.
            Letting the list grow naturally means the page's own scroll is the only one involved.
          */}
          <div className="space-y-2">
            {lines.map((l, i) => (
              // Was a `grid-cols-12` row (account span-6 / debit span-2 / credit span-2 / hapus
              // span-2) with no smaller-screen fallback, so on a narrower window the account
              // SearchableSelect was squeezed down to a sliver too narrow to show the COA
              // code+name (truncated to "Pilih ..."). Rewritten with flexbox instead of a grid
              // span: `flex-1 min-w-0` lets the account field grow to take up all the row's
              // leftover space (whatever that is at any width) while debit/credit/hapus keep
              // their small fixed sizes, rather than relying on both this row's column spans AND
              // SearchableSelect's own internals correctly propagating a specific span number.
              <div key={i} className="flex flex-col sm:flex-row gap-1 sm:items-center">
                <SearchableSelect
                  className="sm:flex-1 sm:min-w-0"
                  value={l.accountId}
                  onChange={(v) => updateLine(i, { accountId: v })}
                  placeholder={t("accounting.common.chooseAccount", "Pilih akun...")}
                  options={postableAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${coaAccountName(t, a)}` }))}
                />
                <div className="flex gap-1 shrink-0">
                  <input type="number" className={`${inputClsSm} w-24`} placeholder={t("accounting.common.debit", "Debit")} value={l.debit} onChange={(e) => updateLine(i, { debit: e.target.value, credit: "" })} />
                  <input type="number" className={`${inputClsSm} w-24`} placeholder={t("accounting.common.credit", "Kredit")} value={l.credit} onChange={(e) => updateLine(i, { credit: e.target.value, debit: "" })} />
                  <button className="text-xs text-red-400 px-1 shrink-0" onClick={() => removeLine(i)}>{t("accounting.common.delete", "Hapus")}</button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs pt-1 border-t border-neutral-800">
            <span>{t("accounting.common.totalDebitLabel", "Total Debit:")} <span className="font-medium">{rupiah(totalDebit)}</span></span>
            <span>{t("accounting.common.totalCreditLabel", "Total Kredit:")} <span className="font-medium">{rupiah(totalCredit)}</span></span>
            <span className={isBalanced ? "text-emerald-400" : "text-red-400"}>{isBalanced ? t("accounting.common.balanceOk", "Balance ✓") : t("accounting.openingBalance.notBalanced", "Belum Balance")}</span>
          </div>
          {msg && <div className="text-xs text-red-400">{msg}</div>}
          <Button onClick={submit} disabled={!isBalanced || saving}>{saving ? t("accounting.common.saving", "Menyimpan...") : t("accounting.openingBalance.postButton", "Posting Saldo Awal")}</Button>
        </div>
      )}
    </Card>
  );
}

