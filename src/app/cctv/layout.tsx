import type { Metadata } from "next";
import { PlanFeatureGate } from "@/components/dashboard/PlanFeatureGate";
import { SubscriptionGate } from "@/components/dashboard/SubscriptionGate";
import { AuthProvider } from "@/lib/auth/client";
import { DashboardLangProvider } from "@/lib/i18n/dashboard-lang";

export const metadata: Metadata = { title: "CCTV — NEXBILL", robots: { index: false, follow: false } };

/** Layar CCTV di jendela sendiri (monitor kedua / TV ruang owner) — tanpa sidebar & popup dashboard. */
export default function CctvWindowLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <DashboardLangProvider>
        <div className="h-[100dvh] w-full overflow-auto bg-black text-neutral-100">
          <SubscriptionGate>
            <PlanFeatureGate>{children}</PlanFeatureGate>
          </SubscriptionGate>
        </div>
      </DashboardLangProvider>
    </AuthProvider>
  );
}
