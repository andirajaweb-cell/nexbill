/**
 * Aturan program referral yang juga ditampilkan ke publik (/mitra) — MURNI tanpa database, satu sumber
 * dengan perhitungan di service.ts.
 */
export type ReferralTier = "customer" | "affiliate" | "master_partner";

/** Default recurring commission rate per tier — used only when a partner is first created or upgraded; each partner's own commissionPercent is what actually gets used at accrual time (see schema comment on referralPartners.commissionPercent). */
export const TIER_DEFAULT_PERCENT: Record<ReferralTier, number> = {
  customer: 20,
  affiliate: 27,
  master_partner: 35,
};

/** One-time discount granted to a new outlet that signs up through a valid referral code — applied to the first subscription_fee invoice only (see startCheckout in lib/subscription/service.ts). */
export const REFEREE_SIGNUP_DISCOUNT_PERCENT = 20;

/** Perkiraan komisi per bulan bila `outlets` outlet membayar `monthlyFee` penuh (setelah tagihan pertama yang didiskon). */
export function monthlyCommission(monthlyFee: number, outlets: number, percent: number = TIER_DEFAULT_PERCENT.customer): number {
  return Math.round(monthlyFee * (percent / 100)) * outlets;
}
