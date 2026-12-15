import { describe, expect, it } from "vitest";
import {
  INSTALL_ACTIVE_MS,
  advanceInstall,
  installActive,
  installLangOf,
  installPlan,
  installReminder,
  isInstallRequest,
  latestInstallState,
  parseKasirAnswer,
  parseStepAnswer,
  parseTvAnswer,
  serializeInstallState,
  startInstall,
  type InstallState,
} from "./wa-install-rules";

const NOW = new Date("2026-12-15T03:00:00Z");

describe("deteksi & jawaban", () => {
  it("mengenali pertanyaan cara pasang", () => {
    for (const t of ["cara pasangnya gimana kak?", "Bagaimana cara instal NEXBILL", "instalasinya susah ga?", "how to install", "setup nya gimana"]) expect(isInstallRequest(t), t).toBe(true);
    for (const t of ["berapa harganya", "halo admin", "fiturnya apa saja"]) expect(isInstallRequest(t), t).toBe(false);
  });
  it("jenis TV dari angka & kata", () => {
    expect(parseTvAnswer("1")).toBe("android");
    expect(parseTvAnswer("TV saya Samsung")).toBe("samsung");
    expect(parseTvAnswer("lg 43 inch")).toBe("lg");
    expect(parseTvAnswer("tv tabung")).toBe("regular");
    expect(parseTvAnswer("6")).toBe("unknown");
    expect(parseTvAnswer("gak tau kak")).toBe("unknown");
    expect(parseTvAnswer("polytron")).toBeNull();
  });
  it("perangkat kasir", () => {
    expect(parseKasirAnswer("2")).toBe("android");
    expect(parseKasirAnswer("pakai laptop")).toBe("pc");
    expect(parseKasirAnswer("iphone")).toBe("ios");
    expect(parseKasirAnswer("4")).toBe("unknown");
  });
  it("konfirmasi tiap langkah", () => {
    expect(parseStepAnswer("1")).toBe("done");
    expect(parseStepAnswer("Sudah kak")).toBe("done");
    expect(parseStepAnswer("2")).toBe("problem");
    expect(parseStepAnswer("belum bisa")).toBe("problem");
    expect(parseStepAnswer("3")).toBe("admin");
    expect(parseStepAnswer("0")).toBe("pause");
    expect(parseStepAnswer("nanti dulu")).toBe("pause");
    expect(parseStepAnswer("kenapa harus F-Droid?")).toBeNull();
    expect(installLangOf("ms")).toBe("id");
    expect(installLangOf("th")).toBe("en");
  });
});

describe("rencana langkah per TV & kasir", () => {
  it("Android TV → aplikasi NEXBILL TV", () => {
    expect(installPlan("android", "android")).toEqual(["register", "kasir_android", "units", "tv_app_install", "tv_app_pair", "first_session"]);
  });
  it("Samsung/LG → NexbillAgent (PC, atau HP Android)", () => {
    expect(installPlan("samsung", "pc")).toEqual(["register", "kasir_pc", "units", "samsung_lg_tv", "agent_pc", "samsung_lg_pair", "first_session"]);
    expect(installPlan("lg", "android")).toContain("agent_android");
    expect(installPlan("lg", "ios")).toContain("agent_pc");
  });
  it("TV lain → billing dulu, smart plug sesudahnya", () => {
    const p = installPlan("regular", "android");
    expect(p.indexOf("first_session")).toBeLessThan(p.indexOf("plug_prepare"));
    expect(p.at(-1)).toBe("plug_connect");
  });
});

describe("alur percakapan", () => {
  it("TV → kasir → rencana + langkah 1 → konfirmasi → langkah 2 … selesai", () => {
    let m = startInstall("id", NOW);
    expect(m.messages[0]).toMatch(/TV apa yang dipakai/);
    let s = m.state!;
    m = advanceInstall(s, "6", "id", NOW, 30)!;
    expect(m.messages[0]).toMatch(/Cara cek jenis TV/);
    m = advanceInstall(m.state!, "1", "id", NOW, 30)!;
    expect(m.state!.stage).toBe("kasir");
    m = advanceInstall(m.state!, "2", "id", NOW, 30)!;
    expect(m.state).toMatchObject({ stage: "step", tv: "android", kasir: "android", step: 0 });
    expect(m.messages[0]).toMatch(/6 langkah/);
    expect(m.messages[1]).toMatch(/Langkah 1 dari 6/);
    expect(m.messages[1]).toMatch(/nexbill\.id\/daftar/);
    expect(m.messages[1]).toMatch(/balas \*1\*/);
    s = m.state!;
    // Kendala → tips langkah itu, tetap di langkah yang sama.
    m = advanceInstall(s, "2", "id", NOW, 30)!;
    expect(m.state!.step).toBe(0);
    expect(m.messages[0]).toMatch(/Spam/);
    // Sudah → langkah 2 baru dikirim.
    m = advanceInstall(m.state!, "sudah", "id", NOW, 30)!;
    expect(m.state!.step).toBe(1);
    expect(m.messages[1]).toMatch(/Langkah 2 dari 6/);
    // Admin → dikabari, posisi tetap.
    const a = advanceInstall(m.state!, "3", "id", NOW, 30)!;
    expect(a.handoff).toMatch(/langkah 2\/6/);
    expect(a.state!.step).toBe(1);
    // Jeda → lanjut mengirim ulang langkahnya.
    const p = advanceInstall(m.state!, "0", "id", NOW, 30)!;
    expect(p.state!.stage).toBe("paused");
    const r = advanceInstall(p.state!, "lanjut", "id", NOW, 30)!;
    expect(r.messages[0]).toMatch(/Langkah 2 dari 6/);
    // Selesaikan semua langkah.
    let st = r.state!;
    for (let i = 1; i < 6; i++) {
      const x = advanceInstall(st, "1", "id", NOW, 30)!;
      st = x.state!;
      if (i === 5) {
        expect(x.finished).toBe(true);
        expect(x.messages[0]).toMatch(/Selamat/);
      }
    }
    expect(st.stage).toBe("done");
  });
  it("pertanyaan bebas di tengah langkah tidak ditangkap panduan (AI yang menjawab) + pengingat", () => {
    const s: InstallState = { v: 1, stage: "step", tv: "samsung", kasir: "pc", step: 3, at: NOW.toISOString() };
    expect(advanceInstall(s, "agent itu aman tidak?", "id", NOW, 30)).toBeNull();
    expect(installReminder(s, "id")).toMatch(/langkah 4 dari 7/);
  });
  it("state tersimpan di catatan lead, tahan restart, kedaluwarsa 7 hari", () => {
    const s: InstallState = { v: 1, stage: "step", tv: "lg", kasir: "android", step: 2, at: NOW.toISOString() };
    const content = serializeInstallState(s, "id");
    expect(content).toMatch(/langkah 3\/7/);
    const back = latestInstallState([
      { type: "catatan", content: serializeInstallState({ ...s, step: 0 }, "id"), createdAt: "2026-12-15T01:00:00Z" },
      { type: "catatan", content, createdAt: "2026-12-15T02:00:00Z" },
      { type: "whatsapp", content: "↩ 1", createdAt: "2026-12-15T02:01:00Z" },
    ]);
    expect(back).toEqual(s);
    expect(installActive(back, NOW)).toBe(true);
    expect(installActive(back, new Date(NOW.getTime() + INSTALL_ACTIVE_MS + 1000))).toBe(false);
    expect(installActive({ ...s, stage: "done" }, NOW)).toBe(false);
  });
  it("bahasa Inggris", () => {
    const m = advanceInstall({ v: 1, stage: "kasir", tv: "android", step: 0, at: NOW.toISOString() }, "1", "en", NOW, 30)!;
    expect(m.messages[1]).toMatch(/Step 1 of 6/);
  });
});
