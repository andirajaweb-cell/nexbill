import { and, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { platformLeadActivities, supportKbAnswers } from "@/db/schema";
import { MAX_SALES_ANSWERS_IN_PROMPT, SALES_ANSWER_TAG, type SalesAnswer } from "./answer-bank-rules";
import { KNOWLEDGE_GAP_PREFIX } from "./service";

/** Answer Bank penjualan di tabel support_kb_answers (tag "sales") — tanpa migrasi baru. */

const isSales = eq(supportKbAnswers.tags, SALES_ANSWER_TAG);

export async function listSalesAnswers() {
  return db
    .select({ id: supportKbAnswers.id, question: supportKbAnswers.question, answer: supportKbAnswers.answer, isActive: supportKbAnswers.isActive, createdBy: supportKbAnswers.createdBy, updatedAt: supportKbAnswers.updatedAt })
    .from(supportKbAnswers)
    .where(isSales)
    .orderBy(desc(supportKbAnswers.updatedAt));
}

export async function addSalesAnswer(a: SalesAnswer, by: string) {
  const [row] = await db.insert(supportKbAnswers).values({ ...a, tags: SALES_ANSWER_TAG, isActive: true, createdBy: by }).returning();
  return row;
}

export async function updateSalesAnswer(id: string, set: Partial<SalesAnswer> & { isActive?: boolean }) {
  const [row] = await db.update(supportKbAnswers).set({ ...set, updatedAt: new Date().toISOString() }).where(and(eq(supportKbAnswers.id, id), isSales)).returning();
  return row ?? null;
}

export async function deleteSalesAnswer(id: string) {
  await db.delete(supportKbAnswers).where(and(eq(supportKbAnswers.id, id), isSales));
}

/**
 * Tandai pertanyaan sudah dijawab / diabaikan: tag di riwayat lead diganti sehingga keluar dari daftar
 * Knowledge Gap, isinya tetap ada. Bila ditanya lagi dan bot masih belum bisa menjawab, muncul baris baru.
 */
export async function closeGaps(activityIds: string[], as: "terjawab" | "diabaikan"): Promise<number> {
  const ids = activityIds.slice(0, 500);
  if (!ids.length) return 0;
  const rows = await db
    .update(platformLeadActivities)
    .set({ content: sql`${`#gap-${as}`}::text || substr(${platformLeadActivities.content}, ${KNOWLEDGE_GAP_PREFIX.length + 1}::int)` })
    .where(and(inArray(platformLeadActivities.id, ids), ilike(platformLeadActivities.content, `${KNOWLEDGE_GAP_PREFIX}%`)))
    .returning({ id: platformLeadActivities.id });
  return rows.length;
}

let cache: { at: number; rows: SalesAnswer[] } | null = null;

/** Jawaban aktif untuk prompt bot; disimpan 2 menit. Gagal dibaca → bot tetap jalan dengan fakta bawaan. */
export async function activeSalesAnswers(): Promise<SalesAnswer[]> {
  if (cache && Date.now() - cache.at < 2 * 60_000) return cache.rows;
  try {
    const rows = await db
      .select({ question: supportKbAnswers.question, answer: supportKbAnswers.answer })
      .from(supportKbAnswers)
      .where(and(isSales, eq(supportKbAnswers.isActive, true)))
      .orderBy(desc(supportKbAnswers.updatedAt))
      .limit(MAX_SALES_ANSWERS_IN_PROMPT);
    cache = { at: Date.now(), rows };
    return rows;
  } catch (err) {
    console.error("Answer Bank penjualan tidak terbaca:", err instanceof Error ? err.message : err);
    return cache?.rows ?? [];
  }
}
