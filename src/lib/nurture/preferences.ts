import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { outlets } from "@/db/schema";
import type { NurtureState } from "./rules";

const SECRET = process.env.JWT_SECRET || "dev-insecure-secret-change-me-in-.env";
const PURPOSE = "nurture_unsubscribe";

/** Tautan berhenti tidak kedaluwarsa — hanya bisa mematikan email panduan outlet itu, tidak memberi akses apa pun. */
export const signUnsubscribeToken = (outletId: string) => jwt.sign({ sub: outletId, purpose: PURPOSE }, SECRET);

export function verifyUnsubscribeToken(token: string): string | null {
  try {
    const d = jwt.verify(token, SECRET) as { sub?: string; purpose?: string };
    return d.purpose === PURPOSE && d.sub ? d.sub : null;
  } catch {
    return null;
  }
}

export function profileOf(raw: string | null | undefined): Record<string, unknown> & { nurture?: NurtureState; registeredAt?: string } {
  try {
    const v = JSON.parse(raw ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** Ubah bagian nurture saja, dari isi terbaru di database. false = outlet tidak ada / tidak pernah setuju. */
export async function patchNurture(outletId: string, patch: (n: NurtureState) => NurtureState): Promise<boolean> {
  const [row] = await db.select({ profile: outlets.onboardingProfile }).from(outlets).where(eq(outlets.id, outletId)).limit(1);
  const profile = profileOf(row?.profile);
  if (!profile.nurture) return false;
  await db.update(outlets).set({ onboardingProfile: JSON.stringify({ ...profile, nurture: patch(profile.nurture) }) }).where(eq(outlets.id, outletId));
  return true;
}

export const stopNurtureEmails = (outletId: string) => patchNurture(outletId, (n) => ({ ...n, stoppedAt: n.stoppedAt ?? new Date().toISOString() }));
