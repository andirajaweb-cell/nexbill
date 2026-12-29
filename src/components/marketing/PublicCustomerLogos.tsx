import { publicCustomerLogos } from "@/lib/customer-logos/service";
import { CustomerLogos } from "./CustomerLogos";

/** Untuk halaman publik yang dirender server (halaman pilar & solusi). */
export async function PublicCustomerLogos({ lang = "id" }: { lang?: "id" | "en" }) {
  return <CustomerLogos logos={await publicCustomerLogos()} lang={lang} />;
}
