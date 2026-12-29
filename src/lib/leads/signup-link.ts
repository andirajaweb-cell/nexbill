import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { outlets, platformLeads } from "@/db/schema";
import { attributionOfProfile, describeSignupSource, type SignupAttribution } from "@/lib/analytics/attribution";
import { normalizePhone } from "@/lib/whatsapp-support/rules";
import { LEAD_STATUS_LABEL } from "./constants";
import { addLeadActivity } from "./service";
import { isCustomerPayment, pickLeadForOutlet, statusAfterSignup } from "./signup-rules";
import { phoneVariants } from "./wa-bot-rules";

const SYSTEM = { sub: null, name: "Sistem (otomatis)" };

async function candidatesByPhone(phone: string | null) {
  if (!phone) return [];
  return db
    .select({ id: platformLeads.id, source: platformLeads.source, status: platformLeads.status, convertedOutletId: platformLeads.convertedOutletId, updatedAt: platformLeads.updatedAt, contactName: platformLeads.contactName, unitCount: platformLeads.unitCount })
    .from(platformLeads)
    .where(or(eq(platformLeads.waNumber, phone), inArray(sql<string>`regexp_replace(coalesce(${platformLeads.phone}, ''), '[^0-9]', '', 'g')`, phoneVariants(phone))));
}

/**
 * Outlet baru mendaftar → CRM: lead dengan nomor yang sama naik ke "Trial" dan ditautkan; bila belum
 * ada, lead sumber "website" dibuat. Tidak pernah melempar — pendaftaran tidak boleh gagal karena CRM.
 */
export async function linkSignupToLead(input: { outletId: string; outletName: string; ownerName: string; phone: string | null; address: string | null; units: number; attribution: SignupAttribution | null }): Promise<void> {
  try {
    const now = new Date().toISOString();
    const phone = normalizePhone(input.phone);
    const source = `Mendaftar trial sebagai "${input.outletName}". Sumber: ${describeSignupSource(input.attribution)}`;
    const lead = pickLeadForOutlet(await candidatesByPhone(phone), input.outletId);
    if (lead) {
      const status = statusAfterSignup(lead.status);
      await db
        .update(platformLeads)
        .set({
          status,
          temperature: "hot",
          convertedOutletId: input.outletId,
          ...(lead.contactName ? {} : { contactName: input.ownerName }),
          ...(lead.unitCount || !input.units ? {} : { unitCount: input.units }),
          nextAction: "Bantu setup trial",
          updatedAt: now,
        })
        .where(eq(platformLeads.id, lead.id));
      const move = status !== lead.status ? `${LEAD_STATUS_LABEL[lead.status]} → ${LEAD_STATUS_LABEL[status]}. ` : "";
      await addLeadActivity(lead.id, "status", `${move}${source}`, SYSTEM);
      return;
    }
    const [row] = await db
      .insert(platformLeads)
      .values({
        source: "website",
        name: input.outletName,
        contactName: input.ownerName,
        phone: input.phone?.trim() || null,
        waNumber: phone,
        address: input.address?.trim() || null,
        category: "Rental PS",
        status: "trial",
        temperature: "hot",
        unitCount: input.units || null,
        convertedOutletId: input.outletId,
        nextAction: "Bantu setup trial",
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: platformLeads.id });
    await addLeadActivity(row.id, "status", source, SYSTEM);
  } catch (err) {
    console.error("[leads] gagal menautkan pendaftaran ke CRM:", err);
  }
}

/** Tagihan langganan lunas → lead outlet itu jadi "Closing (Jadi Pelanggan)". Idempoten; tidak pernah melempar. */
export async function closeLeadOnPayment(invoice: { outletId: string; type: string; amount: number; invoiceNumber: string }): Promise<void> {
  if (!isCustomerPayment(invoice)) return;
  try {
    let linked = await db.select({ id: platformLeads.id, status: platformLeads.status }).from(platformLeads).where(eq(platformLeads.convertedOutletId, invoice.outletId));
    if (!linked.length) {
      // Outlet yang mendaftar sebelum penyambungan ini ada: cocokkan lewat nomor HP outlet.
      const [o] = await db.select({ phone: outlets.phone, profile: outlets.onboardingProfile }).from(outlets).where(eq(outlets.id, invoice.outletId)).limit(1);
      const lead = pickLeadForOutlet(await candidatesByPhone(normalizePhone(o?.phone)), invoice.outletId);
      if (!lead) return;
      await db.update(platformLeads).set({ convertedOutletId: invoice.outletId }).where(and(eq(platformLeads.id, lead.id), isNull(platformLeads.convertedOutletId)));
      await addLeadActivity(lead.id, "catatan", `Ditautkan ke outlet lewat nomor HP. Sumber: ${describeSignupSource(attributionOfProfile(o?.profile))}`, SYSTEM);
      linked = [{ id: lead.id, status: lead.status }];
    }
    for (const l of linked) {
      if (l.status === "closing") continue;
      await db.update(platformLeads).set({ status: "closing", nextAction: null, nextFollowUpDate: null, updatedAt: new Date().toISOString() }).where(eq(platformLeads.id, l.id));
      await addLeadActivity(l.id, "status", `${LEAD_STATUS_LABEL[l.status]} → ${LEAD_STATUS_LABEL.closing}. Tagihan ${invoice.invoiceNumber} lunas`, SYSTEM);
    }
  } catch (err) {
    console.error("[leads] gagal memperbarui CRM setelah pembayaran:", err);
  }
}
