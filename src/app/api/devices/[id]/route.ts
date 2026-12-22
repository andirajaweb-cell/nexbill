import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { devices, rentalUnits } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { describeError } from "@/lib/api/error";
import { assertDeviceAllowed } from "@/lib/subscription/service";
import { resolveTuyaDeviceConfig } from "@/lib/devices/tuya-accounts-service";
import { hasInvalidTasmotaLocalIp, invalidRelayTvConfig } from "@/lib/relay/local-control";
import { PC_DEVICE_PROTOCOL, redactDeviceConfig } from "@/lib/pc-agent/protocol";
import { checkFallbackDevice } from "@/lib/devices/failover-service";
import { invalidCozylifeConfig } from "@/lib/devices/cozylife";

/** Mirrors the same check in POST /api/devices — see that file's doc comment for why mqttTopic
 * must be unique across every outlet, not just this one (all outlets share one MQTT broker). */
async function assertMqttTopicGloballyUnique(topic: string, excludeDeviceId?: string) {
  const rows = await db.select({ id: devices.id }).from(devices).where(and(eq(devices.protocol, "tasmota_mqtt"), eq(devices.mqttTopic, topic)));
  const collides = rows.some((r) => r.id !== excludeDeviceId);
  if (collides) {
    throw new Error(
      `MQTT Topic "${topic}" sudah dipakai perangkat lain (outlet manapun) di broker yang sama — semua outlet NEXBILL berbagi satu broker MQTT, jadi topic harus unik secara global. Coba tambahkan nama outlet/lokasi ke topic, mis. "outletanda_${topic}".`
    );
  }
}

const EDITABLE_FIELDS = ["name", "protocol", "mqttTopic", "httpOnUrl", "httpOffUrl", "httpStatusUrl", "config"] as const;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_devices")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin mengubah perangkat." }, { status: 403 });
    }
    const { id } = await params;
    const [existing] = await db.select().from(devices).where(eq(devices.id, id)).limit(1);
    // 404 (not 403) if it's missing OR belongs to a different outlet — never let one outlet edit another's device.
    if (!existing || existing.outletId !== session.outletId) return NextResponse.json({ error: "Perangkat tidak ditemukan." }, { status: 404 });
    const body = await req.json();
    const patch: Record<string, unknown> = {};
    for (const key of EDITABLE_FIELDS) {
      if (body[key] !== undefined) patch[key] = body[key];
    }
    if (Object.keys(patch).length === 0) return NextResponse.json({ error: "Tidak ada perubahan." }, { status: 400 });
    // Seat PC: konfigurasi (IP, kunci perangkat) hanya dibuat oleh pairing di halaman PC Gaming — di sini
    // hanya namanya yang boleh diubah. Perangkat lain juga tidak bisa "diubah menjadi" PC Agent.
    // (kolom protocol di skema belum mencantumkan protokol relay, jadi dibandingkan sebagai string)
    const existingIsPc = (existing.protocol as string) === PC_DEVICE_PROTOCOL;
    if ((existingIsPc && (patch.config !== undefined || (patch.protocol !== undefined && patch.protocol !== PC_DEVICE_PROTOCOL))) || (!existingIsPc && patch.protocol === PC_DEVICE_PROTOCOL)) {
      return NextResponse.json({ error: "PC Gaming dipasangkan dari halaman PC Gaming (tombol Pasangkan PC), bukan diubah di sini." }, { status: 400 });
    }
    if (typeof patch.protocol === "string") {
      await assertDeviceAllowed(session.outletId, patch.protocol as any, id, session.role);
    }
    const effectiveProtocol = (patch.protocol as string | undefined) ?? existing.protocol;
    const effectiveTopic = (patch.mqttTopic as string | undefined) ?? existing.mqttTopic;
    if (effectiveProtocol === "tasmota_mqtt" && effectiveTopic) {
      await assertMqttTopicGloballyUnique(effectiveTopic, id);
    }
    if (effectiveProtocol === "tasmota_mqtt" && patch.config !== undefined && hasInvalidTasmotaLocalIp(patch.config as string | null)) {
      return NextResponse.json({ error: "IP lokal smart plug harus alamat jaringan lokal, mis. 192.168.1.23 (10.x.x.x, 172.16-31.x.x, atau 192.168.x.x)." }, { status: 400 });
    }
    if (effectiveProtocol === "android_tv_relay" && patch.config !== undefined) {
      const tvError = invalidRelayTvConfig(patch.config as string | null);
      if (tvError) return NextResponse.json({ error: tvError }, { status: 400 });
    }
    if (effectiveProtocol === "cozylife_relay" && (patch.config !== undefined || patch.protocol !== undefined)) {
      const plugError = invalidCozylifeConfig((patch.config !== undefined ? patch.config : existing.config) as string | null);
      if (plugError) return NextResponse.json({ error: plugError }, { status: 400 });
    }
    if (patch.config !== undefined) {
      const fallbackError = await checkFallbackDevice(session.outletId, id, patch.config as string | null);
      if (fallbackError) return NextResponse.json({ error: fallbackError }, { status: 400 });
    }
    // Tuya: tentukan akun Tuya pemilik perangkat ini bila config berubah (outlet bisa punya beberapa akun).
    let tuyaWarning: string | undefined;
    if (effectiveProtocol === "tuya" && patch.config !== undefined) {
      const r = await resolveTuyaDeviceConfig(session.outletId, patch.config as string | null, id);
      patch.config = r.config;
      tuyaWarning = r.warning;
    }
    const [updated] = await db.update(devices).set(patch).where(eq(devices.id, id)).returning();
    if (!updated) return NextResponse.json({ error: "Perangkat tidak ditemukan." }, { status: 404 });
    return NextResponse.json({ ...updated, config: redactDeviceConfig(updated.protocol, updated.config), tuyaWarning });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}

/** Unassigns this device from any rental unit before deleting, so no rental unit is left pointing at a dangling device id. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (!hasPermission(session.role as StaffRole, "manage_devices")) {
      return NextResponse.json({ error: "Role kamu tidak punya izin menghapus perangkat." }, { status: 403 });
    }
    const { id } = await params;
    const [existing] = await db.select().from(devices).where(eq(devices.id, id)).limit(1);
    // 404 (not 403) if it's missing OR belongs to a different outlet — never let one outlet delete another's device.
    if (!existing || existing.outletId !== session.outletId) return NextResponse.json({ error: "Perangkat tidak ditemukan." }, { status: 404 });
    await db.update(rentalUnits).set({ deviceId: null }).where(eq(rentalUnits.deviceId, id));
    const [deleted] = await db.delete(devices).where(eq(devices.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Perangkat tidak ditemukan." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
