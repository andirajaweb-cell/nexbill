import { describe, it, expect } from "vitest";
import {
  CONTROL_TIER_ORDER,
  FAILOVER_SMART_PLUG_PROTOCOLS,
  appIsLive,
  deviceTier,
  failoverNote,
  fallbackDeviceIdOf,
  orderControlChain,
  plugsNeedingPower,
  validateFallback,
  withFallbackDeviceId,
} from "./failover-rules";
import { SMART_PLUG_PROTOCOLS } from "@/lib/subscription/config";

const tvAndroid = { id: "tv", outletId: "o1", name: "TV Bilik 1", protocol: "android_tv_relay", config: JSON.stringify({ relayAgentId: "a", ip: "192.168.1.50", port: 5555 }) };
const tvSamsung = { id: "tvs", outletId: "o1", name: "TV Samsung", protocol: "android_tv_relay", config: JSON.stringify({ relayAgentId: "a", ip: "192.168.1.51", platform: "samsung" }) };
const plug = { id: "plug", outletId: "o1", name: "Plug Bilik 1", protocol: "tuya", config: JSON.stringify({ deviceId: "x" }) };

describe("deviceTier — jalur kontrol tiap perangkat", () => {
  it("TV relay Android = adb, Samsung/LG = lan, smart plug = smart_plug", () => {
    expect(deviceTier(tvAndroid.protocol, tvAndroid.config)).toBe("adb");
    expect(deviceTier(tvSamsung.protocol, tvSamsung.config)).toBe("lan");
    expect(deviceTier("android_tv_relay", JSON.stringify({ platform: "lg" }))).toBe("lan");
    expect(deviceTier("android_tv_adb", null)).toBe("adb");
    for (const p of ["tuya", "tasmota_mqtt", "sonoff_ewelink", "http_generic", "cozylife_relay"]) expect(deviceTier(p, null)).toBe("smart_plug");
    expect(deviceTier("sesuatu_lain", null)).toBeNull();
  });

  it("urutan jalur tetap: aplikasi → ADB → LAN → smart plug", () => {
    expect(CONTROL_TIER_ORDER).toEqual(["app", "adb", "lan", "smart_plug"]);
  });

  it("daftar protokol smart plug sinkron dengan lib/subscription/config.ts", () => {
    expect([...FAILOVER_SMART_PLUG_PROTOCOLS].sort()).toEqual([...SMART_PLUG_PROTOCOLS].sort());
  });
});

describe("fallbackDeviceId di devices.config", () => {
  it("dibaca, ditulis, dan dihapus tanpa menyentuh kunci lain", () => {
    const withFb = withFallbackDeviceId(tvAndroid.config, "plug");
    expect(fallbackDeviceIdOf(withFb)).toBe("plug");
    expect(JSON.parse(withFb!).ip).toBe("192.168.1.50");
    const without = withFallbackDeviceId(withFb, null);
    expect(fallbackDeviceIdOf(without)).toBeNull();
    expect(JSON.parse(without!).ip).toBe("192.168.1.50");
    expect(withFallbackDeviceId(null, null)).toBeNull();
    expect(fallbackDeviceIdOf("{rusak")).toBeNull();
    expect(fallbackDeviceIdOf(JSON.stringify({ fallbackDeviceId: "  " }))).toBeNull();
  });
});

describe("validateFallback", () => {
  it("menolak diri sendiri, outlet lain, perangkat hilang, dan protokol tak dikenal", () => {
    expect(validateFallback(tvAndroid, plug)).toBeNull();
    expect(validateFallback(tvAndroid, null)).toMatch(/tidak ditemukan/);
    expect(validateFallback(tvAndroid, tvAndroid)).toMatch(/sama/);
    expect(validateFallback(tvAndroid, { ...plug, outletId: "o2" })).toMatch(/outlet/);
    expect(validateFallback(tvAndroid, { ...plug, protocol: "aneh" })).toMatch(/tidak bisa/);
  });
});

describe("orderControlChain", () => {
  it("TV dulu, smart plug terakhir — walau plug yang dipasang sebagai perangkat utama", () => {
    expect(orderControlChain(tvAndroid, plug).map((d) => d.id)).toEqual(["tv", "plug"]);
    expect(orderControlChain(plug, tvSamsung).map((d) => d.id)).toEqual(["tvs", "plug"]);
  });
  it("ADB sebelum LAN; tanpa cadangan atau cadangan = dirinya sendiri → satu perangkat", () => {
    expect(orderControlChain(tvSamsung, tvAndroid).map((d) => d.id)).toEqual(["tv", "tvs"]);
    expect(orderControlChain(tvAndroid, null).map((d) => d.id)).toEqual(["tv"]);
    expect(orderControlChain(tvAndroid, tvAndroid).map((d) => d.id)).toEqual(["tv"]);
  });
});

describe("plugsNeedingPower — listrik dulu sebelum TV dibangunkan", () => {
  it("plug cadangan yang tercatat mati dinyalakan lebih dulu", () => {
    expect(plugsNeedingPower([{ ...tvAndroid }, { ...plug, lastKnownState: "off" }]).map((d) => d.id)).toEqual(["plug"]);
    expect(plugsNeedingPower([{ ...tvAndroid }, { ...plug, lastKnownState: null }]).map((d) => d.id)).toEqual(["plug"]);
  });
  it("plug yang sudah menyala, atau rantai tanpa TV, tidak didahulukan", () => {
    expect(plugsNeedingPower([{ ...tvAndroid }, { ...plug, lastKnownState: "on" }])).toEqual([]);
    expect(plugsNeedingPower([{ ...plug, lastKnownState: "off" }])).toEqual([]);
  });
});

describe("appIsLive — aplikasi NEXBILL TV", () => {
  const now = Date.parse("2026-12-05T10:00:00Z");
  it("aktif bila terlihat ≤ 30 detik lalu; diam/tidak pernah = tidak aktif", () => {
    expect(appIsLive("2026-12-05T09:59:40Z", now)).toBe(true);
    expect(appIsLive("2026-12-05T09:59:00Z", now)).toBe(false);
    expect(appIsLive(null, now)).toBe(false);
    expect(appIsLive("bukan tanggal", now)).toBe(false);
  });
});

describe("failoverNote", () => {
  it("menyebut unit, jalur cadangan yang dipakai, dan alasan jalur utama gagal", () => {
    const note = failoverNote("Bilik 1", "Plug Bilik 1", "smart_plug", ["ADB tidak menjawab."]);
    expect(note).toContain("Bilik 1");
    expect(note).toContain("smart plug");
    expect(note).toContain("ADB tidak menjawab.");
  });
});
