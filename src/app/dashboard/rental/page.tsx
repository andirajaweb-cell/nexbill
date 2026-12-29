"use client";
import { CameraScanner } from "@/components/scanner/CameraScanner";
import { ScanLine } from "lucide-react";
import { PrintReceiptButton } from "@/components/printer/PrintReceiptButton";
import { BillDetail, type BillDetailData } from "./bill-detail";
import "@/lib/i18n/dict-scanner";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Power, Play, Square, Pause, PlayCircle, Clock, UtensilsCrossed, Plus, Minus, Settings, Pencil, Archive, RotateCcw, ArrowLeftRight, AlertTriangle, Gamepad, History, Activity, BadgeCheck, Wrench, QrCode } from "lucide-react";
import { fetchJsonArray, fetchJsonObject } from "@/lib/api/fetch-json";
import { usePollingWhenVisible } from "@/lib/api/use-polling";
import { useAuth } from "@/lib/auth/client";
import { usePaymentMethods } from "@/lib/payments/use-payment-methods";
import { PaymentInstructions } from "@/components/payments/PaymentInstructions";
import { confirmPaymentReceived } from "@/lib/payments/confirm-client";
// From ./charge, not ./pricing or ./accessories — both of those import @/db/client, which would
// drag the postgres driver into this client bundle and break the production build. charge.ts holds
// the pure arithmetic precisely so this page can share it instead of keeping its own copy; the
// hand-written duplicate of estimateAccessoryCharge that used to live here was removed on
// 2026-09-19. See charge.ts's own doc comment.
import { computeSessionCharge, estimateAccessoryCharge } from "@/lib/rental/charge";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { QuickRateEditor } from "./quick-rate-editor";
import { SaveLeftoverCredit, TimeCreditStartOption } from "./time-credit-ui";
import { TvWatchCard } from "./tv-watch-card";
import { TvConnectionChip, useTvConnection } from "./tv-connection";
import "@/lib/i18n/dict-setup";
import { describeError } from "@/lib/api/error";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { LiveClock } from "@/components/dashboard/LiveClock";
import "@/lib/i18n/dict-rental";

const UNIT_STATUS_KEY: Record<string, string> = {
  available: "rental.unitStatus.available",
  occupied: "rental.unitStatus.occupied",
  booked: "rental.unitStatus.booked",
  maintenance: "rental.unitStatus.maintenance",
};
import { scaledGain } from "@/lib/ui/notification-sound";
import { NotificationVolumeControl } from "@/components/dashboard/NotificationVolumeControl";
import { UnitRequestsPanel } from "./UnitRequestsPanel";
import { UnitQrModal } from "./UnitQrModal";
import { OfflineRentalBoard } from "./OfflineRentalBoard";
import { FnbPicker } from "./FnbPicker";
import { useConnectivity, useOfflineData } from "@/lib/offline/hooks";
import { getLastOutletId } from "@/lib/offline/store";
import { PageGuide } from "@/components/dashboard/PageGuide";
import { hasAnyPermission, hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { latestBulkPauseGroup } from "@/lib/rental/bulk-pause";
import { NexbillLogo } from "@/components/brand/NexbillLogo";

// recharts moved to its own lazy-loaded chunk — see RentalActivityChart.tsx's doc comment.
const RentalActivityChart = dynamic(() => import("@/components/dashboard/RentalActivityChart"), {
  ssr: false,
  loading: () => <div style={{ width: "100%", height: 220 }} className="animate-pulse rounded-lg bg-white/5" />,
});

interface RentalUnit {
  id: string;
  name: string;
  consoleType: string;
  tvType: string;
  hourlyRate: number;
  status: "available" | "occupied" | "booked" | "maintenance";
  deviceId: string | null;
  isActive?: boolean;
  maintenance?: { hoursSinceService: number; thresholdHours: number; isDue: boolean; overdueHours: number };
  maintenanceThresholdHours?: number | null;
}

interface RentalSession {
  id: string;
  rentalUnitId: string;
  customerName: string | null;
  startedAt: string;
  status: string;
  ratePerHour: number;
  pausedAt: string | null;
  accumulatedPauseMs: number;
  extendedMinutes: number;
  gameName: string | null;
  plannedMinutes: number | null;
  // Needed so the card estimate can price promo sessions at their flat package price instead of
  // elapsed time. GET /api/rental-sessions already returns the whole row; these were simply never
  // declared here.
  promoId: string | null;
  promoPackagePrice: number | null;
  /** Menit Saldo waktu member yang dipakai sesi ini (tidak ditagih) — dari GET /api/rental-sessions. */
  timeCreditMinutes?: number;
}

/** Tagihan sesi berjalan disegarkan polling latar paling sering tiap 24 detik (aksi kasir tetap langsung). */
const BILL_REFRESH_MS = 24_000;

interface UnpaidRentalOrder {
  id: string;
  outletId: string;
  total: number;
  status: string;
  rentalSessionId: string | null;
  rentalEndedAt?: string | null;
  rentalUnitName?: string | null;
}

/** true (dan catat waktunya) bila sudah lewat `ms` sejak panggilan terakhir yang lolos. */
function throttleElapsed(ref: { current: number }, ms: number): boolean {
  const now = Date.now();
  if (now - ref.current < ms) return false;
  ref.current = now;
  return true;
}

function endedWithinHours(iso: string, hours: number): boolean {
  return Date.parse(iso) >= Date.now() - hours * 3600_000;
}

const DISMISSED_BILLS_KEY = "rental_dismissed_bills_v1";
/** Bill yang ditutup kasir ("bayar nanti di POS") di perangkat ini — maks. 200 terakhir. */
function readDismissedBills(): Set<string> {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_BILLS_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
function rememberDismissedBill(orderId: string) {
  try {
    const ids = [...readDismissedBills(), orderId].slice(-200);
    window.localStorage.setItem(DISMISSED_BILLS_KEY, JSON.stringify(ids));
  } catch {
    /* storage diblokir — kartu bisa muncul lagi saat halaman dimuat ulang */
  }
}

const CONSOLE_TYPES = [
  { value: "ps2", label: "PS2" },
  { value: "ps3", label: "PS3" },
  { value: "ps4", label: "PS4" },
  { value: "ps4_pro", label: "PS4 Pro" },
  { value: "ps5", label: "PS5" },
  { value: "ps5_slim", label: "PS5 Slim" },
  { value: "ps6", label: "PS6" },
  { value: "wii", label: "Nintendo Wii" },
  { value: "xbox", label: "Xbox" },
  // Best guess for "stir (driving console)" from the request — a steering-wheel driving
  // simulator/arcade unit, distinct from a wheel accessory plugged into a regular PS console.
  // Flagged in the summary; easy to rename (just this label + value everywhere it's used) if
  // a different console/cabinet was meant.
  { value: "driving_simulator", label: "Simulator Balap (Stir)" },
];
const TV_TYPES = [
  { value: "android_tv", label: "Android TV" },
  { value: "smart_tv", label: "Smart TV" },
  { value: "analog_tv", label: "TV Analog" },
];
// Fixed-duration options used to be hardcoded here (DURATION_OPTIONS) — now sourced per-outlet
// from Settings > Durasi Rental (/api/rental-duration-presets), see the `durationPresets` state
// and its useEffect fetch below. "Terbuka (tanpa batas waktu)" stays hardcoded at render time.
const TIME_WARNING_THRESHOLD_MIN = 5;
const EXTEND_OPTIONS = [10, 20, 30, 40, 50, 60, 90, 120];

/** Short double-beep via Web Audio API — no external audio asset needed. peakGain defaults to the
 * original hardcoded 0.3 scaled by the user's notification-volume preference (shared with Kitchen
 * Display — see notification-sound.ts), so 100% volume matches how loud this always used to be. */
function playAlertBeep(peakGain = scaledGain(0.3)) {
  if (peakGain <= 0) return; // volume dragged to 0 — treat as mute
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const beep = (startAt: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + startAt);
      gain.gain.exponentialRampToValueAtTime(peakGain, ctx.currentTime + startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startAt + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startAt);
      osc.stop(ctx.currentTime + startAt + 0.32);
    };
    beep(0);
    beep(0.4);
  } catch {
    // Autoplay/permission restrictions — silently skip the sound, the visual warning still shows.
  }
}

interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  isActive: boolean;
  stockQty?: number | null;
  lowStockThreshold?: number | null;
  sku?: string | null;
  barcode?: string | null;
}

interface BillBreakdown {
  order: { id: string; subtotal: number; discount: number; tax: number; serviceCharge: number; total: number; status: string };
  items: { id: string; description: string; qty: number; lineTotal: number; itemType: string; kitchenStatus: string }[];
  rentalSubtotal: number;
  fnbSubtotal: number;
  miscSubtotal: number;
  accessorySubtotal: number;
  fnbItemCount: number;
  payments: { id: string; method: string; amount: number; status: string; qrString?: string | null; qrImageUrl?: string | null }[];
  paidTotal: number;
  balanceDue: number;
  rentalSession?: BillDetailData["rentalSession"];
}

interface SessionAccessory {
  id: string;
  rentalSessionId: string;
  name: string;
  qty: number;
  ratePerHour: number;
  addedAt: string;
  removedAt: string | null;
}

/** Rental packages come straight from the Promo & Paket Rental page (/dashboard/promo) — the
 * SESI BARU panel doesn't keep its own duration presets anymore, it reads live promo rows so
 * a package created/edited/deactivated there shows up here (and in billing) immediately. */
interface Promo {
  id: string;
  outletId: string;
  name: string;
  type: string;
  consoleType?: string | null;
  durationMinutes?: number | null;
  packagePrice?: number | null;
  isActive: boolean;
}

/** Minimal shape from /api/customers?search=... — just enough to show a pick list and know
 * whether a match has an active membership tier (drives member-rate pricing + revenue routing). */
interface CustomerRow {
  id: string;
  name: string | null;
  phone: string | null;
  membershipTierId: string | null;
  memberNumber?: string | null;
}

const rupiah = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;

// Unit names are free text ("PS 1", "TV Android 2", "Meja 10", ...) with no separate numeric
// column to sort by — this pulls out the first run of digits so units order 1, 2, ..., 10
// instead of the lexicographic 1, 10, 2 a plain string sort would produce. Names with no digits
// at all sort after every numbered one (Infinity), then fall back to alphabetical.
const extractUnitNumber = (name: string): number => {
  const match = name.match(/\d+/);
  return match ? parseInt(match[0], 10) : Number.POSITIVE_INFINITY;
};

// Currently-playing units surface first so a cashier glancing at the grid sees active sessions
// immediately instead of hunting for them among idle stations; everything else (including other
// non-available statuses like booked/maintenance) follows in unit-number order.
const sortUnitsForDisplay = (list: RentalUnit[]): RentalUnit[] =>
  [...list].sort((a, b) => {
    const aPlaying = a.status === "occupied" ? 0 : 1;
    const bPlaying = b.status === "occupied" ? 0 : 1;
    if (aPlaying !== bPlaying) return aPlaying - bPlaying;
    const numDiff = extractUnitNumber(a.name) - extractUnitNumber(b.name);
    if (numDiff !== 0) return numDiff;
    return a.name.localeCompare(b.name, "id");
  });
// `name` doubles as the value sent to the API and matched against (e.g. accessoryForm.name ===
// "Lainnya") — never translate it directly. `labelKey`/`fallback` are only for the displayed
// <option> text via t(), so the underlying stored/matched string stays stable across languages.
const ACCESSORY_PRESETS = [
  { name: "Stick Tambahan", labelKey: "rental.accessoryPreset.stick", ratePerHour: 3000 },
  { name: "Kacamata VR", labelKey: "rental.accessoryPreset.vr", ratePerHour: 10000 },
  { name: "Headset", labelKey: "rental.accessoryPreset.headset", ratePerHour: 3000 },
];

/** Human-readable duration for the bill breakdown (e.g. "1 jam 25 menit", "45 menit") — separate from
 * ElapsedTimer's live hh:mm:ss clock, which is meant for at-a-glance ticking, not billing context. */
function formatPlayDuration(totalMinutes: number, t: (key: string, fallback?: string) => string) {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return t("rental.duration.minutes", "{m} menit").replace("{m}", String(m));
  if (m === 0) return t("rental.duration.hours", "{h} jam").replace("{h}", String(h));
  return t("rental.duration.hoursMinutes", "{h} jam {m} menit").replace("{h}", String(h)).replace("{m}", String(m));
}

function ElapsedTimer({ startedAt, accumulatedPauseMs, paused }: { startedAt: string; accumulatedPauseMs: number; paused: boolean }) {
  const [elapsed, setElapsed] = useState("00:00:00");
  useEffect(() => {
    const tick = () => {
      const diff = Date.now() - new Date(startedAt).getTime() - accumulatedPauseMs;
      const h = String(Math.floor(diff / 3600000)).padStart(2, "0");
      const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
      const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
      setElapsed(`${h}:${m}:${s}`);
    };
    tick();
    if (paused) return;
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt, accumulatedPauseMs, paused]);
  return <span className={`gm-heading font-mono text-base ${paused ? "text-amber-400" : "text-cyan-300"}`}>{elapsed}</span>;
}

/**
 * Live count-DOWN of remaining play time — separate from ElapsedTimer (which counts UP
 * played-so-far). Only rendered when the session has a known duration (plannedMinutes or a
 * promo with durationMinutes); an open-ended session has nothing to count down to, so it
 * keeps showing only the elapsed clock. Ticks every second on its own, same pattern as
 * ElapsedTimer, so staff always sees an accurate "sisa waktu" without waiting for the next
 * poll. Customers who booked get the same information via WhatsApp (see
 * runSessionTimeWarning in scheduler.ts) once remaining time drops under ~15 minutes.
 */
function CountdownTimer({ startedAt, accumulatedPauseMs, paused, allowedMinutes }: { startedAt: string; accumulatedPauseMs: number; paused: boolean; allowedMinutes: number }) {
  const [remainingSec, setRemainingSec] = useState(0);
  useEffect(() => {
    const tick = () => {
      const elapsedMs = Date.now() - new Date(startedAt).getTime() - accumulatedPauseMs;
      const remainingMs = allowedMinutes * 60000 - elapsedMs;
      setRemainingSec(Math.floor(remainingMs / 1000));
    };
    tick();
    if (paused) return;
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt, accumulatedPauseMs, paused, allowedMinutes]);

  const expired = remainingSec <= 0;
  const abs = Math.abs(remainingSec);
  const h = String(Math.floor(abs / 3600)).padStart(2, "0");
  const m = String(Math.floor((abs % 3600) / 60)).padStart(2, "0");
  const s = String(abs % 60).padStart(2, "0");
  return (
    <span className={`gm-heading font-mono text-base ${expired ? "text-rose-400" : remainingSec <= 15 * 60 ? "text-amber-400" : "text-emerald-300"}`}>
      {expired ? "-" : ""}
      {h}:{m}:{s}
    </span>
  );
}

/** Neon circular progress ring — purely decorative framing around whatever clock (ElapsedTimer/
 * CountdownTimer) is passed as children. `percent` is remaining-time-left for sessions with a
 * known duration, or a flat 100 (full ring, no "target" to visualize) for open-ended sessions. */
function RingTimer({ percent, colorClass, glowRgb, size = 104, strokeWidth = 6, children }: {
  percent: number; colorClass: string; glowRgb: string; size?: number; strokeWidth?: number; children: React.ReactNode;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference * (1 - clamped / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 absolute inset-0">
        <circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={strokeWidth} fill="none" className="stroke-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          className={colorClass}
          style={{ strokeDasharray: circumference, strokeDashoffset: offset, filter: `drop-shadow(0 0 5px ${glowRgb})`, transition: "stroke-dashoffset 1s linear, stroke 0.5s" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-2 text-center">{children}</div>
    </div>
  );
}

function consoleLabel(type: string) {
  return CONSOLE_TYPES.find((c) => c.value === type)?.label ?? type.toUpperCase();
}

function OnlineRentalPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { t, lang } = useDashboardLang();
  const staffUserId = user?.id ?? null;
  const [outletId, setOutletId] = useState<string | null>(null);
  // Active methods from /dashboard/payments incl. QRIS/rekening instructions — see usePaymentMethods.
  const { methods, find: findMethod, labelOf: methodLabel } = usePaymentMethods();
  const [units, setUnits] = useState<RentalUnit[]>([]);
  // "Atur tarif semua unit" (lib: quick-rate-editor). Dibuka otomatis lewat ?atur=tarif dari daftar
  // "Siap Buka Outlet" di Ringkasan.
  const [showRateEditor, setShowRateEditor] = useState(false);
  const canEditRates = hasPermission((user?.role ?? "cashier") as StaffRole, "manage_pricing_promo");
  // Tambah/arsipkan unit — server memeriksa izin yang sama (POST & PATCH /api/rental-units).
  const canManageUnits = hasAnyPermission(user?.role ?? "cashier", ["manage_pricing_promo", "manage_settings", "manage_devices"]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("atur") === "tarif" && canEditRates) setShowRateEditor(true);
  }, [canEditRates]);
  const [sessions, setSessions] = useState<RentalSession[]>([]);
  /** Status sambungan NEXBILL TV per unit (chip di kartu unit + peringatan saat mulai sesi). */
  const tvConn = useTvConnection();
  const [products, setProducts] = useState<Product[]>([]);
  const [bills, setBills] = useState<Record<string, BillBreakdown>>({});
  const [customerName, setCustomerName] = useState("");
  const [gameName, setGameName] = useState("");
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null);
  const [fnbSessionId, setFnbSessionId] = useState<string | null>(null);
  const [fnbCart, setFnbCart] = useState<Record<string, number>>({});
  // Multiple sessions can finish within the same moment (manual Stop clicks on two units close
  // together, or several sessions expiring in the same auto-stop sweep below) — this is a list,
  // not a single slot, so none of them get silently overwritten/lost when the next one lands.
  // Each entry remembers which unit/TV it came from since the order itself has no unit reference.
  const [finishedBills, setFinishedBills] = useState<{ bill: BillBreakdown; unitName: string; sessionId: string }[]>([]);
  // Only one finished bill's payment form is open/editable at a time (payMethod/payAmount/etc.
  // below are shared fields for whichever one this points at) — new arrivals stay collapsed in
  // the list instead of yanking focus away from a payment the cashier is already mid-typing.
  const [expandedFinishedOrderId, setExpandedFinishedOrderId] = useState<string | null>(null);
  const activeFinishedBill = finishedBills.find((f) => f.bill.order.id === expandedFinishedOrderId)?.bill ?? null;
  const [payMethod, setPayMethod] = useState("cash");
  const [payAmount, setPayAmount] = useState(0);
  const [payBusy, setPayBusy] = useState(false);
  const [checkoutDiscount, setCheckoutDiscount] = useState(0);
  const [checkoutTax, setCheckoutTax] = useState(false);
  const [checkoutVoucherCode, setCheckoutVoucherCode] = useState("");
  const [voucherMsg, setVoucherMsg] = useState("");
  const [plannedMinutes, setPlannedMinutes] = useState("");
  const [promos, setPromos] = useState<Promo[]>([]);
  // Outlet-configurable fixed-duration presets (Settings > Durasi Rental) — replaces what used to
  // be a hardcoded DURATION_OPTIONS list. "Terbuka (tanpa batas waktu)" stays hardcoded below as
  // the permanent first choice (plannedMinutes = ""), since it drives different billing behavior
  // (elapsed-time rounding — see stopRentalSession in lib/rental/sessions.ts) rather than being
  // just another fixed duration; only the timed presets beneath it come from the API.
  const [durationPresets, setDurationPresets] = useState<{ id: string; minutes: number; label: string; isActive: boolean }[]>([]);
  // Settings > Pajak & Billing > "Kebijakan Tarif Aksesoris" — governs whether accessory add-ons
  // (Stick Tambahan, VR, Headset, etc.) bill by elapsed hours or as a flat one-time fee per qty.
  // Mirrors the server's getAccessoryBillingMode (lib/rental/accessories.ts) so the running
  // estimate shown here never disagrees with what stopRentalSession actually bills.
  const [accessoryBillingMode, setAccessoryBillingMode] = useState<"per_hour" | "per_use">("per_hour");
  // Mirrors the outlet's billing rounding so the card estimate matches what stopRentalSession bills.
  const [billingRoundingMinutes, setBillingRoundingMinutes] = useState(1);
  const [selectedPromoId, setSelectedPromoId] = useState<string | null>(null);
  const [useCreditMinutes, setUseCreditMinutes] = useState(0);
  // "Bayar Dimuka" — optional prepayment collected right when a session starts (see
  // StartSessionInput.prepay in lib/rental/sessions.ts). Only cash/qris are offered here.
  const [collectPrepay, setCollectPrepay] = useState(false);
  const [prepayAmount, setPrepayAmount] = useState(0);
  const [prepayMethod, setPrepayMethod] = useState<string>("cash");
  const [pendingPrepay, setPendingPrepay] = useState<{ paymentId: string; qrImageUrl: string | null; amount: number; method: string } | null>(null);
  // Optional link to an existing customer record so a session can get member-rate pricing
  // (see computeEffectiveHourlyRate) and route its revenue to the Member account in
  // accounting (see isMemberCustomer in postings.ts) — a walk-in with no record is still
  // fully supported, customerName alone is sent and customerId stays null.
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerResults, setCustomerResults] = useState<CustomerRow[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  // Non-Member = free-text walk-in name (default, unchanged behavior). Member = lookup by kode
  // member (customers.memberNumber) instead of typing a name — once matched, a link surfaces to
  // that member's transaction history on the Membership page.
  const [customerMode, setCustomerMode] = useState<"non_member" | "member">("non_member");
  const [memberScanOpen, setMemberScanOpen] = useState(false);
  const [showUnitManager, setShowUnitManager] = useState(false);
  // QR Pelanggan per unit (modal tampil/ganti/cetak) — lihat UnitQrModal.tsx.
  const [qrUnit, setQrUnit] = useState<{ id: string; name: string } | null>(null);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitForm, setUnitForm] = useState<{ name: string; consoleType: string; tvType: string; hourlyRate: number; note: string; maintenanceThresholdHours: number | null }>({
    name: "", consoleType: "ps4", tvType: "smart_tv", hourlyRate: 0, note: "", maintenanceThresholdHours: null,
  });
  const [addingUnit, setAddingUnit] = useState(false);
  const [transferUnitFor, setTransferUnitFor] = useState<string | null>(null);
  const [extendSessionFor, setExtendSessionFor] = useState<string | null>(null);
  const [accessories, setAccessories] = useState<Record<string, SessionAccessory[]>>({});
  const [accessorySessionId, setAccessorySessionId] = useState<string | null>(null);
  const [accessoryForm, setAccessoryForm] = useState({ name: ACCESSORY_PRESETS[0].name, qty: 1, ratePerHour: ACCESSORY_PRESETS[0].ratePerHour });
  const alertedSessionsRef = useState(() => new Set<string>())[0];
  // Guards the auto-stop effect below from firing /stop twice for the same session while we're
  // waiting on the API round-trip (the 5s poll can otherwise see "still running, still expired"
  // on the next tick before the first call finishes). Cleared on failure so a transient network
  // error gets retried on the next poll instead of leaving the session stuck forever.
  const autoStoppingSessionsRef = useState(() => new Set<string>())[0];
  // Sesi aktif terakhir yang terlihat di halaman ini (id → unit & durasi) dan sesi yang diakhiri DARI
  // halaman ini. Dipakai untuk menampilkan bill sesi yang diakhiri otomatis oleh server (scheduler di
  // VPS berjalan tiap ±15 dtk) — dulu bill itu tidak pernah muncul di kasir.
  const knownActiveRef = useRef(new Map<string, { rentalUnitId: string; timed: boolean }>());
  const stoppedHereRef = useRef(new Set<string>());
  // Sesi yang permintaan /stop-nya gagal/terputus — bila kemudian hilang dari daftar aktif, berarti
  // server tetap mengakhirinya: tampilkan bill-nya (berlaku juga untuk sesi tanpa batas waktu).
  const stopAttemptedRef = useRef(new Set<string>());
  // Bill sesi selesai yang sedang dimuat / sudah ditutup kasir ("bayar nanti di POS") — supaya pemulihan
  // dari daftar order terbuka tidak memunculkannya berulang kali.
  const restoringBillsRef = useRef(new Set<string>());
  // Split payment eksplisit: beberapa metode sekaligus (mis. tunai sebagian + QRIS sisanya).
  const [splitMode, setSplitMode] = useState(false);
  const [splitRows, setSplitRows] = useState<{ method: string; amount: number }[]>([]);
  // Guards the manual "End Session & Bayar" button — real React state (not a ref like the
  // auto-stop guard above) so the button visibly disables the instant it's clicked. Without this,
  // a slightly slow /stop round-trip (e.g. a smart-plug/TV that's briefly unreachable) invited a
  // second click, firing a second /stop call for a session the first call had already finished —
  // the server rejects it ("Sesi sudah selesai"), so the cashier just saw a confusing error toast
  // instead of the payment screen they were waiting for.
  const [stoppingSessionIds, setStoppingSessionIds] = useState<Set<string>>(() => new Set());
  const [startingSession, setStartingSession] = useState(false);

  // Additive control-center widgets (recent transactions + hourly activity chart) — read-only,
  // don't touch the session/checkout logic above at all.
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  // Order rental yang sesinya sudah selesai tapi belum lunas — cadangan bila kartu "Sesi Selesai"
  // tidak muncul (mis. sesi diakhiri otomatis saat halaman ini ditutup).
  const [unpaidFinished, setUnpaidFinished] = useState<(UnpaidRentalOrder & { rentalSessionId: string })[]>([]);
  const [recentDetail, setRecentDetail] = useState<{ bill: BillBreakdown; title: string } | null>(null);
  const [busyHours, setBusyHours] = useState<{ hour: number; count: number }[]>([]);

  // In-flight guards: this page polls every few seconds while responses can themselves take
  // several seconds under load, so without a guard a slow response window lets multiple polls'
  // worth of requests pile up concurrently (the exact "45s waterfall of duplicate calls" pattern
  // reported from the Network tab). Skipping a tick whenever the previous one hasn't resolved yet
  // keeps at most one round of these requests in flight at a time. loadingBillsRef is keyed per
  // session id so one slow session's bill/accessories fetch doesn't block polling for the others.
  const loadInFlightRef = useRef(false);
  const widgetsInFlightRef = useRef(false);
  const sessionFetchInFlightRef = useRef<Set<string>>(new Set());

  /** Kapan tagihan+aksesori tiap sesi terakhir diambil — polling latar cukup tiap BILL_REFRESH_MS per sesi. */
  const billFetchedAtRef = useRef<Map<string, number>>(new Map());

  /** background = putaran polling (bukan setelah aksi kasir): tagihan yang masih baru tidak diambil ulang. */
  const load = async (background = false) => {
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    try {
      const [unitsRows, sessionRows] = await Promise.all([
        fetchJsonArray("/api/rental-units"),
        fetchJsonArray("/api/rental-sessions"),
      ]);
      // Modul PC Gaming (migrasi 0043): seat PC (unitKind "pc") tampil di papan /dashboard/rentalPC,
      // bukan di sini. Papan Rental PS hanya menampilkan unit konsol.
      const consoleUnits = (unitsRows as RentalUnit[]).filter((u) => (u as { unitKind?: string }).unitKind !== "pc");
      setUnits(consoleUnits);
      const consoleUnitIds = new Set(consoleUnits.map((u) => u.id));
      const active = sessionRows.filter((s: RentalSession) => (s.status === "running" || s.status === "paused") && consoleUnitIds.has(s.rentalUnitId));
      setSessions(active);
      // Sesi berbatas waktu yang hilang dari daftar tanpa diakhiri dari halaman ini = diakhiri otomatis
      // oleh server → tampilkan bill-nya supaya kasir langsung bisa memilih metode bayar.
      const stillActive = new Set(active.map((s: RentalSession) => s.id));
      for (const [id, info] of knownActiveRef.current) {
        if (!stillActive.has(id) && (info.timed || stopAttemptedRef.current.has(id)) && !stoppedHereRef.current.has(id)) {
          stoppedHereRef.current.add(id);
          void showBillForStoppedSession(id, info.rentalUnitId, unitsRows as RentalUnit[]);
        }
      }
      knownActiveRef.current = new Map(active.map((s: RentalSession) => [s.id, { rentalUnitId: s.rentalUnitId, timed: !!s.plannedMinutes || !!s.promoId }]));
      void restoreFinishedBills();
      await Promise.all(
        active
          .filter((s: RentalSession) => !sessionFetchInFlightRef.current.has(s.id))
          .filter((s: RentalSession) => !background || Date.now() - (billFetchedAtRef.current.get(s.id) ?? 0) >= BILL_REFRESH_MS)
          .map(async (s: RentalSession) => {
            sessionFetchInFlightRef.current.add(s.id);
            try {
              const [b, rows] = await Promise.all([
                fetchJsonObject<BillBreakdown>(`/api/rental-sessions/${s.id}/bill`),
                fetchJsonArray<SessionAccessory>(`/api/rental-sessions/${s.id}/accessories`),
              ]);
              if (b) {
                setBills((prev) => ({ ...prev, [s.id]: b }));
                billFetchedAtRef.current.set(s.id, Date.now());
              }
              setAccessories((prev) => ({ ...prev, [s.id]: rows.filter((a) => !a.removedAt) }));
            } finally {
              sessionFetchInFlightRef.current.delete(s.id);
            }
          })
      );
    } finally {
      loadInFlightRef.current = false;
    }
  };

  const loadWidgets = async (oid: string) => {
    if (widgetsInFlightRef.current) return;
    widgetsInFlightRef.current = true;
    try {
      const [orderRows, openRows, partialRows, awaitingRows] = await Promise.all([
        fetchJsonArray("/api/orders?status=paid&limit=7"),
        fetchJsonArray<UnpaidRentalOrder>("/api/orders?status=open"),
        fetchJsonArray<UnpaidRentalOrder>("/api/orders?status=partial"),
        fetchJsonArray<UnpaidRentalOrder>("/api/orders?status=awaiting_payment"),
      ]);
      setRecentOrders(orderRows.filter((o: any) => o.outletId === oid).slice(0, 7));
      setUnpaidFinished(
        [...openRows, ...partialRows, ...awaitingRows]
          .filter((o): o is UnpaidRentalOrder & { rentalSessionId: string } => o.outletId === oid && !!o.rentalSessionId && !!o.rentalEndedAt)
          .sort((a, b) => String(b.rentalEndedAt).localeCompare(String(a.rentalEndedAt)))
          .slice(0, 10)
      );
    } finally {
      widgetsInFlightRef.current = false;
    }
  };

  /** Grafik jam ramai: /api/dashboard/owner menghitung seluruh ringkasan bisnis, jadi cukup tiap 5 menit. */
  const loadBusyHours = async (oid: string) => {
    const data = await fetchJsonObject<{ busyHours: { hour: number; count: number }[] }>(`/api/dashboard/owner?outletId=${oid}`);
    if (data) setBusyHours(data.busyHours);
  };

  useEffect(() => {
    fetchJsonObject<{ id: string; accessoryBillingMode?: "per_hour" | "per_use"; billingRoundingMinutes?: number }>("/api/outlets/default").then((o) => {
      if (!o) return;
      setOutletId(o.id);
      setAccessoryBillingMode(o.accessoryBillingMode ?? "per_hour");
      setBillingRoundingMinutes(o.billingRoundingMinutes ?? 1);
      // Rental packages from the Promo page — API returns all outlets' rows, filter to this one.
      fetchJsonArray<Promo>("/api/promos").then((rows) => {
        setPromos(rows.filter((p) => p.outletId === o.id));
      });
      // Fixed-duration presets from Settings > Durasi Rental (see doc comment on durationPresets state).
      fetchJsonArray<{ id: string; minutes: number; label: string; isActive: boolean }>(`/api/rental-duration-presets?outletId=${o.id}`).then(setDurationPresets);
      loadWidgets(o.id);
      void loadBusyHours(o.id);
    });
    fetchJsonArray("/api/products").then((rows) => setProducts(rows.filter((p: Product) => p.isActive)));
    load();
    // Was 5000ms — with the in-flight guards above this no longer stacks requests, but 5s was
    // still needlessly tight for data that's mostly cosmetic countdown-timer accuracy (the visible
    // per-second countdowns above run off local Date.now() ticks, not this poll). 8s keeps the
    // board feeling live without over-polling every session's bill+accessories on every tick.
  }, []);

  usePollingWhenVisible(() => load(true), 8000);

  usePollingWhenVisible(() => {
    if (outletId) loadWidgets(outletId);
  }, 20000, !!outletId);

  usePollingWhenVisible(() => {
    if (outletId) void loadBusyHours(outletId);
  }, 5 * 60_000, !!outletId);

  // A promo package is scoped to one console type — switching the selected station clears
  // any package pick that might not even apply to the new unit, back to plain per-jam billing.
  useEffect(() => {
    setSelectedPromoId(null);
    setPlannedMinutes("");
    setSelectedCustomerId(null);
    setCustomerQuery("");
    setCustomerResults([]);
    setCustomerMode("non_member");
    setCustomerName("");
  }, [activeUnitId]);

  useEffect(() => {
    if (!customerQuery.trim() || selectedCustomerId) {
      setCustomerResults([]);
      return;
    }
    const t = setTimeout(() => {
      fetchJsonArray<CustomerRow>(`/api/customers?search=${encodeURIComponent(customerQuery)}`).then(setCustomerResults);
    }, 300);
    return () => clearTimeout(t);
  }, [customerQuery, selectedCustomerId]);

  // Time-almost-up alert: fires once per session when remaining planned time first
  // drops to the warning threshold, and resets if the session gets extended back
  // above it (so extending buys a fresh warning later instead of staying silent).
  useEffect(() => {
    for (const session of sessions) {
      if (!session.plannedMinutes) continue;
      let effectivePauseMs = session.accumulatedPauseMs;
      if (session.status === "paused" && session.pausedAt) {
        effectivePauseMs += Date.now() - new Date(session.pausedAt).getTime();
      }
      const elapsedMinutes = Math.max(0, (Date.now() - new Date(session.startedAt).getTime() - effectivePauseMs) / 60000);
      const remaining = session.plannedMinutes + session.extendedMinutes - elapsedMinutes;

      if (remaining <= TIME_WARNING_THRESHOLD_MIN) {
        if (!alertedSessionsRef.has(session.id)) {
          alertedSessionsRef.add(session.id);
          playAlertBeep();
        }
      } else {
        alertedSessionsRef.delete(session.id);
      }
    }
  }, [sessions]);

  // Auto-stop: once a session's planned time (+ any extensions) actually hits zero, close it
  // out on its own instead of waiting for the kasir to notice and click Stop. Runs off the same
  // 5s session poll as the warning effect above, so multiple units expiring around the same poll
  // all get finalized here — each one lands in finishedBills (see finalizeSession) rather than
  // racing to overwrite a single slot.
  useEffect(() => {
    for (const session of sessions) {
      if (!session.plannedMinutes || session.status !== "running") continue;
      const elapsedMinutes = (Date.now() - new Date(session.startedAt).getTime() - session.accumulatedPauseMs) / 60000;
      const remaining = session.plannedMinutes + session.extendedMinutes - elapsedMinutes;
      if (remaining > 0) {
        autoStoppingSessionsRef.delete(session.id);
        continue;
      }
      if (autoStoppingSessionsRef.has(session.id)) continue;
      autoStoppingSessionsRef.add(session.id);
      finalizeSession(session.id).catch(() => {
        // Transient failure (network blip, etc.) — drop the guard so the next 5s poll retries
        // instead of leaving this session stuck "expired but never actually stopped".
        autoStoppingSessionsRef.delete(session.id);
      });
    }
  }, [sessions]);

  /** Shared by the manual Stop button and the auto-stop sweep above: calls /stop, fetches the
   * resulting bill, and appends it to finishedBills (never overwrites an existing entry) tagged
   * with the unit/TV name so the cashier can tell which station each finished card belongs to.
   * The very first bill with nothing else open auto-expands into the payment form; later arrivals
   * stay collapsed in the list until clicked, so they don't interrupt an in-progress payment. */
  /** Menambahkan bill sesi yang sudah selesai ke daftar pembayaran (tidak menimpa yang sudah ada). */
  const addFinishedBill = (bill: BillBreakdown, unitName: string, sessionId: string) => {
    setFinishedBills((prev) => (prev.some((f) => f.bill.order.id === bill.order.id) ? prev : [...prev, { bill, unitName, sessionId }]));
    setExpandedFinishedOrderId((cur) => {
      if (cur) return cur;
      setPayAmount(bill.balanceDue);
      setCheckoutDiscount(0);
      setCheckoutTax(false);
      setCheckoutVoucherCode("");
      setVoucherMsg("");
      setPayMethod("cash");
      setSplitMode(false);
      setSplitRows([]);
      return bill.order.id;
    });
  };

  /**
   * Sumber kebenaran untuk kartu "Sesi Selesai": order rental yang masih TERBUKA (belum dibayar) dan
   * sesinya sudah selesai dalam 12 jam terakhir. Menangkap semua kasus — sesi diakhiri otomatis oleh
   * server, halaman Rental sempat ditutup/pindah ke Kasir, atau diakhiri dari perangkat lain. Kartu yang
   * ditutup kasir ("bayar nanti di POS") diingat di perangkat ini supaya tidak muncul lagi.
   */
  const lastRestoreRef = useRef(0);
  const restoreFinishedBills = async () => {
    // Cukup tiap ±20 dtk (load() berjalan tiap 8 dtk).
    if (!throttleElapsed(lastRestoreRef, 20_000)) return;
    const open = await fetchJsonArray<UnpaidRentalOrder>("/api/orders?status=open");
    const dismissed = readDismissedBills();
    for (const o of open) {
      if (!o.rentalSessionId || !o.rentalEndedAt || !endedWithinHours(o.rentalEndedAt, 12)) continue;
      if (dismissed.has(o.id) || restoringBillsRef.current.has(o.id)) continue;
      restoringBillsRef.current.add(o.id);
      const bill = await fetchJsonObject<BillBreakdown>(`/api/orders/${o.id}/bill`);
      if (!bill || bill.balanceDue <= 0.5) continue;
      stoppedHereRef.current.add(o.rentalSessionId);
      addFinishedBill(bill, o.rentalUnitName ?? "Unit", o.rentalSessionId);
    }
  };

  /** Dari "Belum dibayar" di Riwayat Transaksi: buka kartu pembayaran untuk bill itu. */
  const openUnpaidBill = async (o: { id: string; rentalSessionId: string; rentalUnitName?: string | null }) => {
    const bill = await fetchJsonObject<BillBreakdown>(`/api/orders/${o.id}/bill`);
    if (!bill) return showAlert(t("rental.recent.billNotFound", "Bill tidak ditemukan atau sudah lunas."));
    stoppedHereRef.current.add(o.rentalSessionId);
    addFinishedBill(bill, o.rentalUnitName ?? "Unit", o.rentalSessionId);
    setExpandedFinishedOrderId(bill.order.id);
    setPayAmount(bill.balanceDue);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /** Rincian transaksi yang sudah lunas (item, pembayaran) tanpa meninggalkan halaman Rental. */
  const openRecentDetail = async (o: { id: string; rentalSessionId?: string | null; createdAt: string }) => {
    const bill = await fetchJsonObject<BillBreakdown>(`/api/orders/${o.id}/bill`);
    if (!bill) return showAlert(t("rental.recent.billNotFound", "Bill tidak ditemukan atau sudah lunas."));
    setRecentDetail({ bill, title: `${o.rentalSessionId ? t("rental.rentalLabel", "Rental") : t("rental.posLabel", "POS")} · #${o.id.slice(0, 8)}` });
  };

  /** Bill sesi yang diakhiri di tempat lain (scheduler server / auto-stop yang kalah cepat). */
  const showBillForStoppedSession = async (sessionId: string, rentalUnitId: string, unitRows: RentalUnit[] = units) => {
    const bill = await fetchJsonObject<BillBreakdown>(`/api/rental-sessions/${sessionId}/bill`);
    if (!bill || bill.balanceDue <= 0.5) return;
    addFinishedBill(bill, unitRows.find((u) => u.id === rentalUnitId)?.name ?? "Unit", sessionId);
  };

  const finalizeSession = async (sessionId: string) => {
    stoppedHereRef.current.add(sessionId);
    const session = sessions.find((s) => s.id === sessionId);
    let res: Response;
    try {
      res = await fetch(`/api/rental-sessions/${sessionId}/stop`, { method: "POST" });
    } catch (err) {
      // Koneksi terputus saat menunggu (mis. TV lambat dimatikan): biarkan polling memastikan statusnya.
      stoppedHereRef.current.delete(sessionId);
      stopAttemptedRef.current.add(sessionId);
      load();
      throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // Sesi sudah diakhiri lebih dulu (scheduler server menang balapan) — bill-nya tetap harus muncul.
      if (typeof data.error === "string" && data.error.startsWith("Sesi sudah selesai")) {
        await showBillForStoppedSession(sessionId, session?.rentalUnitId ?? "");
        load();
        return;
      }
      stoppedHereRef.current.delete(sessionId);
      stopAttemptedRef.current.add(sessionId);
      load();
      throw new Error(data.error ?? "stop failed");
    }
    const bill = await fetchJsonObject<BillBreakdown>(`/api/orders/${data.order.id}/bill`);
    if (bill) {
      const unitName = session ? units.find((u) => u.id === session.rentalUnitId)?.name ?? "Unit" : "Unit";
      addFinishedBill(bill, unitName, sessionId);
    }
    // Session/bill finalize fine either way — this only flags that the TV/console itself may not
    // have powered off (unit not linked to a device, or the off-command failed). Fires from both
    // the manual Stop button and the client-side/server-side auto-stop sweeps, so it's the same
    // heads-up regardless of who/what triggered the stop.
    if (data.deviceWarning) showAlert(data.deviceWarning);
    load();
  };

  /** Switches which collapsed finished-bill card is open for payment, resetting the shared
   * payment-form fields (discount/tax/voucher/amount/method) to match the one just opened. */
  const openFinishedBillPayment = (entry: { bill: BillBreakdown; unitName: string; sessionId: string }) => {
    setExpandedFinishedOrderId(entry.bill.order.id);
    setSplitMode(false);
    setSplitRows([]);
    setPayAmount(entry.bill.balanceDue);
    setCheckoutDiscount(0);
    setCheckoutTax(false);
    setCheckoutVoucherCode("");
    setVoucherMsg("");
    setPayMethod("cash");
  };

  /** Writes back a refreshed bill for one specific order (voucher applied, partial payment
   * landed, etc.), or removes it entirely from the list when bill is null (fully paid, or
   * dismissed via "Tutup" to collect payment later at POS). */
  const updateFinishedBillEntry = (orderId: string, bill: BillBreakdown | null) => {
    if (bill === null) {
      setFinishedBills((prev) => prev.filter((f) => f.bill.order.id !== orderId));
      setExpandedFinishedOrderId((cur) => (cur === orderId ? null : cur));
    } else {
      setFinishedBills((prev) => prev.map((f) => (f.bill.order.id === orderId ? { ...f, bill } : f)));
    }
  };

  const start = async (unitId: string) => {
    if (startingSession) return; // already in flight — ignore a double-click/impatient retry
    // Unit hasil pendaftaran bertarif Rp0 sampai pemilik mengaturnya. Tanpa paket promo, sesi di unit
    // itu akan tertagih Rp0 — tanyakan dulu, jangan diam-diam.
    const unit = units.find((u) => u.id === unitId);
    if (unit && !(unit.hourlyRate > 0) && !selectedPromoId) {
      const go = await showConfirm(
        t("setup.rates.zeroStartConfirm", "Tarif {unit} masih Rp0, jadi sesi ini akan tertagih Rp0. Tetap mulai? (Atur tarif lewat tombol \"Atur Tarif Semua Unit\".)").replace("{unit}", unit.name)
      );
      if (!go) return;
    }
    // Mitigasi: TV unit ini tidak terhubung → layar game tidak akan terbuka otomatis.
    const conn = tvConn.get(unitId);
    if (unit && conn && conn.state === "offline") {
      const go = await showConfirm(
        t("tvConn.startOfflineConfirm", "TV unit {unit} sedang OFFLINE (terakhir terhubung {n} menit lalu). Sesi tetap tercatat dan tertagih, tapi layar game TIDAK akan terbuka otomatis. Pakai panel kasir di TV (OK → PIN) atau periksa WiFi/daya TV. Tetap mulai?")
          .replace("{unit}", unit.name)
          .replace("{n}", String(conn.minutes ?? 0))
      );
      if (!go) return;
    }
    setStartingSession(true);
    try {
      await doStart(unitId);
    } finally {
      setStartingSession(false);
    }
  };

  const doStart = async (unitId: string) => {
    const res = await fetch("/api/rental-sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rentalUnitId: unitId,
        customerId: selectedCustomerId || undefined,
        customerName: customerName || undefined,
        gameName: gameName || undefined,
        staffUserId,
        plannedMinutes: plannedMinutes ? Number(plannedMinutes) : undefined,
        // Promo package takes over billing (flat rate at stop time) — see startRentalSession,
        // which also overrides plannedMinutes from promo.durationMinutes server-side.
        promoId: selectedPromoId || undefined,
        useTimeCreditMinutes: useCreditMinutes > 0 && !selectedPromoId ? useCreditMinutes : undefined,
        prepay: collectPrepay && prepayAmount > 0 ? { amount: prepayAmount, method: prepayMethod } : undefined,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      showAlert(err.error);
      return;
    }
    const data = await res.json();
    if (data.prepayment) {
      if (data.prepayment.status === "success") {
        await showAlert(
          t("rental.dpReceivedToast", "DP {amount} ({method}) diterima.")
            .replace("{amount}", rupiah(prepayAmount))
            .replace("{method}", methodLabel(prepayMethod))
        );
      } else {
        // qris (or any async gateway) — show the QR right away so the cashier can hand it to
        // the customer, same "Tandai Diterima" pattern as end-of-session checkout.
        setPendingPrepay({ paymentId: data.prepayment.id, qrImageUrl: data.prepayment.qrImageUrl ?? null, amount: prepayAmount, method: prepayMethod });
      }
    }
    // Session itself always starts fine even if the TV/console failed to turn on (unit not linked
    // to a device, or the device command itself failed) — surface that as a non-blocking heads-up
    // rather than the cashier only discovering it later when the customer says the TV is off.
    // Awaited after the prepayment dialog (if any) since showAlert only shows one dialog at a time.
    if (data.deviceWarning) {
      await showAlert(data.deviceWarning);
    }
    setCustomerName("");
    setGameName("");
    setPlannedMinutes("");
    setSelectedPromoId(null);
    setUseCreditMinutes(0);
    setSelectedCustomerId(null);
    setCustomerQuery("");
    setActiveUnitId(null);
    setCollectPrepay(false);
    setPrepayAmount(0);
    setPrepayMethod("cash");
    load();
  };

  const confirmPendingPrepay = async () => {
    if (!pendingPrepay) return;
    // confirm-deposit, not confirm-cash — a DP mustn't trigger settlement
    // (journal posting / "paid" status) against the session's still-estimated
    // total. See confirmDeposit() in lib/payments/index.ts.
    const ok = await confirmPaymentReceived(pendingPrepay.paymentId, pendingPrepay.method, {
      kind: "deposit",
      methodLabel: methodLabel(pendingPrepay.method),
      amountLabel: rupiah(pendingPrepay.amount),
    });
    if (!ok) return;
    setPendingPrepay(null);
    load();
  };

  const stop = async (sessionId: string) => {
    if (stoppingSessionIds.has(sessionId)) return; // already in flight — ignore the extra click
    setStoppingSessionIds((prev) => new Set(prev).add(sessionId));
    try {
      await finalizeSession(sessionId);
    } catch (err: unknown) {
      showAlert(describeError(err) || t("rental.stopSessionFailed", "Gagal menghentikan sesi."));
    } finally {
      setStoppingSessionIds((prev) => {
        const next = new Set(prev);
        next.delete(sessionId);
        return next;
      });
    }
  };

  // "Jeda semua" saat listrik padam (lib/rental/bulk-pause.ts): waktu sesi di server tetap berjalan
  // selama mati lampu, jadi semua sesi dijeda sekaligus dengan satu cap waktu, lalu dilanjutkan
  // bersama-sama — dari perangkat mana pun — saat listrik kembali.
  // Diingat PER OUTLET: pemilik dengan beberapa cabang di browser yang sama tidak boleh melihat
  // banner "Lanjutkan semua" milik cabang lain. Datanya sendiri selalu dari server per outlet aktif.
  const BULK_KEY = `nexbill.rental.bulkPauseAt.${outletId ?? "none"}`;
  const [bulkStamp, setBulkStamp] = useState<string | null>(null);
  useEffect(() => {
    if (!outletId) return;
    try {
      setBulkStamp(window.localStorage.getItem(`nexbill.rental.bulkPauseAt.${outletId}`));
    } catch {
      /* storage diblokir */
    }
  }, [outletId]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const runningCount = sessions.filter((x) => x.status === "running").length;
  const bulkGroup = latestBulkPauseGroup(sessions, bulkStamp);

  const pauseAll = async () => {
    const ok = await showConfirm(
      t("rental.bulk.confirm", "Jeda SEMUA sesi yang sedang berjalan ({n} sesi)? Pakai saat listrik padam supaya pelanggan tidak tertagih waktu yang tidak dipakai. Tekan \"Lanjutkan semua\" saat listrik kembali.").replace("{n}", String(runningCount))
    );
    if (!ok) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/rental-sessions/pause-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pause" }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      try {
        window.localStorage.setItem(BULK_KEY, data.pausedAt);
      } catch {
        /* storage diblokir */
      }
      setBulkStamp(data.pausedAt);
      showAlert(t("rental.bulk.done", "{n} sesi dijeda. Saat listrik kembali, tekan \"Lanjutkan semua\".").replace("{n}", String(data.count ?? 0)));
      load();
    } finally {
      setBulkBusy(false);
    }
  };

  const resumeAll = async (pausedAt: string) => {
    setBulkBusy(true);
    try {
      const res = await fetch("/api/rental-sessions/pause-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resume", pausedAt }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(data.error ?? res.statusText);
      try {
        window.localStorage.removeItem(BULK_KEY);
      } catch {
        /* storage diblokir */
      }
      setBulkStamp(null);
      load();
    } finally {
      setBulkBusy(false);
    }
  };

  const pause = async (sessionId: string) => {
    await fetch(`/api/rental-sessions/${sessionId}/pause`, { method: "POST" });
    load();
  };

  const resume = async (sessionId: string) => {
    await fetch(`/api/rental-sessions/${sessionId}/resume`, { method: "POST" });
    load();
  };

  const extend = async (sessionId: string, minutes: number) => {
    await fetch(`/api/rental-sessions/${sessionId}/extend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ additionalMinutes: minutes }),
    });
    setExtendSessionFor(null);
    load();
  };

  const toggleDevice = async (unit: RentalUnit, on: boolean) => {
    if (!unit.deviceId) return showAlert(t("rental.unitNotLinkedDevice", "Unit ini belum terhubung ke smart plug. Atur di halaman Kontrol Perangkat."));
    await fetch(`/api/devices/${unit.deviceId}/toggle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ on }),
    });
  };

  const startNewUnit = () => {
    setUnitForm({ name: "", consoleType: "ps4", tvType: "smart_tv", hourlyRate: 0, note: "", maintenanceThresholdHours: null });
    setEditingUnitId(null);
    setAddingUnit(true);
  };

  const startEditUnit = (unit: RentalUnit) => {
    setUnitForm({ name: unit.name, consoleType: unit.consoleType, tvType: unit.tvType, hourlyRate: unit.hourlyRate, note: "", maintenanceThresholdHours: unit.maintenanceThresholdHours ?? null });
    setEditingUnitId(unit.id);
    setAddingUnit(false);
  };

  const cancelUnitForm = () => {
    setEditingUnitId(null);
    setAddingUnit(false);
  };

  const saveUnit = async () => {
    if (!unitForm.name.trim()) return showAlert(t("rental.unitNameRequired", "Nama unit wajib diisi."));
    if (editingUnitId) {
      const res = await fetch(`/api/rental-units/${editingUnitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(unitForm),
      });
      if (!res.ok) return showAlert((await res.json()).error);
    } else {
      if (!outletId) return;
      const res = await fetch("/api/rental-units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...unitForm, outletId }),
      });
      if (!res.ok) return showAlert((await res.json()).error);
    }
    cancelUnitForm();
    load();
  };

  const archiveUnit = async (unit: RentalUnit) => {
    if (
      !(await showConfirm(
        t("rental.confirmDeactivateUnit", "Nonaktifkan {unit}? Unit tidak akan tampil di grid rental, tapi riwayat sesinya tetap tersimpan.").replace("{unit}", unit.name)
      ))
    )
      return;
    const res = await fetch(`/api/rental-units/${unit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    if (!res.ok) return showAlert((await res.json()).error);
    load();
  };

  const reactivateUnit = async (unit: RentalUnit) => {
    await fetch(`/api/rental-units/${unit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: true }),
    });
    load();
  };

  /**
   * "Set Maintenance" now deep-links into the real Maintenance ticket workflow
   * (/dashboard/maintenance?rentalUnitId=...) instead of just flipping unit.status locally — that
   * page auto-opens a new ticket pre-filled with this unit's linked Fixed Asset (if one exists).
   * Creating the ticket is what actually puts the unit into "maintenance" (see
   * syncAssetMaintenanceStatus() in lib/accounting/asset.ts), and marking the ticket "Selesai" is
   * what automatically flips it back to "available" — no separate manual step on this page for
   * that direction anymore. "Selesai Maintenance" (the reverse direction, unit already under
   * maintenance) is kept as a local, manual toggle — a deliberate escape hatch for units with no
   * linked asset/ticket (nothing for the ticket workflow to sync from in that case) or for
   * clearing a stuck flag without hunting down its ticket.
   */
  const toggleMaintenance = async (unit: RentalUnit) => {
    const goingUnderMaintenance = unit.status !== "maintenance";
    if (goingUnderMaintenance) {
      router.push(`/dashboard/maintenance?rentalUnitId=${unit.id}`);
      return;
    }
    const res = await fetch(`/api/rental-units/${unit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "available" }),
    });
    if (!res.ok) return showAlert((await res.json()).error);
    load();
  };

  /** Resets a unit's predictive-maintenance counter after staff have physically serviced it (see lib/rental/maintenance.ts). */
  const markServiced = async (unit: RentalUnit) => {
    if (
      !(await showConfirm(
        t("rental.confirmMarkServiced", "Tandai {unit} sudah diservis? Penghitung jam pemakaian sejak servis terakhir akan direset ke 0.").replace("{unit}", unit.name)
      ))
    )
      return;
    const res = await fetch(`/api/rental-units/${unit.id}/mark-serviced`, { method: "POST" });
    if (!res.ok) return showAlert((await res.json()).error);
    load();
  };

  const transferUnit = async (sessionId: string, newRentalUnitId: string) => {
    const res = await fetch(`/api/rental-sessions/${sessionId}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newRentalUnitId, staffUserId }),
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.error);
    setTransferUnitFor(null);
    if (data.deviceWarning) showAlert(data.deviceWarning);
    load();
  };

  const openFnbPanel = (sessionId: string) => {
    setFnbCart({});
    setFnbSessionId(fnbSessionId === sessionId ? null : sessionId);
  };

  const addFnbToBill = async (session: RentalSession) => {
    const items = Object.entries(fnbCart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, qty]) => {
        const p = products.find((x) => x.id === productId)!;
        return { productId, description: p.name, qty, unitPrice: p.price };
      });
    if (items.length === 0) return;
    if (!outletId) return;
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outletId, rentalSessionId: session.id, staffUserId, items }),
    });
    if (!res.ok) {
      const err = await res.json();
      return showAlert(err.error);
    }
    // Deliberately does NOT close the panel (no setFnbSessionId(null)) — staff often add F&B in
    // several rounds during one visit (drinks now, snacks later), and closing it after every
    // single "Tambah ke Bill" click meant re-opening the menu from scratch each time with no
    // trace of what was already ordered. Only the qty steppers reset to 0, ready for the next
    // round; the itemized list below them (sourced from bill.items, refreshed by load() here)
    // is what keeps showing everything ordered so far for this session.
    setFnbCart({});
    load();
  };

  const openAccessoryPanel = (sessionId: string) => {
    setAccessoryForm({ name: ACCESSORY_PRESETS[0].name, qty: 1, ratePerHour: ACCESSORY_PRESETS[0].ratePerHour });
    setAccessorySessionId(accessorySessionId === sessionId ? null : sessionId);
  };

  const addAccessory = async (sessionId: string) => {
    if (!accessoryForm.name.trim() || accessoryForm.qty <= 0 || accessoryForm.ratePerHour < 0) return;
    const res = await fetch(`/api/rental-sessions/${sessionId}/accessories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...accessoryForm, staffUserId }),
    });
    if (!res.ok) return showAlert((await res.json()).error);
    setAccessorySessionId(null);
    load();
  };

  const returnAccessory = async (accessoryId: string) => {
    const res = await fetch(`/api/session-accessories/${accessoryId}/remove`, { method: "POST" });
    if (!res.ok) return showAlert((await res.json()).error);
    load();
  };

  /** Payment methods with a live online gateway behind them settle asynchronously via webhook (see
   * /api/payments/webhook/*) — they're never auto-confirmed from this panel. Everything else
   * (cash, transfer, card, QRIS/DANA/GoPay, and any custom method an owner adds via the Pembayaran
   * page) has no webhook behind it — resolveGateway() in lib/payments falls back to the same
   * staff-confirmed "manual" gateway cash already used, so the kasir confirms receipt on the spot
   * for all of those, exactly like cash always worked.
   *
   * QRIS/DANA/GoPay left this set on 2026-09-16: they used to route through the Fastpay H2H
   * adapter, which was deleted because NEXBILL holds no Fastpay merchant account — and a customer
   * paying an outlet should settle into the OUTLET's own QRIS/e-wallet account anyway, which is
   * exactly what the staff-confirmed flow expresses. */
  const ASYNC_GATEWAY_METHODS = new Set(["bukupay"]);

  /**
   * Supports split payment across ANY combination/order of methods — cash then QRIS, QRIS then
   * cash, cash + transfer + card, etc. Pay less than the full total, keep the card open showing
   * the remaining balance (and anything still awaiting gateway confirmation), then settle the
   * rest with a different method. Previously only the cash branch re-checked balanceDue before
   * deciding whether to close the panel; any other method unconditionally closed it after a
   * single leg, which broke "QRIS sebagian dulu, cash sisanya" style splits. Both paths now share
   * the same refresh-then-decide logic below.
   */
  /** Applies a voucher/loyalty-reward code (e.g. a "diskon main" reward minted by redeeming
   * loyalty points — see lib/membership/rewards.ts) immediately, before payment — same endpoint
   * the discount/tax inputs use, reusing the exact validation + consume flow already built for
   * POS checkout (see lib/pos/vouchers.ts). Only allowed pre-payment, same as discount/tax. */
  const applyVoucher = async () => {
    if (!activeFinishedBill || !checkoutVoucherCode.trim()) return;
    const orderId = activeFinishedBill.order.id;
    const res = await fetch(`/api/orders/${orderId}/checkout-options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voucherCode: checkoutVoucherCode.trim() }),
    });
    const data = await res.json();
    if (!res.ok) { setVoucherMsg(data.error); return; }
    setVoucherMsg(t("rental.voucherApplied", "Kode diterapkan."));
    setCheckoutVoucherCode("");
    const refreshed = await fetchJsonObject<BillBreakdown>(`/api/orders/${orderId}/bill`);
    if (refreshed) { updateFinishedBillEntry(orderId, refreshed); setPayAmount(refreshed.balanceDue); }
  };

  /** Satu kali bayar (satu metode). Tunai langsung dikonfirmasi; metode lain menunggu "Tandai Diterima". */
  const payOneLeg = async (orderId: string, method: string, amount: number): Promise<boolean> => {
    const res = await fetch(`/api/orders/${orderId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method, amount }),
    });
    const payment = await res.json();
    if (!res.ok) {
      await showAlert(payment.error);
      return false;
    }
    if (method === "cash" && !ASYNC_GATEWAY_METHODS.has(method)) {
      await fetch(`/api/payments/${payment.id}/confirm-cash`, { method: "POST" });
    }
    return true;
  };

  /** Split eksplisit: semua baris dibayar berurutan, lalu bill disegarkan sekali. */
  const paySplitOrder = async () => {
    if (!activeFinishedBill || payBusy) return;
    const rows = splitRows.filter((r) => r.amount > 0);
    const allocated = rows.reduce((sum, r) => sum + r.amount, 0);
    if (rows.length === 0 || allocated > activeFinishedBill.balanceDue + 0.5) {
      return showAlert(t("rental.split.mismatch", "Jumlah pembagian tidak boleh melebihi sisa tagihan."));
    }
    setPayBusy(true);
    try {
      const orderId = activeFinishedBill.order.id;
      if (activeFinishedBill.paidTotal === 0 && (checkoutDiscount > 0 || checkoutTax)) {
        await fetch(`/api/orders/${orderId}/checkout-options`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ discount: checkoutDiscount, applyTax: checkoutTax }),
        });
      }
      for (const r of rows) {
        if (!(await payOneLeg(orderId, r.method, r.amount))) break;
      }
      const refreshed = await fetchJsonObject<BillBreakdown>(`/api/orders/${orderId}/bill`);
      setSplitMode(false);
      setSplitRows([]);
      // Lunas = selesai, walau ada sisa "menunggu konfirmasi" (server sudah membatalkannya otomatis).
      if (!refreshed || refreshed.balanceDue <= 0.5) {
        updateFinishedBillEntry(orderId, null);
        load();
      } else {
        updateFinishedBillEntry(orderId, refreshed);
        setPayAmount(refreshed.balanceDue);
      }
    } finally {
      setPayBusy(false);
    }
  };

  const payFinishedOrder = async () => {
    if (!activeFinishedBill || payBusy) return; // guards against a double/triple-tap firing this
    // more than once before the first click's request even lands — the backend now also closes
    // this race server-side (see the advisory-lock comment on initiatePayment in
    // lib/payments/index.ts), but disabling the button here avoids the confusing "did that even
    // register?" UX that made a cashier tap it again in the first place.
    setPayBusy(true);
    try {
      const orderId = activeFinishedBill.order.id;

      // Discount/tax only apply once, before any payment has landed — resending them on a
      // second split-payment round would re-negotiate the bill mid-settlement.
      if (activeFinishedBill.paidTotal === 0 && (checkoutDiscount > 0 || checkoutTax)) {
        await fetch(`/api/orders/${orderId}/checkout-options`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ discount: checkoutDiscount, applyTax: checkoutTax }),
        });
      }

      const res = await fetch(`/api/orders/${orderId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: payMethod, amount: payAmount }),
      });
      const payment = await res.json();
      if (!res.ok) return showAlert(payment.error);

      // Every payment starts "pending" regardless of method (see cash/manual/fastpay adapters) —
      // only flip it to "success" here ourselves for the staff-confirmed methods; gateway-backed
      // methods wait for their webhook (or the manual "Tandai Diterima" override below, e.g. mock mode).
      // Only CASH is confirmed on the spot. QRIS/transfer/e-wallet used to be auto-marked received
      // too, with nothing checked — now they wait in "Menunggu konfirmasi" (with the outlet's
      // QRIS/rekening shown) until the kasir confirms with the payment reference.
      if (payMethod === "cash" && !ASYNC_GATEWAY_METHODS.has(payMethod)) {
        await fetch(`/api/payments/${payment.id}/confirm-cash`, { method: "POST" });
      }

      const refreshed = await fetchJsonObject<BillBreakdown>(`/api/orders/${orderId}/bill`);
      if (!refreshed || refreshed.balanceDue <= 0.5) {
        updateFinishedBillEntry(orderId, null);
        load();
      } else {
        updateFinishedBillEntry(orderId, refreshed);
        setPayAmount(refreshed.balanceDue);
      }
    } finally {
      setPayBusy(false);
    }
  };

  /** Manual override for a payment still "pending" (a QRIS/gateway leg whose webhook hasn't
   * landed yet, or mock mode with no gateway configured) — lets the kasir confirm it was actually
   * received without leaving this panel. Reuses the same confirm-cash endpoint the cash flow
   * uses; despite the name it just flips any payment id to "success", no method check server-side. */
  const confirmPendingPayment = async (paymentId: string, paymentMethod: string, amount: number) => {
    const orderId = activeFinishedBill?.order.id;
    if (!orderId) return;
    await confirmPaymentReceived(paymentId, paymentMethod, { methodLabel: methodLabel(paymentMethod), amountLabel: rupiah(amount) });
    // Disegarkan juga bila konfirmasi ditolak (mis. bill sudah lunas lewat metode lain dan pembayaran
    // tertunda ini dibatalkan server) — kartu langsung menampilkan keadaan sebenarnya.
    const refreshed = await fetchJsonObject<BillBreakdown>(`/api/orders/${orderId}/bill`);
    if (!refreshed || refreshed.balanceDue <= 0.5) {
      updateFinishedBillEntry(orderId, null);
      load();
    } else {
      updateFinishedBillEntry(orderId, refreshed);
      setPayAmount(refreshed.balanceDue);
    }
  };

  const activeUnits = sortUnitsForDisplay(units.filter((u) => u.isActive !== false));
  const availableUnits = activeUnits.filter((u) => u.status === "available");
  const selectedUnit = activeUnitId ? activeUnits.find((u) => u.id === activeUnitId) : null;
  // Packages from /dashboard/promo that apply to the selected station: active, type
  // "rental_package", and scoped to this console type (or "any" = every console).
  const unitPackages = selectedUnit
    ? promos.filter((p) => {
        if (!p.isActive || p.type !== "rental_package" || !p.durationMinutes) return false;
        const scope = p.consoleType ?? "any";
        return scope === "any" || scope === selectedUnit.consoleType;
      })
    : [];
  // Best-effort estimate to prefill "Bayar Dimuka" — package price if one's picked, else
  // planned-hours x hourly rate, else 0 (cashier can always type a custom DP amount instead).
  const suggestedPrepay = selectedPromoId
    ? unitPackages.find((p) => p.id === selectedPromoId)?.packagePrice ?? 0
    : plannedMinutes && selectedUnit
    ? Math.round((Number(plannedMinutes) / 60) * selectedUnit.hourlyRate)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="gm-display text-2xl sm:text-3xl font-bold leading-tight">
            <span className="text-neutral-200">{t("rental.pageTitle", "PUSAT KONTROL BILLING RENTAL")}</span>
            <br />
            <NexbillLogo height={26} className="mt-2" />
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            {t(
              "rental.pageSubtitle",
              "Satu bill per sesi: tambah F&B kapan saja selama bermain, timer & biaya rental otomatis, semua tergabung di satu invoice saat selesai."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <LiveClock lang={lang} />
          <NotificationVolumeControl onPreview={() => playAlertBeep()} />
          {runningCount > 0 && (
            <Button variant="secondary" className="flex items-center gap-2 text-xs" onClick={pauseAll} disabled={bulkBusy}>
              <Pause size={14} /> {t("rental.bulk.pauseAll", "Jeda semua (mati lampu)")}
            </Button>
          )}
          {canEditRates && (
            <Button variant="secondary" className="flex items-center gap-2 text-xs" onClick={() => setShowRateEditor((v) => !v)}>
              {t("setup.rates.openButton", "Atur Tarif Semua Unit")}
            </Button>
          )}
          <Button variant="secondary" className="flex items-center gap-2 text-xs" onClick={() => setShowUnitManager((v) => !v)}>
            <Settings size={14} /> {showUnitManager ? t("rental.toggleCloseUnitManager", "Tutup Kelola Unit") : t("rental.toggleOpenUnitManager", "Kelola Unit")}
          </Button>
        </div>
      </div>

      <PageGuide page="rental" title={t("nav.rental", "Rental PS")} />

      <TvWatchCard />

      {bulkGroup && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <span className="flex-1 min-w-[220px]">
            {t("rental.bulk.banner", "{n} sesi dijeda bersamaan sejak {time} (mis. listrik padam). Waktu pelanggan tidak berjalan selama dijeda.")
              .replace("{n}", String(bulkGroup.sessionIds.length))
              .replace("{time}", new Date(bulkGroup.pausedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}
          </span>
          <Button className="text-xs" onClick={() => resumeAll(bulkGroup.pausedAt)} disabled={bulkBusy}>
            <span className="inline-flex items-center gap-1.5"><PlayCircle size={14} /> {t("rental.bulk.resumeAll", "Lanjutkan semua")}</span>
          </Button>
        </div>
      )}

      {(() => {
        const zero = units.filter((u) => u.isActive !== false && !(u.hourlyRate > 0));
        if (zero.length === 0 || showRateEditor) return null;
        return (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            <span className="flex-1 min-w-[220px]">
              {t("setup.rates.zeroBanner", "{n} unit tarifnya masih Rp0 — sesi di unit ini akan tertagih Rp0.").replace("{n}", String(zero.length))}
            </span>
            {canEditRates ? (
              <Button className="text-xs" onClick={() => setShowRateEditor(true)}>{t("setup.rates.fixNow", "Atur tarif sekarang")}</Button>
            ) : (
              <span className="text-xs text-amber-200/80">{t("setup.rates.askOwner", "Minta pemilik atau manajer mengatur tarifnya.")}</span>
            )}
          </div>
        );
      })()}
      {showRateEditor && canEditRates && (
        <QuickRateEditor units={units} consoleTypes={CONSOLE_TYPES} onClose={() => setShowRateEditor(false)} onSaved={() => load()} />
      )}

      {/* Permintaan dari HP pelanggan lewat QR bilik — berbunyi saat ada yang baru. */}
      <UnitRequestsPanel onNewRequest={() => playAlertBeep()} onHandled={() => load()} money={rupiah} />
      {qrUnit && <UnitQrModal unit={qrUnit} onClose={() => setQrUnit(null)} />}

      {showUnitManager && (
        <Card className="space-y-3">
          <h2 className="gm-heading font-semibold">{t("rental.manageUnitsHeading", "Kelola Unit PS")}</h2>
          <div className="space-y-2">
            {units.map((unit) => (
              <div key={unit.id} className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${unit.isActive === false ? "border-white/5 opacity-50" : unit.status === "maintenance" ? "border-amber-500/30" : "border-white/10"}`}>
                <div>
                  <span className="font-medium">{unit.name}</span>
                  <span className="text-xs text-neutral-500 ml-2 uppercase">{unit.consoleType} · {unit.tvType.replace("_", " ")} · {rupiah(unit.hourlyRate)}{t("rental.perHourSuffix", "/jam")}</span>
                  {unit.isActive === false && <span className="text-xs text-rose-400 ml-2">{t("rental.inactiveTag", "(nonaktif)")}</span>}
                  {unit.isActive !== false && unit.status === "maintenance" && <span className="text-xs text-amber-400 ml-2">{t("rental.maintenanceHiddenTag", "(maintenance — disembunyikan dari booking online)")}</span>}
                  {unit.isActive !== false && unit.maintenance?.isDue && (
                    <span className={`text-xs ml-2 inline-flex items-center gap-1 ${unit.maintenance.overdueHours > 0 ? "text-rose-400" : "text-amber-400"}`}>
                      <Wrench size={11} />
                      {t("rental.maintenanceDueTag", "Butuh servis — {hours} jam pakai (ambang {threshold} jam)")
                        .replace("{hours}", String(unit.maintenance.hoursSinceService))
                        .replace("{threshold}", String(unit.maintenance.thresholdHours))}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 sm:gap-2">
                  {unit.isActive === false ? (
                    <Button variant="ghost" className="text-xs flex items-center gap-1" onClick={() => reactivateUnit(unit)}>
                      <RotateCcw size={12} /> {t("rental.activateUnit", "Aktifkan")}
                    </Button>
                  ) : (
                    <>
                      <Button variant="ghost" className="text-xs flex items-center gap-1" onClick={() => startEditUnit(unit)}>
                        <Pencil size={12} /> {t("rental.editUnit", "Edit")}
                      </Button>
                      <Button variant="ghost" className="text-xs flex items-center gap-1 text-cyan-300" onClick={() => setQrUnit({ id: unit.id, name: unit.name })}>
                        <QrCode size={12} /> {t("unitQr.button", "QR Pelanggan")}
                      </Button>
                      {unit.maintenance?.isDue && (
                        <Button variant="ghost" className="text-xs flex items-center gap-1 text-emerald-400" onClick={() => markServiced(unit)}>
                          <BadgeCheck size={12} /> {t("rental.markServiced", "Tandai Sudah Diservis")}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        className={`text-xs flex items-center gap-1 ${unit.status === "maintenance" ? "text-emerald-400" : "text-amber-400"}`}
                        disabled={unit.status === "occupied"}
                        title={unit.status === "occupied" ? t("rental.stopSessionFirstTooltip", "Hentikan sesi dulu sebelum menandai maintenance") : undefined}
                        onClick={() => toggleMaintenance(unit)}
                      >
                        <Wrench size={12} /> {unit.status === "maintenance" ? t("rental.finishMaintenance", "Selesai Maintenance") : t("rental.setMaintenance", "Set Maintenance")}
                      </Button>
                      {canManageUnits && (
                        <Button variant="ghost" className="text-xs flex items-center gap-1 text-rose-400" onClick={() => archiveUnit(unit)}>
                          <Archive size={12} /> {t("rental.deactivateUnit", "Nonaktifkan")}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {(editingUnitId || addingUnit) ? (
            <div className="rounded-lg border border-white/10 p-3 space-y-2">
              <div className="text-xs text-neutral-500">{editingUnitId ? t("rental.editUnitFormTitle", "Edit unit") : t("rental.addUnitFormTitle", "Tambah unit baru")}</div>
              <input className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" placeholder={t("rental.unitNamePlaceholder", "Nama unit (mis. Bilik 4)")}
                value={unitForm.name} onChange={(e) => setUnitForm((f) => ({ ...f, name: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <select className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" value={unitForm.consoleType}
                  onChange={(e) => setUnitForm((f) => ({ ...f, consoleType: e.target.value }))}>
                  {CONSOLE_TYPES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <select className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" value={unitForm.tvType}
                  onChange={(e) => setUnitForm((f) => ({ ...f, tvType: e.target.value }))}>
                  {TV_TYPES.map((tv) => <option key={tv.value} value={tv.value}>{tv.label}</option>)}
                </select>
              </div>
              <input type="number" className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" placeholder={t("rental.hourlyRatePlaceholder", "Tarif per jam (Rp)")}
                value={unitForm.hourlyRate || ""} onChange={(e) => setUnitForm((f) => ({ ...f, hourlyRate: Number(e.target.value) }))} />
              {editingUnitId && (
                <div>
                  <input
                    type="number"
                    className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                    placeholder={t("rental.maintenanceThresholdPlaceholder", "Ambang servis (jam) — kosongkan untuk pakai default outlet")}
                    value={unitForm.maintenanceThresholdHours ?? ""}
                    onChange={(e) => setUnitForm((f) => ({ ...f, maintenanceThresholdHours: e.target.value === "" ? null : Number(e.target.value) }))}
                  />
                  <p className="text-[10px] text-neutral-600 mt-1">{t("rental.maintenanceThresholdHint", "Unit ini akan ditandai butuh servis setelah jam pakai sejak servis terakhir melewati ambang ini.")}</p>
                </div>
              )}
              <div className="flex gap-2">
                <Button onClick={saveUnit}>{t("rental.save", "Simpan")}</Button>
                <Button variant="ghost" onClick={cancelUnitForm}>{t("rental.cancel", "Batal")}</Button>
              </div>
            </div>
          ) : canManageUnits ? (
            <Button variant="secondary" className="flex items-center gap-2 text-xs" onClick={startNewUnit}>
              <Plus size={14} /> {t("rental.addUnit", "Tambah Unit")}
            </Button>
          ) : null}
        </Card>
      )}

      {/* Every session that just finished shows up here, stacked top-to-bottom — several units
          ending close together (auto-stop sweep or quick manual clicks) all get their own card,
          none get overwritten. Each is tagged with its unit/TV name; only one is expanded into
          the full payment form at a time, the rest sit collapsed as a summary until clicked. */}
      {finishedBills.map((entry) => {
        const bill = entry.bill;
        const isOpen = bill.order.id === expandedFinishedOrderId;
        if (!isOpen) {
          return (
            <div
              key={bill.order.id}
              role="button"
              tabIndex={0}
              onClick={() => openFinishedBillPayment(entry)}
              onKeyDown={(e) => { if (e.key === "Enter") openFinishedBillPayment(entry); }}
            >
              <Card className="border-emerald-400/40 shadow-[0_0_14px_rgba(52,211,153,0.12)] cursor-pointer hover:border-emerald-400/70 transition">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="gm-heading font-semibold text-sm flex items-center gap-2">
                      {t("rental.sessionFinishedPrefix", "Sesi Selesai — {unit}").replace("{unit}", entry.unitName)}
                      <Badge status="pending">{t("rental.billNumber", "Bill #{id}").replace("{id}", bill.order.id.slice(0, 8))}</Badge>
                    </div>
                    <div className="text-xs text-neutral-500 mt-0.5">{t("rental.remainingBillShort", "Sisa tagihan {amount}").replace("{amount}", rupiah(bill.balanceDue))}</div>
                  </div>
                  <Button className="text-xs">{t("rental.pay", "Bayar")}</Button>
                </div>
              </Card>
            </div>
          );
        }
        return (
          <Card key={bill.order.id} className="border-emerald-400/40 shadow-[0_0_20px_rgba(52,211,153,0.15)]">
            <h2 className="gm-heading font-semibold mb-2 flex items-center gap-2 flex-wrap">
              {t("rental.sessionFinishedPrefix", "Sesi Selesai — {unit}").replace("{unit}", entry.unitName)}
              <Badge status="pending">{t("rental.billNumber", "Bill #{id}").replace("{id}", bill.order.id.slice(0, 8))}</Badge>
              {finishedBills.length > 1 && (
                <span className="text-xs font-normal text-neutral-500">{t("rental.otherFinishedSessionsWaiting", "({n} sesi selesai menunggu)").replace("{n}", String(finishedBills.length))}</span>
              )}
            </h2>
            <SaveLeftoverCredit sessionId={entry.sessionId} />
            <div className="mb-3">
              <BillDetail bill={bill} formatMoney={rupiah} />
            </div>

            {bill.payments.filter((p) => p.status === "success").length > 0 && (
              <div className="rounded-lg bg-white/5 px-3 py-2 text-xs space-y-1 mb-3">
                <div className="text-neutral-500 mb-1">{t("rental.paymentsReceivedSplit", "Pembayaran diterima (split):")}</div>
                {bill.payments.filter((p) => p.status === "success").map((p) => (
                  <div key={p.id} className="flex justify-between"><span>{methodLabel(p.method)}</span><span>{rupiah(p.amount)}</span></div>
                ))}
                <div className="flex justify-between font-semibold pt-1 border-t border-white/10 text-amber-400">
                  <span>{t("rental.remainingBalance", "Sisa Tagihan")}</span><span>{rupiah(bill.balanceDue)}</span>
                </div>
              </div>
            )}

            {bill.payments.filter((p) => p.status === "pending").length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-400/20 px-3 py-2 text-xs space-y-2 mb-3">
                <div className="text-amber-300">{t("rental.awaitingConfirmation", "Menunggu konfirmasi:")}</div>
                {/* Tagihan tertunda kembar (metode & nominal sama, dari tombol Bayar yang ditekan berulang
                    sebelum perbaikan 2026-12-20) ditampilkan sekali — cukup konfirmasi satu; sisanya
                    dibatalkan otomatis begitu tagihan lunas. */}
                {uniquePendingPayments(bill.payments).map((p) => (
                  <div key={p.id} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span>{methodLabel(p.method)} — {rupiah(p.amount)}</span>
                      <Button variant="ghost" className="text-[11px] py-0.5" onClick={() => confirmPendingPayment(p.id, p.method, p.amount)}>
                        {t("rental.markReceived", "Tandai Diterima")}
                      </Button>
                    </div>
                    {p.qrImageUrl ? (
                      <img src={p.qrImageUrl} alt={t("rental.qrPaymentAlt", "QR pembayaran")} className="w-28 h-28 rounded-lg border border-white/10" />
                    ) : (
                      <PaymentInstructions method={findMethod(p.method)} amount={p.amount} compact />
                    )}
                  </div>
                ))}
              </div>
            )}

            {bill.paidTotal === 0 && (
              <div className="space-y-2 mb-2">
                <div className="flex flex-wrap gap-2 items-center">
                  <input type="number" className="w-32 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" placeholder={t("rental.discountPlaceholder", "Diskon (Rp)")}
                    value={checkoutDiscount || ""} onChange={(e) => setCheckoutDiscount(Number(e.target.value))} />
                  <label className="flex items-center gap-1 text-xs text-neutral-400">
                    <input type="checkbox" checked={checkoutTax} onChange={(e) => setCheckoutTax(e.target.checked)} /> {t("rental.taxLabel", "Pajak")}
                  </label>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <input className="w-40 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm uppercase" placeholder={t("rental.voucherPlaceholder", "Kode voucher/reward")}
                    value={checkoutVoucherCode} onChange={(e) => setCheckoutVoucherCode(e.target.value)} />
                  <Button className="text-xs" onClick={applyVoucher}>{t("rental.applyVoucher", "Terapkan")}</Button>
                  {voucherMsg && <span className="text-xs text-neutral-400">{voucherMsg}</span>}
                </div>
              </div>
            )}

            {splitMode ? (
              <div className="space-y-2 rounded-lg border border-cyan-400/20 bg-cyan-400/5 p-3">
                <div className="text-xs font-medium text-cyan-200">{t("rental.split.title", "Bagi pembayaran ke beberapa metode")}</div>
                {splitRows.map((r, i) => (
                  <div key={i} className="flex flex-wrap gap-2 items-center">
                    <input
                      type="number"
                      className="w-32 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                      placeholder={t("rental.payAmountPlaceholder", "Jumlah bayar")}
                      value={r.amount || ""}
                      onChange={(e) => setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, amount: Math.max(0, Number(e.target.value)) } : x)))}
                    />
                    <select
                      className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                      value={r.method}
                      onChange={(e) => setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, method: e.target.value } : x)))}
                    >
                      {methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                    {splitRows.length > 1 && (
                      <button type="button" className="text-xs text-rose-300 hover:underline" onClick={() => setSplitRows((rows) => rows.filter((_, j) => j !== i))}>
                        {t("rental.split.remove", "Hapus")}
                      </button>
                    )}
                  </div>
                ))}
                {(() => {
                  const allocated = splitRows.reduce((sum, r) => sum + (r.amount || 0), 0);
                  const rest = bill.balanceDue - allocated;
                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <button
                          type="button"
                          className="text-cyan-300 hover:underline"
                          onClick={() => setSplitRows((rows) => [...rows, { method: methods.find((m) => !rows.some((x) => x.method === m.value))?.value ?? "cash", amount: Math.max(0, rest) }])}
                        >
                          {t("rental.split.add", "+ Tambah metode")}
                        </button>
                        <span className={rest < -0.5 ? "text-rose-300" : rest > 0.5 ? "text-amber-300" : "text-emerald-300"}>
                          {t("rental.split.summary", "Dibagi {allocated} dari {total} · sisa {rest}")
                            .replace("{allocated}", rupiah(allocated))
                            .replace("{total}", rupiah(bill.balanceDue))
                            .replace("{rest}", rupiah(Math.max(0, rest)))}
                        </span>
                      </div>
                      {splitRows.filter((r) => r.method !== "cash" && r.amount > 0).map((r, i) => (
                        <PaymentInstructions key={`${r.method}-${i}`} method={findMethod(r.method)} amount={r.amount} compact />
                      ))}
                      <div className="flex flex-wrap gap-2 items-center">
                        <Button onClick={paySplitOrder} disabled={payBusy || allocated <= 0 || rest < -0.5}>
                          {payBusy ? t("rental.payButtonBusy", "Memproses...") : t("rental.split.payAll", "Bayar semua ({amount})").replace("{amount}", rupiah(allocated))}
                        </Button>
                        <Button variant="ghost" onClick={() => { setSplitMode(false); setSplitRows([]); }}>{t("rental.split.single", "Satu metode saja")}</Button>
                      </div>
                      <div className="text-[11px] text-neutral-500">{t("rental.split.hint", "Tunai langsung tercatat lunas; QRIS/transfer menunggu \"Tandai Diterima\" setelah pelanggan membayar.")}</div>
                    </>
                  );
                })()}
              </div>
            ) : (
              <>
            <div className="flex flex-wrap gap-2 items-center">
              <input
                type="number"
                className="w-32 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                placeholder={t("rental.payAmountPlaceholder", "Jumlah bayar")}
                value={payAmount || ""}
                max={bill.balanceDue}
                onChange={(e) => setPayAmount(Math.min(Number(e.target.value), bill.balanceDue))}
              />
              <select className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                {methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <Button onClick={payFinishedOrder} disabled={payBusy || payAmount <= 0 || bill.balanceDue <= 0.5}>{payBusy ? t("rental.payButtonBusy", "Memproses...") : t("rental.payButtonAmount", "Bayar {amount}").replace("{amount}", rupiah(payAmount))}</Button>
              <Button variant="ghost" onClick={() => { rememberDismissedBill(bill.order.id); updateFinishedBillEntry(bill.order.id, null); }}>{t("rental.closePayLater", "Tutup (bayar nanti di POS)")}</Button>
            </div>
            <div className="mt-2">
              <PaymentInstructions method={findMethod(payMethod)} amount={payAmount} />
            </div>
            {payAmount < bill.balanceDue && (
              <div className="text-[11px] text-amber-400 mt-1">
                {t("rental.splitPaymentNote", "Split payment: sisa {amount} bisa dibayar dengan metode lain setelah ini.").replace("{amount}", rupiah(bill.balanceDue - payAmount))}
              </div>
            )}
            <Button
              variant="secondary"
              className="mt-3 text-xs"
              onClick={() => {
                const firstNonCash = methods.find((m) => m.value !== "cash")?.value ?? "cash";
                const half = Math.round(bill.balanceDue / 2);
                setSplitRows([{ method: "cash", amount: half }, { method: firstNonCash, amount: bill.balanceDue - half }]);
                setSplitMode(true);
              }}
            >
              <span className="inline-flex items-center gap-1.5"><ArrowLeftRight size={14} /> {t("rental.split.toggle", "Bagi ke beberapa metode (mis. tunai + QRIS)")}</span>
            </Button>
              </>
            )}
          </Card>
        );
      })}

      {pendingPrepay && (
        <Card className="border-amber-400/40">
          <h2 className="gm-heading font-semibold mb-2 text-amber-300">{t("rental.awaitingPrepayHeadingMethod", "Menunggu Pembayaran DP — {method}").replace("{method}", methodLabel(pendingPrepay.method))}</h2>
          <div className="flex items-center gap-4">
            {pendingPrepay.qrImageUrl && (
              <img src={pendingPrepay.qrImageUrl} alt={t("rental.qrPrepayAlt", "QR pembayaran DP")} className="w-28 h-28 rounded-lg border border-white/10" />
            )}
            <div className="space-y-2">
              {pendingPrepay.qrImageUrl ? (
                <div className="text-sm">{t("rental.prepayScanNote", "DP {amount} — minta pelanggan scan QR di atas.").replace("{amount}", rupiah(pendingPrepay.amount))}</div>
              ) : (
                <PaymentInstructions method={findMethod(pendingPrepay.method)} amount={pendingPrepay.amount} compact />
              )}
              <div className="flex gap-2">
                <Button className="text-xs" onClick={confirmPendingPrepay}>{t("rental.markReceived", "Tandai Diterima")}</Button>
                <Button variant="ghost" className="text-xs" onClick={() => setPendingPrepay(null)}>{t("rental.closeCheckBillLater", "Tutup (cek nanti di bill)")}</Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4 lg:gap-6 items-start">
        {/* Station grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-3 sm:gap-4">
          {activeUnits.map((unit) => {
            const session = sessions.find((s) => s.rentalUnitId === unit.id);
            const bill = session ? bills[session.id] : undefined;
            let effectivePauseMs = session ? session.accumulatedPauseMs : 0;
            if (session && session.status === "paused" && session.pausedAt) {
              effectivePauseMs += Date.now() - new Date(session.pausedAt).getTime();
            }
            const elapsedHours = session ? Math.max(0, (Date.now() - new Date(session.startedAt).getTime() - effectivePauseMs) / 3600000) : 0;
            // Same function stopRentalSession bills with, so this card never disagrees with the
            // receipt. It previously did `elapsedHours * ratePerHour` by hand, which ignored both
            // the outlet's rounding increment and the fact that fixed-duration/promo sessions have
            // an agreed price — a 60-minute session 10 minutes in showed Rp833 against a Rp5.000
            // bill. Promo name/duration are omitted here because the estimate only needs the
            // subtotal, and a promo session's subtotal is its frozen package price.
            const rentalEstimate = session
              ? computeSessionCharge({
                  promo: session.promoId
                    ? { name: null, packagePrice: session.promoPackagePrice ?? 0, durationMinutes: 0 }
                    : null,
                  plannedMinutes: session.plannedMinutes,
                  extendedMinutes: session.extendedMinutes,
                  ratePerHour: session.ratePerHour,
                  elapsedMinutes: elapsedHours * 60,
                  roundingMinutes: billingRoundingMinutes,
                  creditMinutes: session.timeCreditMinutes ?? 0,
                }).subtotal
              : 0;
            const sessionAccessories = session ? accessories[session.id] ?? [] : [];
            const accessoryEstimate = sessionAccessories.reduce((s, a) => s + estimateAccessoryCharge(a, Date.now(), accessoryBillingMode), 0);
            const runningTotal = (bill?.fnbSubtotal ?? 0) + rentalEstimate + accessoryEstimate;

            const allowedMinutes = session?.plannedMinutes ? session.plannedMinutes + session.extendedMinutes : null;
            const remainingMinutes = allowedMinutes ? allowedMinutes - elapsedHours * 60 : null;
            const timeExpired = remainingMinutes !== null && remainingMinutes <= 0;
            const timeWarning = remainingMinutes !== null && remainingMinutes > 0 && remainingMinutes <= TIME_WARNING_THRESHOLD_MIN;
            const otherAvailableUnits = activeUnits.filter((u) => u.id !== unit.id && u.status === "available");

            const ringPercent = allowedMinutes ? Math.max(0, Math.min(100, ((remainingMinutes ?? 0) / allowedMinutes) * 100)) : 100;
            const ringColor = timeExpired ? "stroke-rose-400" : timeWarning ? "stroke-amber-400" : allowedMinutes ? "stroke-emerald-400" : "stroke-cyan-400";
            const ringGlow = timeExpired ? "rgba(244,63,94,0.75)" : timeWarning ? "rgba(251,191,36,0.7)" : allowedMinutes ? "rgba(52,211,153,0.6)" : "rgba(34,211,238,0.55)";
            const isSelected = activeUnitId === unit.id;

            return (
              <Card
                key={unit.id}
                className={`space-y-3 transition ${timeExpired ? "border-rose-500/60 animate-pulse shadow-[0_0_20px_rgba(244,63,94,0.25)]" : timeWarning ? "border-amber-500/50 shadow-[0_0_16px_rgba(251,191,36,0.2)]" : isSelected ? "border-cyan-400/50 shadow-[0_0_16px_rgba(34,211,238,0.25)]" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="gm-heading font-semibold">{unit.name}</div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide rounded bg-gradient-to-r from-blue-500/20 to-purple-500/20 border border-blue-400/30 text-blue-300 px-1.5 py-0.5">
                        {consoleLabel(unit.consoleType)}
                      </span>
                      <span className="text-[10px] text-neutral-500 uppercase">{unit.tvType.replace("_", " ")}</span>
                    </div>
                  </div>
                  <Badge status={unit.status}>{(UNIT_STATUS_KEY[unit.status] ? t(UNIT_STATUS_KEY[unit.status], unit.status) : unit.status)}</Badge>
                </div>

                <div className="text-sm text-neutral-400">{rupiah(unit.hourlyRate)} {t("rental.perHourSuffix", "/jam")}</div>

                {session ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <RingTimer percent={ringPercent} colorClass={ringColor} glowRgb={ringGlow}>
                        <span className="text-[8px] uppercase tracking-wide text-neutral-500">{allowedMinutes ? t("rental.remainingTimeLabel", "Sisa Waktu") : t("rental.runningLabel", "Berjalan")}</span>
                        {allowedMinutes ? (
                          <CountdownTimer startedAt={session.startedAt} accumulatedPauseMs={session.accumulatedPauseMs} paused={session.status === "paused"} allowedMinutes={allowedMinutes} />
                        ) : (
                          <ElapsedTimer startedAt={session.startedAt} accumulatedPauseMs={session.accumulatedPauseMs} paused={session.status === "paused"} />
                        )}
                      </RingTimer>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs text-neutral-300 truncate">{session.customerName || t("rental.noNameFallback", "Tanpa nama")}</div>
                        {session.gameName && <div className="text-[10px] text-neutral-500 truncate">{t("rental.playingPrefix", "Main:")} {session.gameName}</div>}
                        {session.extendedMinutes > 0 && (
                          <div className="text-[10px] text-emerald-400">
                            {t("rental.extendedBadge", "+{n} menit extend").replace("{n}", String(session.extendedMinutes))}
                          </div>
                        )}
                        {!allowedMinutes && <div className="text-[10px] text-neutral-600">{t("rental.openDuration", "Durasi terbuka")}</div>}
                      </div>
                    </div>

                    {(timeWarning || timeExpired) && (
                      <div className={`flex items-center gap-1 text-xs font-medium rounded-lg px-2 py-1 ${timeExpired ? "bg-rose-500/15 text-rose-300" : "bg-amber-500/15 text-amber-300"}`}>
                        <AlertTriangle size={12} />{" "}
                        {timeExpired
                          ? t("rental.timeUp", "Waktu habis!")
                          : t("rental.timeAlmostUp", "Waktu hampir habis — sisa {n} menit").replace("{n}", String(Math.ceil(remainingMinutes!)))}
                      </div>
                    )}

                    <div className="rounded-lg bg-white/5 border border-white/5 px-3 py-2 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-neutral-500">
                          {t("rental.playDurationLabel", "Lama Bermain")}
                          {allowedMinutes ? ` ${t("rental.plannedSuffix", "(rencana {duration})").replace("{duration}", formatPlayDuration(allowedMinutes, t))}` : ""}
                        </span>
                        <span>{formatPlayDuration(elapsedHours * 60, t)}</span>
                      </div>
                      <div className="flex justify-between"><span className="text-neutral-500">{t("rental.costAccrued", "Cost Accrued")}</span><span>{rupiah(rentalEstimate)}</span></div>
                      {sessionAccessories.length > 0 && (
                        <div className="flex justify-between"><span className="text-neutral-500">{t("rental.accessoriesLabel", "Aksesoris")} ({sessionAccessories.length})</span><span>{rupiah(accessoryEstimate)}</span></div>
                      )}
                      <div className="flex justify-between"><span className="text-neutral-500">{t("rental.fnbItemCount", "F&B ({n} item)").replace("{n}", String(bill?.fnbItemCount ?? 0))}</span><span>{rupiah(bill?.fnbSubtotal ?? 0)}</span></div>
                      <div className="flex justify-between font-semibold pt-1 border-t border-white/10"><span>{t("rental.runningBill", "Bill Berjalan")}</span><span className="text-cyan-300">{rupiah(runningTotal)}</span></div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {session.status === "running" ? (
                        <Button variant="secondary" className="text-xs flex items-center justify-center gap-1" onClick={() => pause(session.id)}>
                          <Pause size={12} /> {t("rental.pause", "Jeda")}
                        </Button>
                      ) : (
                        <Button variant="secondary" className="text-xs flex items-center justify-center gap-1" onClick={() => resume(session.id)}>
                          <PlayCircle size={12} /> {t("rental.resume", "Lanjut")}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        className="text-xs flex items-center justify-center gap-1"
                        onClick={() => setExtendSessionFor(extendSessionFor === session.id ? null : session.id)}
                      >
                        <Clock size={12} /> {t("rental.addTime", "Add Time")}
                      </Button>
                    </div>
                    {extendSessionFor === session.id && (
                      <div className="grid grid-cols-4 gap-1">
                        {EXTEND_OPTIONS.map((m) => (
                          <button
                            key={m}
                            className="text-xs rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 hover:border-cyan-400/40 px-1 py-1.5"
                            onClick={() => extend(session.id, m)}
                          >
                            +{m < 60 ? `${m}m` : `${Math.floor(m / 60)}j${m % 60 ? m % 60 : ""}`}
                          </button>
                        ))}
                      </div>
                    )}
                    <Button
                      variant="secondary"
                      className="w-full flex items-center justify-center gap-2 text-xs"
                      disabled={otherAvailableUnits.length === 0}
                      onClick={() => setTransferUnitFor(transferUnitFor === session.id ? null : session.id)}
                    >
                      <ArrowLeftRight size={14} /> {t("rental.transferUnit", "Pindah Unit")}
                    </Button>
                    {transferUnitFor === session.id && (
                      <div className="rounded-lg border border-white/10 p-2 space-y-1">
                        {otherAvailableUnits.map((u) => (
                          <button
                            key={u.id}
                            className="w-full text-left text-xs rounded bg-white/5 hover:bg-white/10 px-2 py-1.5"
                            onClick={() => transferUnit(session.id, u.id)}
                          >
                            {u.name} <span className="text-neutral-500">({rupiah(u.hourlyRate)}{t("rental.perHourSuffix", "/jam")})</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {sessionAccessories.length > 0 && (
                      <div className="rounded-lg border border-white/10 p-2 space-y-1">
                        {sessionAccessories.map((a) => (
                          <div key={a.id} className="flex items-center justify-between text-xs">
                            <span>{a.name} x{a.qty} <span className="text-neutral-500">({rupiah(a.ratePerHour)}{accessoryBillingMode === "per_use" ? t("rental.perUseSuffix", "/pemakaian") : t("rental.perHourSuffix", "/jam")})</span></span>
                            <div className="flex items-center gap-2">
                              <span className="text-neutral-400">{rupiah(estimateAccessoryCharge(a, Date.now(), accessoryBillingMode))}</span>
                              <button className="text-rose-400" onClick={() => returnAccessory(a.id)}>{t("rental.returnAccessory", "Kembalikan")}</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <Button variant="secondary" className="w-full flex items-center justify-center gap-2 text-xs" onClick={() => openAccessoryPanel(session.id)}>
                      <Gamepad size={14} /> {accessorySessionId === session.id ? t("rental.closeAccessories", "Tutup Aksesoris") : t("rental.addAccessoriesToggle", "+ Aksesoris")}
                    </Button>

                    {accessorySessionId === session.id && (
                      <div className="rounded-lg border border-white/10 p-2 space-y-2">
                        <select
                          className="w-full rounded-lg bg-white/5 border border-white/10 px-2 py-1.5 text-xs"
                          value={accessoryForm.name}
                          onChange={(e) => {
                            const preset = ACCESSORY_PRESETS.find((p) => p.name === e.target.value);
                            setAccessoryForm((f) => ({ ...f, name: e.target.value, ratePerHour: preset?.ratePerHour ?? f.ratePerHour }));
                          }}
                        >
                          {ACCESSORY_PRESETS.map((p) => <option key={p.name} value={p.name}>{t(p.labelKey, p.name)}</option>)}
                          <option value="Lainnya">{t("rental.otherOption", "Lainnya")}</option>
                        </select>
                        {accessoryForm.name === "Lainnya" && (
                          <input
                            className="w-full rounded-lg bg-white/5 border border-white/10 px-2 py-1.5 text-xs"
                            placeholder={t("rental.accessoryNamePlaceholder", "Nama aksesoris")}
                            onChange={(e) => setAccessoryForm((f) => ({ ...f, name: e.target.value }))}
                          />
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-neutral-500">{t("rental.qtyLabel", "Jumlah")}</span>
                            <button className="w-5 h-5 rounded bg-white/10 flex items-center justify-center" onClick={() => setAccessoryForm((f) => ({ ...f, qty: Math.max(1, f.qty - 1) }))}>
                              <Minus size={10} />
                            </button>
                            <span className="w-4 text-center text-xs">{accessoryForm.qty}</span>
                            <button className="w-5 h-5 rounded bg-white/10 flex items-center justify-center" onClick={() => setAccessoryForm((f) => ({ ...f, qty: f.qty + 1 }))}>
                              <Plus size={10} />
                            </button>
                          </div>
                          <input
                            type="number"
                            className="rounded-lg bg-white/5 border border-white/10 px-2 py-1.5 text-xs"
                            placeholder={accessoryBillingMode === "per_use" ? t("rental.ratePerUsePlaceholder", "Harga/pemakaian") : t("rental.ratePerHourPlaceholder", "Tarif/jam")}
                            value={accessoryForm.ratePerHour || ""}
                            onChange={(e) => setAccessoryForm((f) => ({ ...f, ratePerHour: Number(e.target.value) }))}
                          />
                        </div>
                        <Button className="w-full text-xs" onClick={() => addAccessory(session.id)}>{t("rental.addAccessoryButton", "Tambah Aksesoris")}</Button>
                      </div>
                    )}

                    <Button variant="secondary" className="w-full flex items-center justify-center gap-2 text-xs" onClick={() => openFnbPanel(session.id)}>
                      <UtensilsCrossed size={14} /> {fnbSessionId === session.id ? t("rental.closeMenu", "Tutup Menu") : t("rental.addFnbToggle", "+ F&B")}
                    </Button>

                    {fnbSessionId === session.id && (
                      <div className="rounded-lg border border-white/10 p-2 space-y-2">
                        {/* Jejak pembelian: semua F&B yang sudah masuk bill sesi ini sejauh ini —
                            tetap tampil di sini walau steppernya sudah balik ke 0 sesudah "Tambah
                            ke Bill", supaya tidak hilang jejak sudah pesan apa saja. */}
                        {(bill?.items ?? []).filter((i) => i.itemType === "product").length > 0 && (
                          <div className="rounded-lg bg-white/5 border border-white/5 px-2 py-1.5 space-y-1 max-h-28 overflow-y-auto">
                            <div className="text-[10px] uppercase tracking-wide text-neutral-500">{t("rental.fnbOrderedSoFar", "Sudah Dipesan Sesi Ini")}</div>
                            {(bill?.items ?? []).filter((i) => i.itemType === "product").map((i) => (
                              <div key={i.id} className="flex justify-between text-xs">
                                <span className="text-neutral-300">{i.qty}× {i.description}</span>
                                <span className="text-neutral-400">{rupiah(i.lineTotal)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        <FnbPicker products={products} cart={fnbCart} setCart={setFnbCart} onSubmit={() => addFnbToBill(session)} formatMoney={rupiah} />
                      </div>
                    )}

                    <Button
                      variant="danger"
                      className="w-full flex items-center justify-center gap-2"
                      disabled={stoppingSessionIds.has(session.id)}
                      onClick={() => stop(session.id)}
                    >
                      <Square size={14} />
                      {stoppingSessionIds.has(session.id) ? t("rental.endingSession", "Memproses...") : t("rental.endSessionAndPay", "End Session & Bayar")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant={isSelected ? "primary" : "secondary"}
                    className="w-full flex items-center justify-center gap-2"
                    disabled={unit.status !== "available"}
                    onClick={() => setActiveUnitId(unit.id)}
                  >
                    <Play size={14} />{" "}
                    {isSelected
                      ? t("rental.selectedForNewSession", "Dipilih di Sesi Baru →")
                      : unit.status === "available"
                      ? t("rental.selectThisStation", "Pilih Stasiun Ini")
                      : (UNIT_STATUS_KEY[unit.status] ? t(UNIT_STATUS_KEY[unit.status], unit.status) : unit.status)}
                  </Button>
                )}

                {/* Status NEXBILL TV di bawah tombol utama (Pilih Stasiun Ini / End Session). */}
                <TvConnectionChip conn={tvConn.get(unit.id)} />

                <div className="flex gap-2 pt-1 border-t border-white/10">
                  <Button variant="ghost" className="flex-1 flex items-center justify-center gap-1 text-xs" onClick={() => toggleDevice(unit, true)}>
                    <Power size={12} /> {t("rental.tvOn", "TV On")}
                  </Button>
                  <Button variant="ghost" className="flex-1 flex items-center justify-center gap-1 text-xs" onClick={() => toggleDevice(unit, false)}>
                    <Power size={12} /> {t("rental.tvOff", "TV Off")}
                  </Button>
                </div>
              </Card>
            );
          })}
          {activeUnits.length === 0 && (
            <Card className="sm:col-span-2 2xl:col-span-3 text-center text-neutral-500 text-sm py-8 space-y-3">
              <div>{t("rental.noUnitsEmptyState", 'Belum ada unit PS. Klik "Kelola Unit" untuk menambahkan.')}</div>
              {canManageUnits && (
                <Button className="text-xs" onClick={() => setShowUnitManager(true)}>{t("setup.rates.addUnitButton", "Tambah unit PS")}</Button>
              )}
            </Card>
          )}
        </div>

        {/* Right column: quick-start + recent activity. Di layar < xl panel ini tampil PALING ATAS
            (order-first) supaya kasir di ponsel/tablet tidak perlu scroll melewati semua unit untuk
            memulai sesi baru. */}
        <div className="space-y-4 order-first xl:order-none">
          <Card className="space-y-3 border-cyan-400/20">
            <div>
              <h2 className="gm-heading font-semibold text-cyan-300">{t("rental.newSessionHeading", "SESI BARU")}</h2>
              <p className="text-xs text-neutral-500">{t("rental.quickStartSubtitle", "Quick start panel — pilih stasiun PlayStation yang tersedia.")}</p>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wide text-neutral-500">{t("rental.selectStationLabel", "Select Station")}</label>
              <select
                className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                value={activeUnitId ?? ""}
                onChange={(e) => setActiveUnitId(e.target.value || null)}
              >
                <option value="">{t("rental.selectAvailableUnitOption", "— Pilih unit tersedia —")}</option>
                {availableUnits.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} · {consoleLabel(u.consoleType)} · {rupiah(u.hourlyRate)}{t("rental.perHourSuffix", "/jam")}</option>
                ))}
              </select>
            </div>

            {selectedUnit && (
              <>
                <div className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-xs flex items-center justify-between">
                  <span className="text-neutral-400">{t("rental.consoleTypeLabel", "Console Type")}</span>
                  <span className="font-medium text-blue-300">{consoleLabel(selectedUnit.consoleType)}</span>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-wide text-neutral-500">{t("rental.packageLabel", "Package")}</label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => { setSelectedPromoId(null); setPlannedMinutes(""); }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${!selectedPromoId && plannedMinutes === "" ? "border-cyan-400 bg-cyan-500/15 text-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.3)]" : "border-white/10 text-neutral-400 hover:bg-white/5"}`}
                    >
                      {t("rental.perHour", "Per Jam")}
                    </button>
                    {unitPackages.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => { setSelectedPromoId(p.id); setPlannedMinutes(String(p.durationMinutes)); }}
                        title={`${p.name} — ${formatPlayDuration(p.durationMinutes ?? 0, t)} · ${rupiah(p.packagePrice ?? 0)}`}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs text-left transition ${selectedPromoId === p.id ? "border-cyan-400 bg-cyan-500/15 text-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.3)]" : "border-white/10 text-neutral-400 hover:bg-white/5"}`}
                      >
                        <div className="font-medium leading-tight">{p.name}</div>
                        <div className="text-[10px] opacity-80 leading-tight">{formatPlayDuration(p.durationMinutes ?? 0, t)} · {rupiah(p.packagePrice ?? 0)}</div>
                      </button>
                    ))}
                  </div>
                  {unitPackages.length === 0 && (
                    <p className="text-[10px] text-neutral-600">
                      {t("rental.noPackagesForConsole", "Belum ada paket promo untuk {console}. Buat di halaman").replace("{console}", consoleLabel(selectedUnit.consoleType))}{" "}
                      <a href="/dashboard/promo" className="text-cyan-400 underline hover:text-cyan-300">{t("rental.promoPageLinkText", "Promo & Paket Rental")}</a>.
                    </p>
                  )}
                  <select
                    className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-xs mt-1"
                    value={plannedMinutes}
                    onChange={(e) => { setPlannedMinutes(e.target.value); setSelectedPromoId(null); }}
                  >
                    <option value="">{t("rental.duration.open", "Terbuka (tanpa batas waktu)")}</option>
                    {durationPresets.filter((d) => d.isActive).sort((a, b) => a.minutes - b.minutes).map((d) => (
                      <option key={d.id} value={String(d.minutes)}>{d.label}</option>
                    ))}
                  </select>
                  {selectedPromoId && (
                    <p className="text-[10px] text-cyan-300">{t("rental.packageFlatRateNote", "Paket dipilih — harga flat otomatis diterapkan saat sesi selesai (bukan per-jam).")}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] uppercase tracking-wide text-neutral-500">{t("rental.customerLabel", "Customer")}</label>
                    <div className="flex rounded-lg border border-white/10 overflow-hidden text-[10px]">
                      <button
                        type="button"
                        className={`px-2.5 py-1 ${customerMode === "non_member" ? "bg-cyan-500/20 text-cyan-300" : "text-neutral-400 hover:bg-white/5"}`}
                        onClick={() => { setCustomerMode("non_member"); setSelectedCustomerId(null); setCustomerQuery(""); setCustomerResults([]); }}
                      >
                        {t("rental.nonMember", "Non-Member")}
                      </button>
                      <button
                        type="button"
                        className={`px-2.5 py-1 border-l border-white/10 ${customerMode === "member" ? "bg-cyan-500/20 text-cyan-300" : "text-neutral-400 hover:bg-white/5"}`}
                        onClick={() => { setCustomerMode("member"); setSelectedCustomerId(null); setCustomerName(""); setCustomerQuery(""); setCustomerResults([]); }}
                      >
                        {t("rental.member", "Member")}
                      </button>
                    </div>
                  </div>

                  {customerMode === "non_member" ? (
                    <input
                      className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                      placeholder={t("rental.customerNamePlaceholder", "Nama pelanggan (walk-in)")}
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        setCustomerQuery(e.target.value);
                        setSelectedCustomerId(null);
                      }}
                    />
                  ) : (
                    <div className="flex gap-2">
                      <input
                        className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                        placeholder={t("rental.memberCodePlaceholder", "Ketik kode member (No. Anggota)")}
                        value={selectedCustomerId ? customerName : customerQuery}
                        disabled={!!selectedCustomerId}
                        onChange={(e) => {
                          setCustomerQuery(e.target.value);
                          setSelectedCustomerId(null);
                        }}
                      />
                      {!selectedCustomerId && (
                        <button
                          type="button"
                          onClick={() => setMemberScanOpen(true)}
                          className="shrink-0 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-cyan-200 hover:bg-cyan-500/20"
                          title={t("scanner.button", "Scan kamera")}
                        >
                          <ScanLine size={15} />
                        </button>
                      )}
                    </div>
                  )}
                  <CameraScanner
                    open={memberScanOpen}
                    onClose={() => setMemberScanOpen(false)}
                    mode="single"
                    hint={t("scanner.hintMember", "Arahkan kamera ke QR atau barcode kartu member.")}
                    onCode={async (code) => {
                      // QR kartu member berisi No. Anggota (lihat Membership → detail member).
                      const rows = await fetchJsonArray<CustomerRow>(`/api/customers?search=${encodeURIComponent(code)}`);
                      const match = rows.find((c) => (c.memberNumber ?? "").toLowerCase() === code.toLowerCase());
                      setCustomerMode("member");
                      if (match) {
                        setSelectedCustomerId(match.id);
                        setCustomerName(match.name || "");
                        setCustomerQuery("");
                        setCustomerResults([]);
                      } else {
                        setSelectedCustomerId(null);
                        setCustomerQuery(code);
                        showAlert(t("scanner.memberNotFound", "Member dengan kode {code} tidak ditemukan.").replace("{code}", code));
                      }
                    }}
                  />

                  {selectedCustomerId ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] text-emerald-300">
                        <BadgeCheck size={11} /> {t("rental.memberRegisteredNote", "Member terdaftar — tarif & pendapatan otomatis pakai akun Member.")}
                        <button type="button" className="text-neutral-500 underline ml-1" onClick={() => { setSelectedCustomerId(null); if (customerMode === "member") setCustomerQuery(""); }}>{t("rental.unlink", "Lepas")}</button>
                      </div>
                      <TimeCreditStartOption customerId={selectedCustomerId} promoSelected={!!selectedPromoId} value={useCreditMinutes} onChange={setUseCreditMinutes} />
                      {customerMode === "member" && (
                        <a
                          href={`/dashboard/membership?customerId=${selectedCustomerId}`}
                          className="inline-flex items-center gap-1 text-[10px] text-cyan-300 underline hover:text-cyan-200"
                        >
                          {t("rental.viewMemberHistory", "Lihat histori transaksi member →")}
                        </a>
                      )}
                    </div>
                  ) : customerResults.length > 0 ? (
                    <div className="rounded-lg border border-white/10 bg-[#0a1020] max-h-32 overflow-y-auto">
                      {customerResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-white/5 flex items-center justify-between gap-2"
                          onClick={() => {
                            setSelectedCustomerId(c.id);
                            setCustomerName(c.name || "");
                            setCustomerQuery("");
                            setCustomerResults([]);
                          }}
                        >
                          <span className="truncate">
                            {c.name || t("rental.noNameParen", "(tanpa nama)")} <span className="text-neutral-500">{customerMode === "member" ? c.memberNumber : c.phone}</span>
                          </span>
                          {c.membershipTierId && <span className="shrink-0 text-[9px] text-cyan-300 border border-cyan-400/30 rounded px-1 py-0.5">{t("rental.member", "Member")}</span>}
                        </button>
                      ))}
                    </div>
                  ) : customerMode === "member" && customerQuery.trim() ? (
                    <p className="text-[10px] text-neutral-500">{t("rental.memberNotFound", "Tidak ditemukan member dengan kode tersebut.")}</p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-wide text-neutral-500">{t("rental.gameLabel", "Main Game Apa?")}</label>
                  <input
                    className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm"
                    placeholder={t("rental.optionalPlaceholder", "Opsional")}
                    value={gameName}
                    onChange={(e) => setGameName(e.target.value)}
                  />
                </div>

                <div className="rounded-lg border border-white/10 px-3 py-2 space-y-2">
                  <label className="flex items-center gap-2 text-xs text-neutral-300">
                    <input
                      type="checkbox"
                      checked={collectPrepay}
                      onChange={(e) => {
                        setCollectPrepay(e.target.checked);
                        if (e.target.checked) setPrepayAmount(suggestedPrepay);
                      }}
                    />
                    {t("rental.prepayCheckbox", "Customer Bayar Dimuka (DP)")}
                  </label>
                  {collectPrepay && (
                    <div className="flex gap-2">
                      <input
                        type="number"
                        className="w-28 rounded-lg bg-white/5 border border-white/10 px-2.5 py-1.5 text-xs"
                        placeholder={t("rental.prepayAmountPlaceholder", "Jumlah DP")}
                        value={prepayAmount || ""}
                        onChange={(e) => setPrepayAmount(Number(e.target.value))}
                      />
                      <select className="flex-1 rounded-lg bg-white/5 border border-white/10 px-2.5 py-1.5 text-xs" value={prepayMethod} onChange={(e) => setPrepayMethod(e.target.value)}>
                        {methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                  )}
                  {collectPrepay && <PaymentInstructions method={findMethod(prepayMethod)} amount={prepayAmount} compact />}
                  {collectPrepay && suggestedPrepay > 0 && prepayAmount !== suggestedPrepay && (
                    <p className="text-[10px] text-neutral-500">{t("rental.prepayEstimateNote", "Estimasi dari paket/durasi: {amount}").replace("{amount}", rupiah(suggestedPrepay))}</p>
                  )}
                </div>

                <Button className="w-full flex items-center justify-center gap-2 py-2.5 gm-heading tracking-wide" onClick={() => start(selectedUnit.id)} disabled={startingSession}>
                  <Play size={16} /> {startingSession ? t("rental.startingSession", "MEMPROSES...") : t("rental.startSessionButton", "MULAI SESI")}
                </Button>
              </>
            )}

            {!selectedUnit && availableUnits.length === 0 && (
              <div className="text-xs text-neutral-500 text-center py-2">{t("rental.allStationsBusy", "Semua stasiun sedang terpakai.")}</div>
            )}
          </Card>

          <Card className="space-y-2">
            <h2 className="gm-heading font-semibold flex items-center gap-2 text-sm"><History size={14} className="text-purple-300" /> {t("rental.recentTransactionsHeading", "Riwayat Transaksi Terakhir")}</h2>
            {unpaidFinished.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-amber-400/25 bg-amber-500/5 p-2">
                <div className="text-[11px] font-medium text-amber-200">{t("rental.recent.unpaidHeading", "Sesi selesai, belum dibayar")}</div>
                {unpaidFinished.map((o) => (
                  <div key={o.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate text-neutral-200">{o.rentalUnitName ?? t("rental.rentalLabel", "Rental")}</div>
                      <div className="text-[10px] text-neutral-500">
                        {o.rentalEndedAt ? new Date(o.rentalEndedAt).toLocaleString(DATE_LOCALE[lang], { dateStyle: "short", timeStyle: "short" }) : ""} · {rupiah(o.total)}
                      </div>
                    </div>
                    <Button className="shrink-0 px-2 py-1 text-[11px]" onClick={() => void openUnpaidBill(o)}>{t("rental.pay", "Bayar")}</Button>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1.5">
              {recentOrders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => void openRecentDetail(o)}
                  className="flex w-full items-center justify-between text-left text-xs border-b border-white/5 pb-1.5 last:border-0 last:pb-0 hover:bg-white/[0.03]"
                  title={t("rental.recent.viewDetail", "Lihat rincian")}
                >
                  <div className="min-w-0">
                    <div className="text-neutral-300">{new Date(o.createdAt).toLocaleString(DATE_LOCALE[lang], { dateStyle: "short", timeStyle: "short" })}</div>
                    <div className="text-[10px] text-neutral-500">{o.rentalSessionId ? t("rental.rentalLabel", "Rental") : t("rental.posLabel", "POS")} · {t("rental.recent.viewDetail", "Lihat rincian")}</div>
                  </div>
                  <span className="font-medium text-cyan-300">{rupiah(o.total)}</span>
                </button>
              ))}
              {recentOrders.length === 0 && <div className="text-xs text-neutral-600 text-center py-2">{t("rental.noTransactionsYet", "Belum ada transaksi.")}</div>}
            </div>
          </Card>
        </div>
      </div>

      {recentDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true" onClick={() => setRecentDetail(null)}>
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#0f1426] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="gm-heading font-semibold">{recentDetail.title}</h3>
              <button type="button" className="text-neutral-400 hover:text-neutral-100" onClick={() => setRecentDetail(null)} aria-label={t("rental.recent.close", "Tutup")}>✕</button>
            </div>
            <BillDetail bill={recentDetail.bill} formatMoney={rupiah} />
            {recentDetail.bill.payments.length > 0 && (
              <div className="space-y-1 border-t border-white/10 pt-2 text-xs">
                <div className="text-neutral-500">{t("rental.recent.payments", "Pembayaran")}</div>
                {recentDetail.bill.payments.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>{methodLabel(p.method)}{p.status !== "success" ? ` (${p.status})` : ""}</span>
                    <span>{rupiah(p.amount)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <PrintReceiptButton orderId={recentDetail.bill.order.id} label={t("rental.recent.printReceipt", "Cetak Struk")} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-200 hover:bg-white/5 disabled:opacity-50" />
              <a href={`/dashboard/transactions?orderId=${recentDetail.bill.order.id}`} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-cyan-300 hover:bg-white/5">
                {t("rental.recent.openInTransactions", "Buka di Pusat Transaksi")}
              </a>
            </div>
          </div>
        </div>
      )}

      <Card className="space-y-3">
        <h2 className="gm-heading font-semibold flex items-center gap-2 text-sm"><Activity size={14} className="text-cyan-300" /> {t("rental.activityDashboardHeading", "Dashboard Aktivitas — Transaksi per Jam (30 Hari Terakhir)")}</h2>
        <RentalActivityChart data={busyHours} t={t} />
      </Card>
    </div>
  );
}

/**
 * Mode Offline: while the outlet's internet is down — and until every transaction recorded
 * offline has reached the server — the cashier works on the offline board (OfflineRentalBoard),
 * whose actions are queued on this device. The normal board only comes back once the queue holds
 * nothing but actions the server rejected (shown for review above it), so nobody can act online on
 * a unit whose offline history hasn't been replayed yet.
 */
export default function RentalPage() {
  const { user } = useAuth();
  const online = useConnectivity();
  const outletId = user?.outletId ?? getLastOutletId();
  const { queue } = useOfflineData(outletId);
  const unsent = queue.some((q) => !q.error);
  if (!online || unsent) return <OfflineRentalBoard outletId={outletId} online={online} />;
  return <OnlineRentalPage />;
}

/** Pembayaran tertunda unik per metode + nominal (yang terbaru), untuk kartu "Menunggu konfirmasi". */
function uniquePendingPayments<T extends { status: string; method: string; amount: number }>(list: readonly T[]): T[] {
  const byKey = new Map<string, T>();
  for (const p of list) if (p.status === "pending") byKey.set(`${p.method}|${Math.round(p.amount)}`, p);
  return [...byKey.values()];
}
