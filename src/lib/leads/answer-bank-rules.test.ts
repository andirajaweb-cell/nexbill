import { describe, expect, it } from "vitest";
import { MAX_SALES_ANSWERS_IN_PROMPT, parseSalesAnswer, salesAnswerLines } from "./answer-bank-rules";
import { buildN8nPayload, parseN8nResponse } from "./n8n-bridge-rules";
import { marketingSystemPrompt, type MarketingFacts } from "./wa-marketing-rules";

const FACTS: MarketingFacts = { starterPerUnit: 6000, starterMinUnits: 5, proFlat: 199000, multiDiscountPct: 20, annualMonthsCharged: 10, annualMonthsGranted: 12, aiAddonMonthly: 149000, trialDays: 30, siteUrl: "https://www.nexbill.id" };
const QA = { question: "Bisa cetak struk?", answer: "Bisa, lewat printer Bluetooth di HP Android." };

describe("Answer Bank penjualan", () => {
  it("validasi masukan admin", () => {
    expect(parseSalesAnswer(QA)).toEqual(QA);
    expect(parseSalesAnswer({ question: "", answer: "x".repeat(10) })).toHaveProperty("error");
    expect(parseSalesAnswer({ question: "Bisa cetak?", answer: "x".repeat(801) })).toHaveProperty("error");
    expect(parseSalesAnswer({ question: "Bedanya apa?", answer: "Lebih bagus dari KubikBilling" })).toHaveProperty("error");
  });
  it("masuk ke prompt hanya bila ada, dan dibatasi", () => {
    expect(marketingSystemPrompt(FACTS)).not.toContain("sudah disetujui admin");
    const p = marketingSystemPrompt({ ...FACTS, answers: [QA] });
    expect(p).toContain("- T: Bisa cetak struk?");
    expect(p.indexOf("JAWABAN RESMI TIM (")).toBeLessThan(p.indexOf("SELF-CHECK"));
    const many = Array.from({ length: 300 }, () => ({ question: "q".repeat(100), answer: "a".repeat(700) }));
    const lines = salesAnswerLines(many);
    expect(lines.length).toBeLessThan(MAX_SALES_ANSWERS_IN_PROMPT);
    expect(lines.join("").length).toBeLessThan(17_000);
  });
  it("jalur n8n: jawaban ada di prompt (tidak dobel di facts), knowledge gap diteruskan", () => {
    const payload = buildN8nPayload({
      msg: { id: "1", text: "halo", mediaOnly: false, phone: "628123", pushName: null }, lang: "id", isGreeting: false, menuChoice: null,
      lead: { id: "l", isNew: false, name: "A", status: "baru", temperature: null, city: null, unitCount: null, currentBilling: null, contactName: null },
      history: [], facts: { ...FACTS, answers: [QA] }, adminUrl: "x", model: "m", now: new Date(0),
    });
    expect(payload.ai.systemPrompt).toContain(QA.answer);
    expect(payload.facts).not.toHaveProperty("answers");
    expect(payload.ai.outputFormat).toContain("unknownQuestion");
    expect(parseN8nResponse({ reply: "Aku pastikan dulu ya", unknownQuestion: "Bisa EDC?" })?.unknownQuestion).toBe("Bisa EDC?");
    expect(parseN8nResponse({ reply: "ok" })?.unknownQuestion).toBeNull();
  });
});
