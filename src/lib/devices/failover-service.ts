import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { devices } from "@/db/schema";
import { fallbackDeviceIdOf, validateFallback } from "./failover-rules";

/**
 * Validasi perangkat cadangan (devices.config.fallbackDeviceId) sebelum perangkat disimpan.
 * selfId null = perangkat baru (belum punya id). Mengembalikan pesan galat untuk merchant, atau null.
 */
export async function checkFallbackDevice(outletId: string, selfId: string | null, config: string | null | undefined): Promise<string | null> {
  const fallbackId = fallbackDeviceIdOf(config);
  if (!fallbackId) return null;
  const [fallback] = await db
    .select({ id: devices.id, outletId: devices.outletId, protocol: devices.protocol, config: devices.config })
    .from(devices)
    .where(eq(devices.id, fallbackId))
    .limit(1);
  return validateFallback({ id: selfId ?? "", outletId }, fallback ? { ...fallback, protocol: fallback.protocol as string } : null);
}
