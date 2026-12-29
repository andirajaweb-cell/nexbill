import { mentionsCompetitor } from "@/lib/seo/rules";

/** Answer Bank penjualan (G4) — aturan MURNI, dipakai server, halaman admin, dan prompt bot. */

/** Tag baris Answer Bank penjualan di support_kb_answers — dipisahkan dari jawaban support merchant. */
export const SALES_ANSWER_TAG = "sales";
export const MAX_SALES_ANSWERS_IN_PROMPT = 80;
const MAX_PROMPT_CHARS = 16_000;
export const MAX_SALES_ANSWER_CHARS = 800;

export interface SalesAnswer {
  question: string;
  answer: string;
}

/** Validasi masukan admin; mengembalikan pesan galat atau data bersih. */
export function parseSalesAnswer(body: Record<string, unknown>): { error: string } | SalesAnswer {
  const question = String(body.question ?? "").replace(/\s+/g, " ").trim();
  const answer = String(body.answer ?? "").trim();
  if (question.length < 5) return { error: "Pertanyaan wajib diisi." };
  if (answer.length < 5) return { error: "Jawaban wajib diisi." };
  if (answer.length > MAX_SALES_ANSWER_CHARS) return { error: `Jawaban maksimal ${MAX_SALES_ANSWER_CHARS} karakter supaya bot tetap ringkas.` };
  if (mentionsCompetitor([answer])) return { error: "Jawaban menyebut nama pesaing. Jelaskan kelebihan NEXBILL tanpa menyebut merek lain." };
  return { question: question.slice(0, 300), answer };
}

/** Baris prompt "JAWABAN RESMI TIM"; kosong bila belum ada jawaban. Dibatasi supaya biaya AI terkendali. */
export function salesAnswerLines(answers: readonly SalesAnswer[] | undefined): string[] {
  const out: string[] = [];
  let used = 0;
  for (const a of (answers ?? []).slice(0, MAX_SALES_ANSWERS_IN_PROMPT)) {
    const line = `- T: ${a.question.replace(/\s+/g, " ")}\n  J: ${a.answer.replace(/\s+/g, " ")}`;
    if (used + line.length > MAX_PROMPT_CHARS) break;
    used += line.length;
    out.push(line);
  }
  if (!out.length) return [];
  return [
    "JAWABAN RESMI TIM (sudah disetujui admin — diperlakukan sama dengan FAKTA; sampaikan dengan gaya bicaramu sendiri. Bila angka harga di sini berbeda dengan FAKTA HARGA, pakai FAKTA HARGA):",
    ...out,
    "",
  ];
}
