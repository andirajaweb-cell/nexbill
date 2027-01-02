import { describe, expect, it } from "vitest";
import { featureForApiRequest, featureForDashboardPath, resolveEntitlements, TIER_FEATURES } from "@/lib/subscription/pricing";
import { buildCameraSource, CCTV_BRAND_IDS, CCTV_BRANDS, codecAdvice, maskSource, validateCctvDispatch, validateCctvSource, wallPage, type CameraConfig } from "./protocol";

const cam = (o: Partial<CameraConfig>): CameraConfig => ({ brand: "hikvision", ip: "192.168.1.10", port: null, username: "admin", password: "p@ss:w/rd#1'", channel: 3, mainUrl: "", subUrl: "", ...o });
const SDP = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=fingerprint:sha-256 AA\r\n";

describe("alamat kamera", () => {
  it("setiap merek menghasilkan alamat utama & sub yang lolos validasi", () => {
    for (const brand of CCTV_BRAND_IDS) {
      if (brand === "custom") continue;
      const main = buildCameraSource(cam({ brand }), "main");
      const sub = buildCameraSource(cam({ brand }), "sub");
      expect(main, brand).not.toBe(sub);
      expect(main).toContain(`192.168.1.10:${CCTV_BRANDS[brand].port}`);
      // Karakter khusus di kata sandi tidak boleh memecah alamat.
      expect(new URL(main.replace(/^[a-z]+:/, "http:")).password).toBe(encodeURIComponent("p@ss:w/rd#1'").replace(/'/g, "%27"));
    }
  });
  it("channel DVR", () => {
    expect(buildCameraSource(cam({ username: "", password: "" }), "sub")).toBe("rtsp://192.168.1.10:554/Streaming/Channels/302#backchannel=0");
    expect(buildCameraSource(cam({ brand: "xmeye", username: "", password: "" }), "main")).toBe("dvrip://192.168.1.10:34567?channel=2&subtype=0");
  });
  it("alamat khusus: sub kosong memakai alamat utama", () => {
    const c = cam({ brand: "custom", mainUrl: "rtsp://u:p@10.0.0.5/live" });
    expect(buildCameraSource(c, "sub")).toBe("rtsp://u:p@10.0.0.5/live#backchannel=0");
  });
});

describe("validateCctvSource", () => {
  it("menolak sumber yang menjalankan program, IP publik, nama host, dan templat", () => {
    for (const bad of [
      "exec:calc.exe", "ffmpeg:rtsp://192.168.1.2/a", "echo:dir", "expr:1", "file:///c:/x", "webrtc:ws://192.168.1.2/a",
      "rtsp://8.8.8.8/a", "rtsp://cam.example.com/a", "rtsp://127.0.0.1/a", "http://192.168.1.2@8.8.8.8/a", "rtsp://192.168.1.2/a#transport=ws://1.1.1.1",
      "rtsp://192.168.1.2/${SECRET}", "rtsp://192.168.1.2/a b", "rtsp://192.168.1.2:99999/a", "rtsp://192.168.1.2/a\nexec:x", "", null, 5,
    ]) expect(validateCctvSource(bad), String(bad)).toBeNull();
  });
  it("menerima alamat kamera lokal", () => {
    for (const ok of ["rtsp://admin:a%40b@192.168.1.2:554/Streaming/Channels/101", "dvrip://10.1.2.3:34567?channel=0&subtype=1", "onvif://u:p@172.16.0.9:80?subtype=0"]) expect(validateCctvSource(ok)).toBe(ok);
  });
});

it("hub hanya meneruskan parameter milik aksinya", () => {
  const source = "rtsp://192.168.1.2/a";
  expect(validateCctvDispatch("cctvTest", { source, sdp: SDP, extra: 1 })).toEqual({ ok: true, cctv: { source } });
  expect(validateCctvDispatch("cctvScan", { source })).toEqual({ ok: true, cctv: {} });
  expect(validateCctvDispatch("cctvOffer", { source, sdp: SDP })).toEqual({ ok: true, cctv: { source, sdp: SDP } });
  expect(validateCctvDispatch("cctvOffer", { source, sdp: "halo" }).ok).toBe(false);
  expect(validateCctvDispatch("cctvOffer", { source: "exec:calc", sdp: SDP }).ok).toBe(false);
});

it("kata sandi tidak ikut ke browser", () => {
  expect(maskSource("rtsp://admin:rahasia@192.168.1.2/a")).toBe("rtsp://admin:•••@192.168.1.2/a");
  expect(maskSource("tapo://rahasia@192.168.1.2")).toBe("tapo://•••@192.168.1.2");
});

it("saran codec", () => {
  expect(codecAdvice(["H264"])).toBe("ok");
  expect(codecAdvice(["H265"])).toBe("h265");
  expect(codecAdvice(["JPEG"])).toBe("unsupported");
});

it("halaman layar split", () => {
  const c = Array.from({ length: 10 }, (_, i) => i);
  expect(wallPage(c, 4, 2)).toEqual({ items: [8, 9], page: 2, pages: 3 });
  expect(wallPage(c, 16, 5)).toEqual({ items: c, page: 0, pages: 1 });
  expect(wallPage([], 4, 0)).toEqual({ items: [], page: 0, pages: 1 });
});

it("hanya paket Pro (dan masa coba)", () => {
  expect(TIER_FEATURES.starter).not.toContain("cctv");
  expect(TIER_FEATURES.pro).toContain("cctv");
  expect(resolveEntitlements({ status: "active", tier: "starter" }).features).not.toContain("cctv");
  expect(featureForDashboardPath("/dashboard/cctv")).toBe("cctv");
  expect(featureForDashboardPath("/cctv")).toBe("cctv");
  for (const [p, m] of [["/api/cctv", "GET"], ["/api/cctv/offer", "POST"], ["/api/cctv/cameras/x", "DELETE"]]) expect(featureForApiRequest(p, m)).toBe("cctv");
});
