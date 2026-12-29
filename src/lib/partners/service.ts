import { and, count, eq, gte, like } from "drizzle-orm";
import { db } from "@/db/client";
import { platformLeadActivities, platformLeads } from "@/db/schema";
import { addLeadActivity } from "@/lib/leads/service";
import { leadsForPhone } from "@/lib/leads/wa-bot";
import { PARTNER_CATEGORY, PARTNER_HOURLY_CAP, PARTNER_ROLES, PARTNER_TAG, partnerActivityText, type PartnerApplication } from "./rules";

const SYSTEM = { sub: null, name: "Halaman Mitra" };

/** Simpan pendaftaran mitra ke CRM. Nomor yang sudah ada tidak menggandakan lead; kiriman ulang dalam 24 jam diabaikan. */
export async function submitPartner(a: PartnerApplication, nowMs = Date.now()): Promise<"saved" | "duplicate" | "busy"> {
  const since = (ms: number) => new Date(nowMs - ms).toISOString();
  const tagged = like(platformLeadActivities.content, `${PARTNER_TAG} %`);
  const now = new Date(nowMs).toISOString();

  const [lead] = (await leadsForPhone(a.phone)).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
  if (lead) {
    const [recent] = await db.select({ id: platformLeadActivities.id }).from(platformLeadActivities).where(and(eq(platformLeadActivities.leadId, lead.id), tagged, gte(platformLeadActivities.createdAt, since(86400_000)))).limit(1);
    if (recent) return "duplicate";
  }
  const [hour] = await db.select({ n: count() }).from(platformLeadActivities).where(and(tagged, gte(platformLeadActivities.createdAt, since(3600_000))));
  if ((hour?.n ?? 0) >= PARTNER_HOURLY_CAP) return "busy";

  const followUp = { nextAction: "Hubungi calon mitra", nextFollowUpDate: new Date(nowMs + 7 * 3600_000).toISOString().slice(0, 10), updatedAt: now };
  let id = lead?.id;
  if (id) await db.update(platformLeads).set(followUp).where(eq(platformLeads.id, id));
  else {
    const [row] = await db
      .insert(platformLeads)
      .values({ source: "website", name: `${a.name} (${PARTNER_ROLES[a.role]})`, contactName: a.name, phone: a.phone, waNumber: a.phone, city: a.city, category: PARTNER_CATEGORY, status: "baru", createdAt: now, ...followUp })
      .returning({ id: platformLeads.id });
    id = row.id;
  }
  await addLeadActivity(id, "catatan", partnerActivityText(a), SYSTEM);
  return "saved";
}
