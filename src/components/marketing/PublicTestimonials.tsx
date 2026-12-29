import { publicTestimonials } from "@/lib/testimonials/service";
import { TestimonialCards } from "./TestimonialCards";

/** Untuk halaman publik yang dirender server (halaman pilar, solusi, landing iklan). */
export async function PublicTestimonials({ lang = "id" }: { lang?: "id" | "en" }) {
  return <TestimonialCards items={await publicTestimonials()} lang={lang} />;
}
