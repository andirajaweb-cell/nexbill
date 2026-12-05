import { describe, expect, it } from "vitest";
import { DEVICE_SETUP_ANSWERS, DEVICE_SETUP_TOPIC, SETUP_LANGS, TOPIC_LABELS, localizedSetupAnswer, topicLabelFor } from "./device-setup-answers";
import { STARTER_ANSWERS, STARTER_TOPICS } from "./starter-answers";
import { searchChunks } from "./knowledge-rules";
import { composeTier1Reply, tier1Match } from "./tiers";

const chunksFor = (lang: (typeof SETUP_LANGS)[number]) =>
  DEVICE_SETUP_ANSWERS.map((a) => ({ source: "Jawaban tim NEXBILL", title: a.question[lang], text: `${a.answer[lang]}\n(${a.keywords})`, key: a.key }));
const top = (q: string, lang: (typeof SETUP_LANGS)[number]) => (searchChunks(q, chunksFor(lang), { limit: 3 }) as ReturnType<typeof chunksFor>).map((c) => c.key);

describe("jawaban setup kontrol perangkat (6 bahasa)", () => {
  it("lengkap di 6 bahasa, rinci, key unik berawalan ds-", () => {
    const keys = DEVICE_SETUP_ANSWERS.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(DEVICE_SETUP_ANSWERS.length).toBeGreaterThanOrEqual(12);
    for (const a of DEVICE_SETUP_ANSWERS) {
      expect(a.key).toMatch(/^ds-[a-z0-9-]+$/);
      for (const l of SETUP_LANGS) {
        expect(a.question[l].length, `${a.key}.${l}`).toBeGreaterThan(10);
        expect(a.answer[l].length, `${a.key}.${l}`).toBeGreaterThan(200);
      }
    }
  });

  it("masuk ke menu bantuan (Indonesia) dengan topik sendiri", () => {
    expect(STARTER_TOPICS as readonly string[]).toContain(DEVICE_SETUP_TOPIC);
    for (const a of DEVICE_SETUP_ANSWERS) expect(STARTER_ANSWERS.find((s) => s.key === a.key)?.topic).toBe(DEVICE_SETUP_TOPIC);
  });

  it("mencakup Tuya Cloud, Smart Life di HP, Data Center Singapore, trial, dan WiFi 2.4 GHz", () => {
    const all = DEVICE_SETUP_ANSWERS.map((a) => a.answer.id).join("\n");
    for (const must of ["iot.tuya.com", "Smart Life", "Singapore", "Extend Trial", "2.4 GHz", "Access ID", "Device ID", "Link App Account", "Network debugging", "NexbillAgent"]) expect(all).toContain(must);
  });

  it("tidak menyebut pesaing", () => {
    for (const a of DEVICE_SETUP_ANSWERS) for (const l of SETUP_LANGS) expect(a.answer[l]).not.toMatch(/kula|ceco|alfsmart|xtream/i);
  });

  it("pertanyaan merchant menemukan jawaban yang tepat di beberapa bahasa", () => {
    expect(top("cara setup tuya cloud access id secret", "id")).toContain("ds-tuya-cloud");
    expect(top("setting smart plug tuya di hp smart life", "id")).toContain("ds-tuya-hp");
    expect(top("trial tuya habis perpanjang", "id")).toContain("ds-tuya-trial");
    expect(top("how to set up tuya cloud access id", "en")).toContain("ds-tuya-cloud");
    expect(top("smart plug on but tv stays in standby", "en")).toContain("ds-tv-auto-on");
    expect(top("samsung lg tv without smart plug", "en")).toContain("ds-samsung-lg");
    expect(top("install nexbill tv app android tv", "en")).toContain("ds-nexbill-tv");
  });

  it("tingkat 1 English menjawab dengan pembuka & penutup English", () => {
    const m = tier1Match("How to set up Tuya Cloud (iot.tuya.com) and get the Access ID & Secret", chunksFor("en"));
    expect(m?.chunk.title).toContain("Tuya Cloud");
    const body = composeTier1Reply(m!, { name: "Alex Tan", seed: "x", lang: "en" });
    expect(body).toContain("Alex");
    expect(body).toContain("Not solved yet");
    expect(body).not.toContain("Kak");
    expect(body).not.toMatch(/\n\(tuya cloud/); // kata kunci tidak ikut tampil
  });

  it("versi bahasa & label topik", () => {
    expect(localizedSetupAnswer("ds-tuya-hp", "th")?.question).toMatch(/Tuya/);
    expect(localizedSetupAnswer("ds-tuya-hp", "xx")?.question).toBe(DEVICE_SETUP_ANSWERS.find((a) => a.key === "ds-tuya-hp")!.question.id);
    expect(localizedSetupAnswer("bukan-ds", "en")).toBeNull();
    for (const t of STARTER_TOPICS) for (const l of SETUP_LANGS) expect(TOPIC_LABELS[t]?.[l], `${t}.${l}`).toBeTruthy();
    expect(topicLabelFor(DEVICE_SETUP_TOPIC, "en")).toBe("Device control setup (full guide)");
  });
});
