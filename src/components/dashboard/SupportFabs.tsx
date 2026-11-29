"use client";
import { usePathname } from "next/navigation";
import { QUIET_PATHS, TelegramCommunityFab } from "./TelegramCommunityFab";
import { WhatsAppSupportFab } from "./WhatsAppSupportFab";

/**
 * Tombol melayang kanan bawah dashboard: WhatsApp Support di atas, ajakan grup Telegram di bawah.
 * Ditumpuk dalam satu kolom supaya tidak saling menutupi; masing-masing bisa ditutup (X) sendiri.
 * Di Kasir (mobile) ada bar keranjang di bawah — tumpukan dinaikkan supaya tidak menutupinya.
 */
export function SupportFabs() {
  const pathname = usePathname();
  const quiet = QUIET_PATHS.some((p) => pathname?.startsWith(p));
  return (
    <div className={`fixed right-3 sm:right-5 z-40 flex flex-col items-end gap-3 print:hidden ${quiet ? "bottom-24 lg:bottom-5" : "bottom-3 sm:bottom-5"}`}>
      <WhatsAppSupportFab key={pathname ?? ""} />
      <TelegramCommunityFab />
    </div>
  );
}
