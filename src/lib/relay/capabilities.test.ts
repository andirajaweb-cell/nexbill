import { describe, it, expect } from "vitest";
import {
  ACTION_REQUIRES,
  RELAY_ACTIONS,
  checkActionAllowed,
  checkPlatformAllowed,
  isLanTvPlatform,
  normalizeMac,
  validateTvPlatform,
  isPrivateLanIPv4,
  isRelayAction,
  normalizeHandshake,
  parseStoredCapabilities,
  validateAndroidPackage,
  validateHdmiPort,
} from "./capabilities";

/**
 * Yang dijaga di sini: agent lama (v1.1) yang sudah terpasang di outlet — dan yang membalas
 * "berhasil" untuk perintah yang tidak ia kenal — TIDAK PERNAH menerima perintah baru, sementara
 * perintah lamanya tetap jalan persis seperti sebelumnya.
 */

describe("normalizeHandshake — agent lama tetap diterima, tapi dibatasi", () => {
  it("agent v1.1 yang hanya mengirim token dianggap v1.1 dengan kemampuan power saja", () => {
    const h = normalizeHandshake({});
    expect(h.agentVersion).toBe("1.1");
    expect(h.capabilities).toEqual(["power"]);
    expect(h.reported).toBe(false);
  });

  it("agent v1.2 melaporkan versi dan kemampuannya", () => {
    const h = normalizeHandshake({ agentVersion: "1.2.0", capabilities: ["power", "open_screensaver", "switch_hdmi"] });
    expect(h.agentVersion).toBe("1.2.0");
    expect(h.capabilities).toEqual(["power", "open_screensaver", "switch_hdmi"]);
    expect(h.reported).toBe(true);
  });

  it("kemampuan yang tidak dikenal hub DIBUANG — hub tidak mengizinkan sesuatu yang tidak ia pahami", () => {
    const h = normalizeHandshake({ agentVersion: "1.3.0", capabilities: ["power", "run_any_shell_command", "open_screensaver"] });
    expect(h.capabilities).toEqual(["power", "open_screensaver"]);
  });

  it('"power" selalu ada — agent baru yang lupa mencantumkannya tidak kehilangan kontrol TV dasar', () => {
    expect(normalizeHandshake({ agentVersion: "1.2.0", capabilities: ["switch_hdmi"] }).capabilities).toContain("power");
    expect(normalizeHandshake({ agentVersion: "1.2.0" }).capabilities).toEqual(["power"]);
  });

  it("versi yang formatnya aneh diperlakukan sebagai v1.1, bukan dipercaya", () => {
    for (const bad of ["", "v1.2", "1.2.0-beta; rm", "latest", 12, null]) {
      const h = normalizeHandshake({ agentVersion: bad, capabilities: ["open_screensaver"] });
      expect(h.agentVersion).toBe("1.1");
      expect(h.capabilities).toEqual(["power"]);
    }
  });

  it("urutan kemampuan selalu sama, apa pun urutan kiriman agent", () => {
    const a = normalizeHandshake({ agentVersion: "1.2.0", capabilities: ["switch_hdmi", "power", "tv_info"] });
    const b = normalizeHandshake({ agentVersion: "1.2.0", capabilities: ["tv_info", "switch_hdmi"] });
    expect(a.capabilities).toEqual(b.capabilities);
  });
});

describe("checkActionAllowed — pelindung untuk agent yang sudah terpasang", () => {
  it("agent v1.1 tetap bisa menyalakan, mematikan, dan mengecek TV", () => {
    for (const action of ["turnOn", "turnOff", "getState"] as const) {
      expect(checkActionAllowed(["power"], action, "1.1").ok).toBe(true);
    }
  });

  it("agent v1.1 DITOLAK untuk perintah baru — bukan dibiarkan pura-pura berhasil", () => {
    for (const action of ["openScreensaver", "switchHdmi", "getTvInfo"] as const) {
      const r = checkActionAllowed(["power"], action, "1.1");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain("1.1");
    }
  });

  it("agent v1.2 dengan kemampuan yang sesuai diizinkan", () => {
    expect(checkActionAllowed(["power", "open_screensaver"], "openScreensaver", "1.2.0").ok).toBe(true);
    expect(checkActionAllowed(["power", "switch_hdmi"], "switchHdmi", "1.2.0").ok).toBe(true);
  });

  it("setiap perintah yang dikenal punya kemampuan wajib — tidak ada perintah yang lolos tanpa pemeriksaan", () => {
    for (const action of RELAY_ACTIONS) expect(ACTION_REQUIRES[action]).toBeTruthy();
  });
});

describe("isRelayAction", () => {
  it("mengenali perintah yang ada, menolak yang lain", () => {
    expect(isRelayAction("turnOn")).toBe(true);
    expect(isRelayAction("openScreensaver")).toBe(true);
    expect(isRelayAction("shell")).toBe(false);
    expect(isRelayAction("")).toBe(false);
    expect(isRelayAction(undefined)).toBe(false);
  });
});

describe("parseStoredCapabilities", () => {
  it("kolom kosong atau rusak dibaca sebagai kemampuan v1.1", () => {
    expect(parseStoredCapabilities(null)).toEqual(["power"]);
    expect(parseStoredCapabilities("")).toEqual(["power"]);
    expect(parseStoredCapabilities("bukan json")).toEqual(["power"]);
    expect(parseStoredCapabilities('{"a":1}')).toEqual(["power"]);
  });

  it("membaca kembali nilai yang disimpan hub", () => {
    expect(parseStoredCapabilities('["power","open_screensaver"]')).toEqual(["power", "open_screensaver"]);
  });
});

describe("validateHdmiPort", () => {
  it("hanya menerima bilangan bulat 1-4", () => {
    expect(validateHdmiPort(1)).toBe(1);
    expect(validateHdmiPort(4)).toBe(4);
    for (const bad of [0, 5, -1, 2.5, "2", "2; reboot", null, undefined, Number.NaN]) {
      expect(validateHdmiPort(bad)).toBeNull();
    }
  });
});

describe("validateAndroidPackage — nilainya berakhir di perintah am start di TV", () => {
  it("menerima nama paket Android yang sah", () => {
    expect(validateAndroidPackage("com.android.chrome")).toBe("com.android.chrome");
    expect(validateAndroidPackage("org.mozilla.tv_firefox")).toBe("org.mozilla.tv_firefox");
  });

  it("menolak apa pun yang bisa menyelipkan perintah shell", () => {
    for (const bad of ["com.x; reboot", "com.x && rm -rf /", "com.x`id`", "com.x $(id)", "com x", "'com.x'", "com.x\nreboot"]) {
      expect(validateAndroidPackage(bad)).toBeNull();
    }
  });

  it("menolak bentuk yang bukan nama paket", () => {
    for (const bad of ["chrome", ".com.x", "com..x", "1com.x", "com.1x", "", null, 42]) {
      expect(validateAndroidPackage(bad)).toBeNull();
    }
  });
});

describe("isPrivateLanIPv4", () => {
  it("menerima tiga rentang jaringan lokal", () => {
    expect(isPrivateLanIPv4("192.168.1.50")).toBe(true);
    expect(isPrivateLanIPv4("10.0.0.5")).toBe(true);
    expect(isPrivateLanIPv4("172.16.0.1")).toBe(true);
    expect(isPrivateLanIPv4("172.31.255.254")).toBe(true);
  });

  it("menolak alamat internet dan yang tepat di luar batas rentang", () => {
    for (const bad of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.1.1", "100.64.0.1", "127.0.0.1"]) {
      expect(isPrivateLanIPv4(bad)).toBe(false);
    }
  });

  it("menolak yang bukan IPv4 sah", () => {
    for (const bad of ["192.168.1.256", "192.168.1", "tv.local", "192.168.1.5; id", "", null]) {
      expect(isPrivateLanIPv4(bad)).toBe(false);
    }
  });
});

describe("Smart TV Samsung/LG (agent v1.6)", () => {
  it("jenis TV: kosong = android, selain samsung/lg ditolak", () => {
    for (const v of [undefined, null, ""]) expect(validateTvPlatform(v)).toBe("android");
    expect(validateTvPlatform("samsung")).toBe("samsung");
    expect(validateTvPlatform("lg")).toBe("lg");
    for (const v of ["sony", "Samsung", "lg; reboot", 3]) expect(validateTvPlatform(v)).toBeNull();
  });

  it("MAC dinormalkan untuk Wake-on-LAN, bentuk aneh ditolak", () => {
    expect(normalizeMac("AA-BB-CC-DD-EE-0F")).toBe("aa:bb:cc:dd:ee:0f");
    expect(normalizeMac("aabbccddee0f")).toBe("aa:bb:cc:dd:ee:0f");
    for (const v of ["00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", "aa:bb", "aa:bb:cc:dd:ee:ff; x", null]) expect(normalizeMac(v)).toBeNull();
  });

  it("agent tanpa smart_tv_lan tidak menerima perintah untuk TV Samsung/LG; Android tetap jalan", () => {
    const v15 = normalizeHandshake({ agentVersion: "1.5.0", capabilities: ["power", "open_screensaver", "switch_hdmi", "tv_info", "local_control", "tv_setup"] });
    expect(checkPlatformAllowed(v15.capabilities, "android", v15.agentVersion)).toEqual({ ok: true });
    const denied = checkPlatformAllowed(v15.capabilities, "samsung", v15.agentVersion);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toContain("1.6");
    const v16 = normalizeHandshake({ agentVersion: "1.6.0", capabilities: ["power", "smart_tv_lan"] });
    expect(v16.capabilities).toContain("smart_tv_lan");
    expect(checkPlatformAllowed(v16.capabilities, "lg", v16.agentVersion)).toEqual({ ok: true });
  });
});

describe("Smart TV VIDAA/Coocaa (agent v1.8)", () => {
  it("jenis TV vidaa & coocaa dikenal", () => {
    expect(validateTvPlatform("vidaa")).toBe("vidaa");
    expect(validateTvPlatform("coocaa")).toBe("coocaa");
    expect(isLanTvPlatform("coocaa")).toBe(true);
    expect(isLanTvPlatform("android")).toBe(false);
  });

  it("agent v1.6/v1.7 (smart_tv_lan saja) ditolak untuk VIDAA/Coocaa dengan pesan versi 1.8", () => {
    const v17 = normalizeHandshake({ agentVersion: "1.7.4", capabilities: ["power", "smart_tv_lan", "cozylife_lan"] });
    expect(checkPlatformAllowed(v17.capabilities, "samsung", v17.agentVersion)).toEqual({ ok: true });
    const denied = checkPlatformAllowed(v17.capabilities, "vidaa", v17.agentVersion);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toContain("1.8");
    const v18 = normalizeHandshake({ agentVersion: "1.8.0", capabilities: ["power", "smart_tv_lan", "smart_tv_lan2"] });
    expect(checkPlatformAllowed(v18.capabilities, "coocaa", v18.agentVersion)).toEqual({ ok: true });
  });
});
