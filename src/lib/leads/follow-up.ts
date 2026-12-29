import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { platformLeadActivities, platformLeads, platformWaOutbox } from "@/db/schema";
import { FOLLOW_UP_NAME, FOLLOW_UP_TEXT, latestConsent, nextFollowUp } from "@/lib/nurture/rules";
import { botSwitchedOff, countryOfPhone, guessLang, INBOUND_PREFIX, isHumanTouch, marketingLinks, type LeadActivityLite } from "./wa-marketing-rules";
import type { loadMarketingFacts } from "./wa-marketing";

/**
 * Antrekan follow-up WhatsApp untuk prospek yang SETUJU dikabari lagi (aturan di lib/nurture/rules.ts).
 * Dipanggil proses bot tiap 30 menit; pengirimannya lewat antrean biasa (jeda acak + batas harian).
 * Matikan dengan env NURTURE_WA=off. Mengembalikan jumlah pesan yang diantrekan.
 */
export async function sweepLeadFollowUps(loadFacts: typeof loadMarketingFacts, nowMs = Date.now()): Promise<number> {
  if ((process.env.NURTURE_WA ?? "").toLowerCase() === "off") return 0;
  const leads = await db
    .select({ id: platformLeads.id, source: platformLeads.source, status: platformLeads.status, waNumber: platformLeads.waNumber, convertedOutletId: platformLeads.convertedOutletId })
    .from(platformLeads)
    .where(and(eq(platformLeads.source, "whatsapp"), inArray(platformLeads.status, ["baru", "dihubungi", "follow_up"]), isNull(platformLeads.convertedOutletId)));
  if (!leads.length) return 0;
  const ids = leads.map((l) => l.id);
  const acts = await db
    .select({ leadId: platformLeadActivities.leadId, type: platformLeadActivities.type, content: platformLeadActivities.content, createdBy: platformLeadActivities.createdBy, createdByName: platformLeadActivities.createdByName, createdAt: platformLeadActivities.createdAt })
    .from(platformLeadActivities)
    .where(inArray(platformLeadActivities.leadId, ids))
    .orderBy(asc(platformLeadActivities.createdAt));
  const byLead = new Map<string, LeadActivityLite[]>();
  for (const { leadId, ...a } of acts) byLead.set(leadId, [...(byLead.get(leadId) ?? []), a]);
  // Masih ada pesan antre atau gagal untuk lead ini → tunggu admin/bot menyelesaikannya dulu.
  const queued = new Set((await db.select({ leadId: platformWaOutbox.leadId }).from(platformWaOutbox).where(and(inArray(platformWaOutbox.leadId, ids), inArray(platformWaOutbox.status, ["pending", "sending", "failed"])))).map((r) => r.leadId));

  let n = 0;
  for (const l of leads) {
    const activities = byLead.get(l.id) ?? [];
    if (!l.waNumber || queued.has(l.id) || !latestConsent(activities)) continue;
    const isInbound = (a: { type: string; content: string }) => a.type === "whatsapp" && a.content.startsWith(INBOUND_PREFIX);
    const step = nextFollowUp({ ...l, activities, isInbound, isHuman: (a) => isHumanTouch(a as LeadActivityLite), switchedOff: botSwitchedOff(activities), nowMs });
    if (!step) continue;
    const said = activities.filter(isInbound).map((a) => a.content.slice(INBOUND_PREFIX.length)).join(" ");
    const lang = guessLang(said, countryOfPhone(l.waNumber).lang);
    const facts = await loadFacts();
    const body = FOLLOW_UP_TEXT[step][lang].replace("{trial}", String(facts.trialDays)).replace("{daftar}", marketingLinks(facts, lang).daftar);
    await db.insert(platformWaOutbox).values({ leadId: l.id, phone: l.waNumber, body, templateTitle: `${FOLLOW_UP_NAME} ${step}`, createdByName: FOLLOW_UP_NAME });
    n++;
  }
  return n;
}
