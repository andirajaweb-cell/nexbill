import type { PublicLogo } from "@/lib/customer-logos/rules";

const TITLE: Record<string, string> = {
  id: "Outlet yang memakai NEXBILL",
  en: "Outlets using NEXBILL",
  ms: "Outlet yang menggunakan NEXBILL",
  th: "ร้านที่ใช้ NEXBILL",
  fil: "Mga outlet na gumagamit ng NEXBILL",
  vi: "Các cửa hàng đang dùng NEXBILL",
};

/** Deretan logo pelanggan aktif. Kosong → tidak menampilkan apa pun. */
export function CustomerLogos({ logos, lang = "id" }: { logos: PublicLogo[]; lang?: string }) {
  if (!logos.length) return null;
  return (
    <section className="border-t border-white/5 py-14">
      <h2 className="text-center text-2xl font-bold sm:text-3xl">{TITLE[lang] ?? TITLE.en}</h2>
      <ul className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-7">
        {logos.map((l) => (
          <li key={l.logoUrl + l.name} className="flex w-24 flex-col items-center sm:w-28">
            {/* Logo unggahan merchant (Supabase): ukuran & latarnya beragam, jadi diberi alas putih seragam. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.logoUrl} alt="" width={80} height={80} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-20 w-20 rounded-2xl bg-white object-contain p-2" />
            <span className="mt-2.5 line-clamp-2 text-center text-[13px] leading-snug text-neutral-300 [overflow-wrap:anywhere]">{l.name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
