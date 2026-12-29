import { and, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { outlets, staffUsers, subscriptions } from "@/db/schema";
import { sendEmail } from "@/lib/notifications/email";
import { loadChecklist } from "@/lib/onboarding/load";
import { dueOnboardingStep, ONBOARDING_MAX_AGE_DAYS, onboardingEmail } from "./rules";
import { patchNurture, profileOf, signUnsubscribeToken } from "./preferences";

/** Email panduan trial untuk outlet yang setuju. Matikan dengan env NURTURE_EMAIL=off. Mengembalikan jumlah terkirim. */
export async function sweepOnboardingEmails(appUrl: string, nowMs = Date.now()): Promise<number> {
  if ((process.env.NURTURE_EMAIL ?? "").toLowerCase() === "off") return 0;
  const since = new Date(nowMs - ONBOARDING_MAX_AGE_DAYS * 86400_000).toISOString();
  const nowIso = new Date(nowMs).toISOString();
  const rows = await db
    .select({ id: outlets.id, name: outlets.name, profile: outlets.onboardingProfile, createdAt: outlets.createdAt, trialEndsAt: subscriptions.trialEndsAt })
    .from(outlets)
    .innerJoin(subscriptions, eq(subscriptions.outletId, outlets.id))
    .where(and(gte(outlets.createdAt, since), eq(outlets.isActive, true), isNotNull(outlets.onboardingProfile), inArray(subscriptions.status, ["trial", "pending_payment"])));
  let sent = 0;
  for (const o of rows) {
    if (o.trialEndsAt <= nowIso) continue;
    const { nurture } = profileOf(o.profile);
    const step = dueOnboardingStep(nurture, o.createdAt, nowMs);
    if (!nurture || !step) continue;
    // Hanya ke alamat yang sudah terverifikasi — jangan mengirimi orang yang emailnya dipakai orang lain.
    const [owner] = await db
      .select({ name: staffUsers.name, email: staffUsers.email })
      .from(staffUsers)
      .where(and(eq(staffUsers.outletId, o.id), eq(staffUsers.role, "owner"), eq(staffUsers.isActive, true), eq(staffUsers.emailVerified, true)))
      .limit(1);
    if (!owner?.email) continue;
    const token = encodeURIComponent(signUnsubscribeToken(o.id));
    const mail = onboardingEmail({ step, lang: nurture.lang, ownerName: owner.name, outletName: o.name, checklist: await loadChecklist(o.id), appUrl, unsubscribeUrl: `${appUrl}/berhenti-email?token=${token}` });
    const res = await sendEmail({
      to: owner.email,
      ...mail,
      headers: { "List-Unsubscribe": `<${appUrl}/api/public/email-preferences?token=${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    if (!res.sent) continue; // dicoba lagi di putaran berikutnya selama jendelanya belum lewat
    await patchNurture(o.id, (n) => ({ ...n, sent: { ...n.sent, [step]: nowIso } }));
    sent++;
  }
  return sent;
}
