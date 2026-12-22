import { db } from "@/db/client";
import { rentalSessions, rentalUnits, devices, promos, promoBundleItems, products, outlets, bookings, orders } from "@/db/schema";
import { pokeTvUnits } from "@/lib/tv/push";
import { syncPcLockForUnit } from "@/lib/devices/adapters/pc-agent-relay";
import { eq, and, inArray, lte, gt, ne } from "drizzle-orm";
import { turnDeviceOn, turnDeviceOff, getDeviceState, type DeviceRecord } from "@/lib/devices";
import { describeError } from "@/lib/api/error";
import { releaseRelayTv, releaseRelayTvDetailed, switchRelayTvToConsole } from "@/lib/tv/automation";
import { deviceTier, failoverNote, fallbackDeviceIdOf, orderControlChain, plugsNeedingPower } from "@/lib/devices/failover-rules";

/**
 * TV Android yang dikontrol lewat Relay Agent. HANYA perangkat ini yang melewati otomatisasi
 * screensaver/HDMI (lib/tv/automation.ts, NexbillAgent v1.2); setiap protokol lain — smart plug
 * Tuya, Tasmota, dan seterusnya — tetap memakai baris turnDeviceOn/turnDeviceOff yang sama persis
 * seperti sebelum fitur itu ada. Cast ke string karena enum `protocol` di skema Drizzle belum
 * mencantumkan android_tv_relay (kolomnya teks biasa di database).
 */
const isRelayTv = (device: { protocol: unknown }) => (device.protocol as string) === "android_tv_relay";

/**
 * Turns a device on/off as part of starting/stopping/transferring a session, tolerating failure
 * (a device that's offline/unreachable must never stop the session itself from
 * starting/stopping/transferring — that's the whole reason this is try/catch'd instead of letting
 * the error propagate).
 *
 * NOTE: this used to be wrapped in Next.js's after() to defer the call until after the HTTP
 * response was sent, so a slow device (Tuya's shared cloud API, or Android TV via Relay Agent —
 * hub + WebSocket + a live `adb` command round-trip, sometimes several seconds) couldn't block
 * "End Session & Bayar" from returning to the cashier. That made the button feel instant, but
 * broke the actual on/off command in production — most likely this deployment's runtime freezes
 * the function shortly after the response is flushed, before after()'s callback (and the device
 * fetch inside it) ever got to finish, so the command silently never arrived. Reverted to a plain
 * awaited call so automatic on/off is reliable again; see turnOff/turnOn's own adapters (e.g.
 * android-tv-relay.ts) for the real fix for slowness — a bounded timeout on the underlying network
 * call, so a slow/offline device fails fast instead of hanging, without needing to background
 * anything.
 *
 * Returns the error message on failure (or null on success) instead of only console.error'ing it —
 * a silent server-side-only log was undiagnosable for a cashier watching "Mulai Sesi"/"End
 * Session" appear to work while the TV just never turned on/off (e.g. the unit isn't actually
 * linked to a device on the Kontrol Perangkat page, or the device itself is unreachable). Callers
 * surface this as a non-blocking "session succeeded, but device failed" warning instead of the
 * session action ever actually failing because of it.
 */
async function runDeviceCommand(promise: Promise<unknown>, errorLabel: string): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (err) {
    console.error(errorLabel, err);
    return `${errorLabel} ${describeError(err)}`;
  }
}

/**
 * Turn-on-specific variant that double-checks the device's own reported state after the command
 * returns success — reported production symptom: clicking "Mulai Sesi" never turns the TV on
 * (the smart plug itself doesn't even react — no click, no LED), the manual toggle on Kontrol
 * Perangkat for the exact same device works every time, and NO warning ever surfaced even after
 * runDeviceCommand started returning error messages. That combination only makes sense if the
 * underlying API call is reporting success without the command actually reaching the physical
 * device — a known Tuya Cloud quirk: the "issue command" endpoint returns `success: true` as soon
 * as Tuya's cloud accepts the request, NOT once the device confirms it applied it, so a device
 * that's momentarily offline/reconnecting to WiFi at that exact instant can silently swallow an
 * "on" command while the API still reports success. Turning OFF doesn't appear to hit this in
 * practice (cutting power seems to deliver more reliably than restoring it), so this extra
 * round-trip is only spent on the flakier "turn on" direction rather than slowing down the
 * already-reliable stop path too.
 *
 * Waits briefly before reading state back — Tuya's own status endpoint can lag a moment behind
 * a command it just accepted, so checking instantly risks a false "still off" read on a command
 * that actually did land.
 */
async function runDeviceOnCommand(device: Parameters<typeof turnDeviceOn>[0], errorLabel: string): Promise<string | null> {
  const failure = await runDeviceCommand(turnDeviceOn(device), errorLabel);
  if (failure) return failure;
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const state = await getDeviceState(device);
    if (state === "off") {
      return `${errorLabel} Perintah nyala terkirim tanpa error, tapi device masih melaporkan status mati — kemungkinan device sedang offline/putus WiFi saat itu. Coba nyalakan manual dari Kontrol Perangkat, dan cek koneksi WiFi device tersebut.`;
    }
    // "unknown" isn't treated as a failure — some protocols (e.g. generic HTTP with no status URL
    // configured) simply can't report state at all, which shouldn't turn a real success into a
    // false warning.
  } catch {
    // The state-check call itself failing (network hiccup on the GET, not the original command)
    // shouldn't retroactively turn a reported success into a warning.
  }
  return null;
}
type DeviceRow = typeof devices.$inferSelect;
type UnitRef = { id: string; outletId: string; name: string };
/** Baris tabel devices sebagai DeviceRecord adapter (kolom protocol di skema belum mencantumkan android_tv_relay). */
const rec = (d: DeviceRow) => d as unknown as DeviceRecord;

/**
 * Rantai kontrol unit: perangkat utama + perangkat cadangan (devices.config.fallbackDeviceId),
 * diurutkan aplikasi TV → ADB → kontrol LAN → smart plug (lib/devices/failover-rules.ts).
 * null = perangkat utama sudah terhapus. Cadangan yang terhapus/milik outlet lain diabaikan.
 */
async function loadControlChain(deviceId: string): Promise<DeviceRow[] | null> {
  const [primary] = await db.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
  if (!primary) return null;
  const fallbackId = fallbackDeviceIdOf(primary.config);
  if (!fallbackId) return [primary];
  const [fallback] = await db.select().from(devices).where(and(eq(devices.id, fallbackId), eq(devices.outletId, primary.outletId))).limit(1);
  return orderControlChain(primary, fallback ?? null);
}

/**
 * Menyalakan unit lewat rantai kontrolnya (failover). Satu perangkat = perilaku lama persis.
 * Dengan cadangan: smart plug cadangan yang tercatat mati dinyalakan dulu (listrik untuk TV), lalu
 * jalur dicoba berurutan sampai satu berhasil. Mengembalikan peringatan untuk kasir, atau null.
 */
async function unitDevicesOn(unit: UnitRef, chain: DeviceRow[]): Promise<string | null> {
  const label = `Gagal menyalakan device untuk unit ${unit.name}:`;
  if (chain.length === 1) {
    const device = chain[0];
    let warning = await runDeviceOnCommand(rec(device), label);
    if (isRelayTv(device)) {
      // TV mungkin sedang menampilkan screensaver NEXBILL (dibuka otomatis saat sesi
      // sebelumnya selesai) — pindahkan ke HDMI PlayStation. null kalau otomatisasi tidak aktif.
      const hdmiWarning = await switchRelayTvToConsole(unit, rec(device));
      if (hdmiWarning) warning = warning ? `${warning} ${hdmiWarning}` : hdmiWarning;
    }
    return warning;
  }

  const powerFirst = plugsNeedingPower(chain);
  const powered: string[] = [];
  const notes: string[] = [];
  for (const plug of powerFirst) {
    const w = await runDeviceOnCommand(rec(plug), label);
    if (w) notes.push(w);
    else powered.push(plug.name);
  }
  const failures: string[] = [];
  for (const device of chain.filter((d) => !powerFirst.includes(d))) {
    const w = await runDeviceOnCommand(rec(device), label);
    if (w) {
      failures.push(w);
      continue;
    }
    const parts = [...notes];
    if (failures.length) parts.push(failoverNote(unit.name, device.name, deviceTier(device.protocol, device.config), failures));
    if (isRelayTv(device)) {
      const hdmiWarning = await switchRelayTvToConsole(unit, rec(device));
      if (hdmiWarning) parts.push(hdmiWarning);
    }
    return parts.length ? parts.join(" ") : null;
  }
  if (powered.length) {
    return `Listrik unit ${unit.name} sudah dinyalakan lewat smart plug "${powered.join(", ")}", tapi TV belum menjawab (kemungkinan masih menyala ulang) — bila layar belum tampil, nyalakan TV dengan remote. ${[...notes, ...failures].join(" ")}`.trim();
  }
  return [...notes, ...failures].join(" ") || null;
}

/** Nama unit LAIN yang masih punya sesi berjalan/dijeda dan memakai salah satu perangkat ini sebagai perangkat utamanya. */
async function unitsStillPlayingOnDevices(unitId: string, deviceIds: string[]): Promise<string[]> {
  if (!deviceIds.length) return [];
  const others = await db
    .select({ id: rentalUnits.id, name: rentalUnits.name })
    .from(rentalUnits)
    .where(and(inArray(rentalUnits.deviceId, deviceIds), ne(rentalUnits.id, unitId)));
  if (!others.length) return [];
  const active = await db
    .select({ unitId: rentalSessions.rentalUnitId })
    .from(rentalSessions)
    .where(and(inArray(rentalSessions.rentalUnitId, others.map((u) => u.id)), inArray(rentalSessions.status, ["running", "paused"] as const)));
  const busy = new Set(active.map((a) => a.unitId));
  return others.filter((u) => busy.has(u.id)).map((u) => u.name);
}

/**
 * Mematikan/melepas unit lewat rantai kontrolnya (failover). Satu perangkat = perilaku lama persis.
 * Dengan cadangan: jalur paling atas dicoba dulu (aplikasi TV yang aktif → screensaver/standby lewat
 * NexbillAgent); listrik baru diputus smart plug bila semua jalur di atasnya gagal.
 */
async function unitDevicesOff(unit: UnitRef, chain: DeviceRow[]): Promise<string | null> {
  const label = `Gagal mematikan device untuk unit ${unit.name}:`;
  // Satu perangkat bisa (keliru) ditautkan ke beberapa unit — mis. satu TV Samsung untuk Reguler 5,
  // 6, 7. Sesi selesai di satu unit TIDAK boleh mematikan TV yang sedang dipakai sesi unit lain.
  const sharedWith = await unitsStillPlayingOnDevices(unit.id, chain.map((d) => d.id)).catch(() => [] as string[]);
  if (sharedWith.length) {
    return `Perangkat ${chain[0].name} tidak dimatikan karena juga terhubung ke unit ${sharedWith.join(", ")} yang sedang main. Hubungkan setiap unit ke TV/perangkatnya sendiri di Kontrol Perangkat › Unit & Perangkat.`;
  }
  if (chain.length === 1) {
    const device = chain[0];
    // TV lewat Relay Agent: buka screensaver kalau otomatisasi aktif, selain itu tidurkan
    // seperti biasa (releaseRelayTv sendiri yang jatuh kembali ke turnDeviceOff).
    return isRelayTv(device) ? await releaseRelayTv(unit, rec(device), label) : await runDeviceCommand(turnDeviceOff(rec(device)), label);
  }
  const failures: string[] = [];
  for (const device of chain) {
    const result = isRelayTv(device)
      ? await releaseRelayTvDetailed(unit, rec(device), label)
      : await runDeviceCommand(turnDeviceOff(rec(device)), label).then((w) => ({ ok: w === null, warning: w }));
    if (result.ok) {
      const parts: string[] = [];
      if (failures.length) parts.push(failoverNote(unit.name, device.name, deviceTier(device.protocol, device.config), failures));
      if (result.warning) parts.push(result.warning);
      return parts.length ? parts.join(" ") : null;
    }
    failures.push(result.warning ?? `${label} jalur ${device.name} gagal.`);
  }
  return failures.join(" ") || null;
}

const missingDeviceWarning = (unitName: string) => `Unit ${unitName} terhubung ke device yang sudah tidak ada (mungkin terhapus) — atur ulang di halaman Kontrol Perangkat.`;
import { computeEffectiveHourlyRate, computeSessionCharge, type SessionChargeInput } from "./pricing";
import { effectiveRoundingMinutes } from "./charge";
import { openBillForSession, getOpenBillForSession, upsertRentalLineItem, addItemsToBill } from "@/lib/pos/bill";
import { finalizeAccessoryCharges } from "./accessories";
import { recordDeposit, confirmDeposit, settleOrderAfterPayment } from "@/lib/payments";
import { assertCanUseTimeCredit, creditMinutesForSessions, postTimeCreditUseJournal, useTimeCreditForSession } from "./time-credit";

export interface StartSessionInput {
  outletId?: string; // derived from the unit if omitted — trust the DB, not the caller
  // When set (always set by the API route from the logged-in session), the unit's own
  // outletId must match this or the session refuses to start — prevents an authenticated
  // user from one outlet starting a session against another outlet's rental unit.
  expectedOutletId?: string;
  rentalUnitId: string;
  customerId?: string | null;
  customerName?: string | null;
  plannedMinutes?: number | null;
  promoId?: string | null;
  bookingId?: string | null;
  staffUserId?: string | null;
  shiftId?: string | null;
  gameName?: string | null;
  // Optional "bayar di muka" — customer pays some/all of the estimated bill
  // right when the session starts, instead of at End Session. Only "cash"
  // and "qris" are offered in the UI. Recorded via recordDeposit/
  // confirmDeposit (NOT the normal initiatePayment/markPaymentSuccess pair)
  // specifically because the order's total at this point is just a
  // placeholder estimate (see upsertRentalLineItem below), not the real
  // invoice — settlement (journal posting, "paid" status) is deliberately
  // deferred until stopRentalSession knows the real total and explicitly
  // re-evaluates it. The payment itself still counts toward paidTotal from
  // the moment it's created, so:
  //  - if the final total ends up HIGHER (overtime), the remaining balance
  //    is collected normally at End Session checkout;
  //  - if it ends up LOWER (session stopped early), postSalesJournal caps
  //    what it recognizes as cash at the final total — the excess is change
  //    handed back to the customer, not tracked as revenue or a liability.
  prepay?: { amount: number; method: string } | null;
  /**
   * Mode Offline (lib/offline/server-sync.ts) only: the session id the cashier's device generated
   * while the internet was down (later offline actions already reference it), the moment the
   * session really started, and skipDevices — device commands are NOT sent per replayed action
   * (a start replayed an hour late must not switch on a TV another queued session already
   * finished with); the sync reconciles each unit's device once, after the whole batch.
   */
  id?: string;
  startedAt?: string;
  skipDevices?: boolean;
  /**
   * Saldo waktu member (lib/rental/time-credit.ts): menit saldo yang dipakai. Ditambahkan ke durasi
   * sesi (sesi menjadi durasi tetap) tetapi tidak ditagih. Tidak bisa digabung paket promo.
   */
  useTimeCreditMinutes?: number | null;
}

export async function startRentalSession(input: StartSessionInput) {
  const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, input.rentalUnitId)).limit(1);
  if (!unit) throw new Error("Unit tidak ditemukan.");
  if (input.expectedOutletId && unit.outletId !== input.expectedOutletId) throw new Error("Unit tidak ditemukan."); // different tenant — don't confirm it exists
  // Cheap, non-atomic fast-fail — the real guard against a race is the atomic claim further down,
  // right before the session is inserted. This one just avoids wasting a rate lookup/booking-
  // conflict query on a request that's obviously going to fail anyway.
  if (unit.status === "occupied") throw new Error("Unit sedang dipakai.");

  // Walk-in guard: a unit reserved by a confirmed/pending booking whose window
  // covers right now can't be grabbed by an unrelated walk-in session — the
  // customer who booked it is expected any moment. Bookings are checked in
  // through checkInBooking() (which passes bookingId), so that path always
  // skips this check; only genuine walk-ins hit it.
  if (!input.bookingId) {
    const nowIso = input.startedAt ?? new Date().toISOString();
    const conflicting = await db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.rentalUnitId, input.rentalUnitId),
          inArray(bookings.status, ["pending", "confirmed"] as any),
          lte(bookings.scheduledStart, nowIso),
          gt(bookings.scheduledEnd, nowIso)
        )
      );
    if (conflicting.length > 0) {
      throw new Error(`Unit ini sedang dipesan (booking ${conflicting[0].bookingCode ?? conflicting[0].id.slice(0, 8)}) — gunakan Check-in Booking, bukan mulai sesi langsung.`);
    }
  }

  const outletId = unit.outletId;
  const rate = await computeEffectiveHourlyRate(outletId, input.rentalUnitId, input.customerId ?? undefined, input.startedAt ? new Date(input.startedAt) : undefined);

  let plannedMinutes = input.plannedMinutes ?? null;
  let ratePerHour = rate.finalRate;
  // Frozen at session start, same rationale as plannedMinutes right below — see the doc comment on
  // rentalSessions.promoPackagePrice in db/schema.ts for the bug this prevents (a promo's price
  // edited in Settings > Promo while a session is running silently changing an already-agreed bill).
  let promoPackagePrice: number | null = null;

  // Bundled F&B items (e.g. "Paket Hemat: 2 Jam PS4 + 1 Kentang Goreng + 1 Es Teh") — fetched here
  // (before the unit's atomic claim below) so a bad bundle row can't leave the unit half-claimed;
  // actually appended to the bill further down, once the bill itself exists.
  let bundleItems: { productId: string; description: string; qty: number }[] = [];
  if (input.promoId) {
    const [promo] = await db.select().from(promos).where(eq(promos.id, input.promoId)).limit(1);
    if (promo?.durationMinutes) plannedMinutes = promo.durationMinutes;
    if (promo?.packagePrice != null) promoPackagePrice = promo.packagePrice;
    if (promo) {
      const rows = await db
        .select({ productId: promoBundleItems.productId, qty: promoBundleItems.qty, name: products.name })
        .from(promoBundleItems)
        .innerJoin(products, eq(products.id, promoBundleItems.productId))
        .where(eq(promoBundleItems.promoId, promo.id));
      bundleItems = rows.map((r) => ({ productId: r.productId, description: r.name, qty: r.qty }));
    }
  }

  const creditMinutes = input.useTimeCreditMinutes ? Number(input.useTimeCreditMinutes) : 0;
  if (creditMinutes) {
    await assertCanUseTimeCredit({ outletId, customerId: input.customerId, minutes: creditMinutes, promo: !!input.promoId });
    plannedMinutes = (plannedMinutes ?? 0) + creditMinutes;
  }

  // Atomic claim — this, not the early check above, is what actually prevents two sessions
  // landing on the same unit. A plain read-then-write left a race window: two "Mulai Sesi"
  // clicks fired close enough together (a double-click, an impatient retry on a slow network, two
  // staff opening the same unit's panel at once) could both read status="available" before either
  // finished, both pass, and both insert a session row for the same unit — which is exactly what
  // produced two simultaneously-running sessions (and two identical cards on the Live Billing
  // Board, one physical TV showing as two) reported in production. Postgres only lets one
  // concurrent UPDATE...WHERE win against the same row; the loser gets 0 rows back here and
  // throws instead of silently also succeeding.
  const [claimed] = await db
    .update(rentalUnits)
    .set({ status: "occupied" })
    .where(and(eq(rentalUnits.id, input.rentalUnitId), ne(rentalUnits.status, "occupied")))
    .returning();
  if (!claimed) throw new Error("Unit sedang dipakai.");

  let session: typeof rentalSessions.$inferSelect;
  try {
    [session] = await db
      .insert(rentalSessions)
      .values({
        ...(input.id ? { id: input.id } : {}),
        ...(input.startedAt ? { startedAt: input.startedAt } : {}),
        outletId,
        rentalUnitId: input.rentalUnitId,
        customerId: input.customerId,
        customerName: input.customerName,
        plannedMinutes,
        ratePerHour,
        status: "running",
        promoId: input.promoId,
        promoPackagePrice,
        bookingId: input.bookingId,
        staffUserId: input.staffUserId,
        shiftId: input.shiftId,
        gameName: input.gameName || null,
      })
      .returning();
  } catch (err) {
    // Insert failed after the claim above already flipped the unit to "occupied" — release it
    // back to its pre-claim state so the unit doesn't get stuck permanently "occupied" with no
    // session behind it.
    await db.update(rentalUnits).set({ status: unit.status }).where(eq(rentalUnits.id, input.rentalUnitId));
    throw err;
  }

  if (creditMinutes && input.customerId) {
    try {
      await useTimeCreditForSession({ outletId, customerId: input.customerId, sessionId: session.id, minutes: creditMinutes, staffUserId: input.staffUserId });
    } catch (err) {
      // Saldo berubah di antara pengecekan dan pemotongan (dipakai di kasir lain) — batalkan sesi baru ini.
      await db.delete(rentalSessions).where(eq(rentalSessions.id, session.id));
      await db.update(rentalUnits).set({ status: unit.status }).where(eq(rentalUnits.id, input.rentalUnitId));
      throw err;
    }
  }

  // deviceWarning surfaces back to the API response (and from there, a non-blocking toast in the
  // UI) whenever the session itself starts fine but the TV/console didn't actually turn on — either
  // because this unit was never linked to a device on the Kontrol Perangkat page (previously this
  // silently did nothing, which was undiagnosable from the cashier's side) or because the linked
  // device's own command failed (offline, wrong credentials, etc — see runDeviceCommand above).
  let deviceWarning: string | null = null;
  if (input.skipDevices) {
    // Mode Offline replay — see StartSessionInput.skipDevices.
  } else if (unit.deviceId) {
    const chain = await loadControlChain(unit.deviceId);
    deviceWarning = chain ? await unitDevicesOn(unit, chain) : missingDeviceWarning(unit.name);
  } else {
    deviceWarning = `Unit ${unit.name} belum terhubung ke smart plug/TV — sesi tetap dimulai, tapi device tidak otomatis menyala. Atur di halaman Kontrol Perangkat.`;
  }

  if (input.bookingId) {
    await db.update(bookings).set({ status: "checked_in", rentalSessionId: session.id }).where(eq(bookings.id, input.bookingId));
  }

  // Open the single unified bill for this session right away — F&B items get
  // appended to it throughout the session (see addItemsToBill) instead of
  // spawning separate invoices, and stopRentalSession finalizes this same
  // bill rather than creating a new one.
  const bill = await openBillForSession({
    outletId,
    customerId: input.customerId,
    rentalSessionId: session.id,
    staffUserId: input.staffUserId,
    shiftId: input.shiftId,
  });

  // Add the promo's bundled F&B items to the fresh bill at unitPrice 0 — the customer already
  // paid for these as part of packagePrice, so they show on the receipt/kitchen ticket (stock
  // still deducts, kitchen still gets notified) but add no extra charge. A bundle item that's
  // gone out of stock/been deleted since the promo was set up shouldn't block the session itself
  // from starting, so this tolerates failure the same way device-on-command does above — the
  // cashier can always add it manually if this silently fails.
  if (bundleItems.length) {
    try {
      await addItemsToBill(
        bill.id,
        bundleItems.map((b) => ({ productId: b.productId, description: `${b.description} (Paket Promo)`, qty: b.qty, unitPrice: 0 })),
        input.staffUserId ?? undefined
      );
    } catch (err) {
      console.error(`Gagal menambahkan item bundel promo ke bill sesi ${session.id}:`, err);
    }
  }

  let prepayment: Awaited<ReturnType<typeof recordDeposit>> | null = null;
  if (input.prepay && input.prepay.amount > 0) {
    // Raise the bill's total to the prepaid amount first (via the same
    // itemType:"rental" line stopRentalSession will later update in place)
    // purely so the bill/UI shows a sensible total in the meantime — this
    // does NOT gate the deposit itself (recordDeposit has no remaining-
    // balance check).
    await upsertRentalLineItem(bill.id, {
      description: `DP Sewa ${unit.name} (dibayar di muka)`,
      amount: input.prepay.amount,
      rentalSessionId: session.id,
    });
    prepayment = await recordDeposit({
      shiftId: input.shiftId ?? null,
      orderId: bill.id,
      amount: input.prepay.amount,
      method: input.prepay.method as any,
      description: `DP sewa ${unit.name} dibayar di muka`,
    });
    if (input.prepay.method === "cash") {
      prepayment = (await confirmDeposit(prepayment.id)) ?? prepayment;
    }
    // qris (and anything else) stays "pending" — the cashier confirms it via
    // the QR/"Tandai Diterima" flow once the customer actually pays.
  }

  await pokeTvUnits([input.rentalUnitId]);
  return { session, rate, unit, bill, prepayment, deviceWarning };
}

/** `at` (Mode Offline replay only): when the pause really happened; defaults to now. */
export async function pauseRentalSession(sessionId: string, at?: string) {
  const [session] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("Sesi tidak ditemukan.");
  if (session.status !== "running") throw new Error("Sesi tidak sedang berjalan.");

  const [updated] = await db
    .update(rentalSessions)
    .set({ status: "paused", pausedAt: at ?? new Date().toISOString() })
    .where(eq(rentalSessions.id, sessionId))
    .returning();
  // NEXBILL TV unit ini langsung ikut (lib/tv/push.ts) — tanpa menunggu polling 5 detik.
  await pokeTvUnits([session.rentalUnitId]);
  // Seat PC: PC Agent menegakkan timer sendiri, jadi jeda dikirim ke PC-nya (dikunci "DIJEDA").
  // Saat replay Mode Offline (`at` diisi) dilewati — sinkron merapikan perangkat sekali di akhir.
  if (!at) await syncPcLockForUnit(session.rentalUnitId);
  return updated;
}

/** `at` (Mode Offline replay only): when the resume really happened; defaults to now. */
export async function resumeRentalSession(sessionId: string, at?: string) {
  const [session] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("Sesi tidak ditemukan.");
  if (session.status !== "paused" || !session.pausedAt) throw new Error("Sesi tidak sedang dijeda.");

  const pauseDurationMs = Math.max(0, (at ? Date.parse(at) : Date.now()) - new Date(session.pausedAt).getTime());

  const [updated] = await db
    .update(rentalSessions)
    .set({
      status: "running",
      pausedAt: null,
      accumulatedPauseMs: session.accumulatedPauseMs + pauseDurationMs,
    })
    .where(eq(rentalSessions.id, sessionId))
    .returning();
  // NEXBILL TV unit ini langsung ikut (lib/tv/push.ts) — tanpa menunggu polling 5 detik.
  await pokeTvUnits([session.rentalUnitId]);
  // Seat PC: dibuka lagi dengan sisa waktu yang benar (dilewati saat replay Mode Offline).
  if (!at) await syncPcLockForUnit(session.rentalUnitId);
  return updated;
}

export async function extendRentalSession(sessionId: string, additionalMinutes: number) {
  const [session] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("Sesi tidak ditemukan.");

  const [updated] = await db
    .update(rentalSessions)
    // tvWarningSentAt dikosongkan: waktu selesai bergeser, jadi peringatan TV berlaku lagi untuk
    // waktu selesai yang baru (lihat runTvTimeWarning di scheduler.ts).
    .set({ extendedMinutes: session.extendedMinutes + additionalMinutes, tvWarningSentAt: null, pushWarningSentAt: null })
    .where(eq(rentalSessions.id, sessionId))
    .returning();
  // NEXBILL TV unit ini langsung ikut (lib/tv/push.ts) — tanpa menunggu polling 5 detik.
  await pokeTvUnits([session.rentalUnitId]);
  // Seat PC: PC Agent menegakkan timer sendiri — tanpa ini PC terkunci pada waktu selesai yang lama.
  await syncPcLockForUnit(session.rentalUnitId);
  return updated;
}

/**
 * Stop a session: computes the final bill (flat package price with no extra time-based charge for
 * promo/package sessions — see the policy doc comment inline below for why — or plain rounded
 * hourly for a non-package session), frees the unit + powers off its TV/console, and finalizes the SAME
 * unified bill that was opened back when the session started (openBillForSession) —
 * inserting/updating its "Rental: ..." line item — rather than creating a new order. Any F&B added
 * during the session is already sitting on that bill, so this just adds the rental charge alongside
 * it. The kasir applies discount/voucher/tax at checkout via updateBillCheckoutOptions(), then takes
 * payment against this one order.
 */
/**
 * `opts` is for Mode Offline replay only (lib/offline/server-sync.ts): `endedAt` = when the cashier
 * really stopped the session while the internet was down (billing is computed up to that moment,
 * not up to whenever the device reconnected), and `skipDevices` — see StartSessionInput.skipDevices.
 */
export async function stopRentalSession(sessionId: string, opts: { endedAt?: string; skipDevices?: boolean } = {}) {
  const [session] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("Sesi tidak ditemukan.");
  if (session.status === "finished" || session.status === "cancelled") throw new Error("Sesi sudah selesai.");

  const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, session.rentalUnitId)).limit(1);
  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, session.outletId)).limit(1);
  // Pembulatan seat ini (mis. PC per menit) bila diisi, selain itu pembulatan outlet.
  const roundingMinutes = effectiveRoundingMinutes(unit?.billingRoundingMinutes, outlet?.billingRoundingMinutes);

  const now = opts.endedAt ? Date.parse(opts.endedAt) : Date.now();
  if (Number.isNaN(now) || now < new Date(session.startedAt).getTime()) throw new Error("Waktu selesai sesi lebih awal dari waktu mulai.");
  let accumulatedPauseMs = session.accumulatedPauseMs;
  if (session.status === "paused" && session.pausedAt) {
    accumulatedPauseMs += now - new Date(session.pausedAt).getTime();
  }

  const startedAtMs = new Date(session.startedAt).getTime();
  const elapsedMinutesRaw = Math.max(0, (now - startedAtMs - accumulatedPauseMs) / 60000);

  // The promo row is consulted only for its display name and as a fallback for sessions started
  // before promoPackagePrice existed on the session row. Values FROZEN ON THE SESSION always win:
  // a promo's price/duration can legitimately be edited in Settings while sessions started under
  // the old terms are still running, and those must bill what the customer actually agreed to.
  let promoInput: SessionChargeInput["promo"] = null;
  if (session.promoId) {
    const [promo] = await db.select().from(promos).where(eq(promos.id, session.promoId)).limit(1);
    promoInput = {
      name: promo?.name ?? null,
      packagePrice: session.promoPackagePrice ?? promo?.packagePrice ?? 0,
      durationMinutes: promo?.durationMinutes ?? 0,
    };
  }

  // Single source of truth, shared with the live estimates on the Rental page and the Billing
  // Board — see computeSessionCharge's doc comment in pricing.ts for the three billing modes, the
  // no-extra-charge policy, and the scheduler dependency that policy rests on.
  const credit = (await creditMinutesForSessions([session.id])).get(session.id);
  const charge = computeSessionCharge({
    promo: promoInput,
    plannedMinutes: session.plannedMinutes,
    extendedMinutes: session.extendedMinutes,
    ratePerHour: session.ratePerHour,
    elapsedMinutes: elapsedMinutesRaw,
    roundingMinutes,
    creditMinutes: credit?.minutes ?? 0,
  });
  const subtotal = charge.subtotal;
  const billingNote = charge.billingNote;

  const total = Math.max(0, subtotal - session.discountAmount);

  const [updatedSession] = await db
    .update(rentalSessions)
    .set({
      status: "finished",
      endedAt: new Date(now).toISOString(),
      accumulatedPauseMs,
      totalAmount: total,
    })
    .where(eq(rentalSessions.id, sessionId))
    .returning();

  let deviceWarning: string | null = null;
  if (unit) {
    // Accumulate real elapsed play-time (raw, not billing-rounded) toward this unit's predictive-
    // maintenance counter — see lib/rental/maintenance.ts. Simplification consistent with
    // transferRentalSession below: if the session was transferred mid-play, the whole elapsed
    // duration is attributed to whichever unit it finishes on, not split across units.
    await db.update(rentalUnits).set({ status: "available", totalUsageMinutes: unit.totalUsageMinutes + elapsedMinutesRaw }).where(eq(rentalUnits.id, unit.id));
    // Perangkat dimatikan SETELAH bill selesai ditulis (lihat akhir fungsi). Dulu di sini: TV Samsung/LG
    // yang lambat menjawab (sampai belasan detik) membuat request /stop terlalu lama, sehingga kasir tidak
    // pernah menerima bill padahal sesi sudah "finished".
    // Deliberately no warning when unit.deviceId is unset — plenty of outlets run units with no
    // smart plug at all (manual on/off by staff), so that's an expected, silent no-op here, unlike
    // startRentalSession's warning which exists specifically to catch a unit that WAS meant to be
    // automated but never got linked.
  }

  let bill = await getOpenBillForSession(session.id);
  if (!bill) {
    // Defensive fallback: sessions started before this bill-at-start model
    // existed (or if openBillForSession somehow failed at start) won't have
    // an open bill yet — open one now so stopping still works.
    bill = await openBillForSession({
      outletId: session.outletId,
      customerId: session.customerId,
      rentalSessionId: session.id,
      staffUserId: session.staffUserId,
      shiftId: session.shiftId,
    });
  }

  if (session.discountAmount > 0) {
    await db.update(orders).set({ discount: session.discountAmount }).where(eq(orders.id, bill.id));
  }

  let order = await upsertRentalLineItem(bill.id, {
    description: `Rental: ${unit?.name ?? "Unit"} (${unit?.consoleType?.toUpperCase() ?? ""}) — ${billingNote}`,
    amount: subtotal,
    rentalSessionId: session.id,
  });

  const accessoryTotal = await finalizeAccessoryCharges(session.id, bill.id, now);
  if (accessoryTotal > 0) {
    const [refreshedOrder] = await db.select().from(orders).where(eq(orders.id, bill.id)).limit(1);
    order = refreshedOrder ?? order;
  }

  // Business Date: stamp it HERE, the moment this bill is actually finalized (session end +
  // final rental charge + accessory charges all settled) — not `bill.createdAt` (session START,
  // often the wrong calendar day for a session that runs past midnight) and not whenever payment
  // happens to be collected (could be minutes later, or days later for a running-tab customer).
  // Set once and never touched again — a later partial payment or receivable settlement must not
  // re-date revenue that was already recognized here. postSalesJournal (below, via
  // settleOrderAfterPayment) reads this back and uses it as the journal's entryDate, so Accounting
  // and Transaction Center/Dashboard (see lib/reports/transactions.ts) always anchor on the exact
  // same date for this order, however late the actual cash is collected.
  if (!order.businessDate) {
    const [dated] = await db.update(orders).set({ businessDate: new Date(now).toISOString() }).where(eq(orders.id, bill.id)).returning();
    order = dated ?? order;
  }

  if (credit) await postTimeCreditUseJournal(session, bill.id, order.businessDate ?? new Date(now).toISOString());

  // Now that the bill's total is the REAL final amount (not the placeholder
  // estimate from an optional "bayar di muka" deposit), re-evaluate
  // settlement for the first time against it. No-ops harmlessly if nothing's
  // been paid yet (the normal, no-prepay case — settlement still happens the
  // usual way once the cashier takes payment at checkout). If a deposit
  // already fully covers this real total, this is where the "paid" status
  // and journal posting actually happen — with the correct final numbers.
  await settleOrderAfterPayment(bill.id, "");
  const [settledOrder] = await db.select().from(orders).where(eq(orders.id, bill.id)).limit(1);
  order = settledOrder ?? order;

  if (unit?.deviceId && !opts.skipDevices) {
    // Failover kontrol bertingkat: lihat unitDevicesOff di atas.
    const chain = await loadControlChain(unit.deviceId);
    deviceWarning = chain ? await unitDevicesOff(unit, chain) : missingDeviceWarning(unit.name);
  }

  await pokeTvUnits([session.rentalUnitId]);
  return { session: updatedSession, order, elapsedMinutesRaw, billingNote, deviceWarning };
}

/**
 * Move a still-active session (customer + open bill + F&B already ordered)
 * to a different PS unit — e.g. the original unit needs maintenance mid-play.
 * Frees the old unit (+ powers its device off), occupies the new one (+ powers
 * it on), and re-locks the rate to whatever the new unit charges going forward.
 * Simplification: the whole session's elapsed time bills at the new unit's
 * rate rather than blending old-rate-before/new-rate-after — acceptable for a
 * same-tier swap (the common case, e.g. broken controller), but the cashier
 * should apply a manual discount at checkout if the units differ meaningfully
 * in price. The timer itself (startedAt/accumulatedPauseMs) is untouched, so
 * the customer doesn't lose their elapsed playtime.
 */
export async function transferRentalSession(sessionId: string, newRentalUnitId: string, staffUserId?: string) {
  const [session] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("Sesi tidak ditemukan.");
  if (session.status !== "running" && session.status !== "paused") throw new Error("Sesi tidak sedang aktif.");
  if (session.rentalUnitId === newRentalUnitId) throw new Error("Unit tujuan sama dengan unit saat ini.");

  const [oldUnit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, session.rentalUnitId)).limit(1);
  const [newUnit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, newRentalUnitId)).limit(1);
  if (!newUnit) throw new Error("Unit tujuan tidak ditemukan.");
  if (newUnit.outletId !== session.outletId) throw new Error("Unit tujuan tidak ditemukan."); // different tenant — same 404-style message, don't confirm it exists
  if (newUnit.status !== "available") throw new Error("Unit tujuan sedang tidak tersedia.");

  const rate = await computeEffectiveHourlyRate(newUnit.outletId, newRentalUnitId, session.customerId ?? undefined);

  const [updated] = await db
    .update(rentalSessions)
    .set({ rentalUnitId: newRentalUnitId, ratePerHour: rate.finalRate })
    .where(eq(rentalSessions.id, sessionId))
    .returning();

  const deviceWarnings: string[] = [];

  if (oldUnit) {
    await db.update(rentalUnits).set({ status: "available" }).where(eq(rentalUnits.id, oldUnit.id));
    if (oldUnit.deviceId) {
      const chain = await loadControlChain(oldUnit.deviceId);
      if (chain) {
        const warning = await unitDevicesOff(oldUnit, chain);
        if (warning) deviceWarnings.push(warning);
      }
    }
  }

  await db.update(rentalUnits).set({ status: "occupied" }).where(eq(rentalUnits.id, newRentalUnitId));
  if (newUnit.deviceId) {
    const chain = await loadControlChain(newUnit.deviceId);
    const warning = chain ? await unitDevicesOn(newUnit, chain) : missingDeviceWarning(newUnit.name);
    if (warning) deviceWarnings.push(warning);
  } else {
    deviceWarnings.push(`Unit ${newUnit.name} belum terhubung ke smart plug/TV — sesi tetap dipindah, tapi device tidak otomatis menyala. Atur di halaman Kontrol Perangkat.`);
  }

  await pokeTvUnits([oldUnit?.id, newRentalUnitId]);
  return { session: updated, oldUnit, newUnit, rate, deviceWarning: deviceWarnings.length ? deviceWarnings.join(" ") : null };
}

/** Change the customer attached to a still-open bill/session — updates both the session (for the live billing board) and the linked order. */
export async function changeSessionCustomer(sessionId: string, params: { customerId?: string | null; customerName?: string | null }) {
  const [session] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("Sesi tidak ditemukan.");
  if (session.status === "finished" || session.status === "cancelled") {
    throw new Error("Sesi sudah selesai — ubah customer lewat halaman bill/order, bukan sesi.");
  }

  const [updated] = await db
    .update(rentalSessions)
    .set({ customerId: params.customerId ?? null, customerName: params.customerName ?? null })
    .where(eq(rentalSessions.id, sessionId))
    .returning();

  const bill = await getOpenBillForSession(sessionId);
  if (bill) {
    await db.update(orders).set({ customerId: params.customerId ?? null }).where(eq(orders.id, bill.id));
  }

  return { session: updated, orderId: bill?.id ?? null };
}

/**
 * Mode Offline: after a batch of offline actions has been replayed (with skipDevices), bring each
 * touched unit's TV/console to the state its CURRENT session status calls for — on (+ HDMI to the
 * console for relay TVs) if a session is running/paused on it, off (or screensaver) otherwise.
 * Done once per unit at the end rather than per replayed action, so a stop-then-start sequence
 * recorded an hour ago doesn't flicker the TV or leave it off under a customer still playing.
 * Returns a warning string (same wording style as start/stop) or null.
 */
export async function syncUnitDeviceToSessions(rentalUnitId: string): Promise<string | null> {
  const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, rentalUnitId)).limit(1);
  if (!unit?.deviceId) return null;
  const chain = await loadControlChain(unit.deviceId);
  if (!chain) return null;
  const [active] = await db
    .select({ id: rentalSessions.id })
    .from(rentalSessions)
    .where(and(eq(rentalSessions.rentalUnitId, rentalUnitId), inArray(rentalSessions.status, ["running", "paused"] as const)))
    .limit(1);
  return active ? unitDevicesOn(unit, chain) : unitDevicesOff(unit, chain);
}
