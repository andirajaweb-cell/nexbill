"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useApi } from "@/lib/api/use-api";
import { showAlert } from "@/lib/ui/dialog";
import { setPsCursorLoading } from "@/lib/ui/ps-cursor";
import "@/lib/i18n/dict-devices-guide";
import "@/lib/i18n/dict-devices-guide-detail";
import Link from "next/link";
import { Monitor, Plug, Smartphone, Tv, Wifi } from "lucide-react";
import { URL_REKOMENDASI_SMART_PLUG } from "@/lib/tv/smart-plug-need";
import { AndroidRelayGuide } from "./android-relay-guide";
import { TvAppGuide, type GuideLevel } from "./tv-app-guide";
import { SmartTvGuide } from "./smart-tv-guide";
import { CozylifeGuide } from "./cozylife-guide";
import "@/lib/i18n/dict-devices-smarttv";
import "@/lib/i18n/dict-devices-guide-levels";
import "@/lib/i18n/dict-devices-cozylife";

/**
 * NexbillAgent v1.2 (2026-09-24): SATU zip untuk semua bahasa. Agent v1.2 memuat enam bahasa dalam
 * satu .exe dan menampilkan menu bahasa saat pertama kali dijalankan (lihat nexbill-agent-dist/
 * index.js, chooseLanguage) — enam zip per bahasa seperti di v1.0 tidak lagi dibutuhkan.
 *
 * ISI ZIP HANYA EMPAT FILE: NexbillAgent.exe, adb.exe, AdbWinApi.dll, AdbWinUsbApi.dll. Jangan pernah
 * ikut memasukkan config.json, agent.lock, atau agent.log — config.json berisi TOKEN relay agent
 * outlet yang menjalankannya, dan file di public/ bisa diunduh siapa saja yang tahu alamatnya.
 *
 * Zip v1.0 & v1.2 lama masih ada di folder yang sama tapi sudah tidak ditautkan dari sini.
 * v1.4 (Kontrol Lokal saat internet putus) dibangun dengan scripts/build-agent-exe.sh.
 * v1.7 (layar Hubungkan TV, Samsung/LG, smart plug CozyLife) dibangun dari agent Windows lengkap:
 *   AGENT_SRC=../nexbill-agent-dist/index.js bash scripts/build-agent-exe.sh
 */
/**
 * Sejak 1.7.1 tombol unduh membaca public/downloads/nexbill-agent/latest-download.json yang ditulis
 * scripts/build-agent-exe.sh setiap build — tidak perlu mengubah kode ini lagi tiap rilis. Nama zip
 * berversi lengkap (NexbillAgent-1.7.1.zip) supaya browser/CDN tidak menyajikan zip versi lama.
 */
const AGENT_LATEST_JSON = "/downloads/nexbill-agent/latest-download.json";
const AGENT_DOWNLOAD_FALLBACK = { version: "1.7.4", url: "/downloads/nexbill-agent/NexbillAgent-1.7.4.zip" };

/**
 * Panduan lengkap untuk outlet (PC kasir, TV Android, masalah P01–P28, risiko). Satu file HTML
 * mandiri berisi enam bahasa; bahasa dipilih lewat ?lang= (lalu bahasa browser, lalu Indonesia),
 * dan punya tombol "Cetak / Simpan PDF" sendiri. Kode masalah P01–P28 sama di semua bahasa, jadi
 * Customer Service bisa merujuk kode yang sama apa pun bahasa outlet-nya.
 */
const FULL_GUIDE_URL = "/downloads/nexbill-agent/panduan-nexbillagent.html";

const linkButtonCls =
  "inline-block rounded-lg px-3 py-2 text-xs font-medium transition bg-white/5 border border-white/10 text-neutral-100 hover:bg-white/10 hover:border-cyan-400/40";

type SectionKey = "http" | "tuya" | "cozylife" | "ewelink" | "tv";

/**
 * Step-by-step, outlet-facing setup guide for every device protocol on this page. Lives as its
 * own component (rather than inline in page.tsx) purely because of size — four full walkthroughs
 * across 6 languages is a lot of copy. The TV section is the deep one: request a token (opens a
 * real support ticket via /api/support-chat so it lands in platform-admin's inbox — see
 * /platform-admin/relay-agents), download NexbillAgent for the outlet's own dashboard language,
 * run it once, pair the TV once, then come back and use the normal "Tambah Perangkat" form.
 */
export function DeviceSetupGuide() {
  const { t, lang } = useDashboardLang();
  const [open, setOpen] = useState<SectionKey | null>("tv");
  // Versi NexbillAgent terbaru — lihat AGENT_LATEST_JSON (file statis Vercel selalu divalidasi ulang).
  const { data: latestAgent } = useApi<{ version: string; url: string }>(AGENT_LATEST_JSON);
  const agentDownload = latestAgent?.url && latestAgent?.version ? latestAgent : AGENT_DOWNLOAD_FALLBACK;
  const [requesting, setRequesting] = useState(false);
  // Relay Agent bisa dipasang di PC Windows (NexbillAgent.exe) atau di HP Android (Termux).
  const [tvPlatform, setTvPlatform] = useState<"app" | "pc" | "android" | "smarttv">("app");
  // Tingkat detail panduan (Lengkap untuk pemula / Ringkas untuk yang sudah paham) — diingat per browser.
  const [level, setLevel] = useState<GuideLevel>("full");
  useEffect(() => {
    try {
      if (window.localStorage.getItem("nexbill.devices.guideLevel") === "quick") setLevel("quick");
    } catch {
      /* storage diblokir — tetap Lengkap */
    }
  }, []);
  const chooseLevel = (l: GuideLevel) => {
    setLevel(l);
    try {
      window.localStorage.setItem("nexbill.devices.guideLevel", l);
    } catch {
      /* storage diblokir */
    }
  };

  // Fully automatic since the /api/devices/relay-agent-token-request endpoint shipped — no
  // platform-admin action needed, the token is minted and delivered into a support ticket
  // synchronously within this one request. One token per outlet ever via this button; a second
  // click gets the backend's own "sudah pernah meminta, hubungi Customer Service" message verbatim.
  const requestToken = async () => {
    setRequesting(true);
    setPsCursorLoading(true); // demo of the "Spinning Symbols" cursor — see lib/ui/ps-cursor.ts
    try {
      const res = await fetch("/api/devices/relay-agent-token-request", { method: "POST" });
      const data = await res.json();
      if (!res.ok) return showAlert(data.error);
      showAlert(
        t(
          "devices.guide.tv.ticketSent",
          "Token Relay Agent sudah dibuat dan dikirim! Cek menu Chat/Bantuan untuk melihat tokennya, lalu lanjut ke Langkah 2 di bawah."
        )
      );
    } catch {
      showAlert(t("devices.guide.tv.ticketFailed", "Gagal mengirim permintaan. Coba lagi, atau hubungi tim NEXBILL lewat menu Chat/Bantuan."));
    } finally {
      setRequesting(false);
      setPsCursorLoading(false);
    }
  };

  // "http" (HTTP Generik) and "ewelink" (Sonoff eWeLink) are deliberately left out of this list —
  // both protocols still work for any device already set up on them (see page.tsx's
  // DeviceFormFields, which keeps their dropdown option visible only while editing such a
  // device), but they're not offered or documented as a setup path for NEW devices right now. The
  // guide content itself (below, s.key === "http" / "ewelink") is left in place, just unreachable,
  // so re-enabling either one later is a one-line change back to this array.
  const sections: { key: SectionKey; title: string }[] = [
    { key: "tuya", title: t("devices.guide.tuya.title", "Tuya Smart Life") },
    { key: "cozylife", title: t("devices.guide.cozylife.title", "Smart plug CozyLife (lewat NexbillAgent, tanpa cloud)") },
    { key: "tv", title: t("devices.guide.tv.title", "TV (Android/Google TV, Samsung, LG, VIDAA, Coocaa) via NexbillAgent") },
  ];

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-medium">{t("devices.guide.heading", "Panduan Setup Perangkat")}</h2>
        <p className="text-xs text-neutral-500">
          {t("devices.guide.subheading", "Klik salah satu jenis perangkat di bawah untuk lihat cara settingnya, langkah demi langkah.")}
        </p>
      </div>

      <div className="space-y-2">
        {sections.map((s) => (
          <div key={s.key} className="rounded-lg border border-neutral-800 overflow-hidden">
            <button
              type="button"
              className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium text-left hover:bg-white/5"
              onClick={() => setOpen(open === s.key ? null : s.key)}
            >
              <span>{s.title}</span>
              <span className="text-neutral-500 text-xs">{open === s.key ? "▲" : "▼"}</span>
            </button>

            {open === s.key && (
              <div className="px-3 pb-3 text-xs text-neutral-400 space-y-3 border-t border-neutral-800 pt-3">
                {s.key === "http" && (
                  <p>
                    {t(
                      "devices.guide.http.body",
                      'Untuk smart plug/relay yang punya URL HTTP sendiri untuk ON/OFF (mis. Shelly, Sonoff dengan firmware custom). Langkah: 1) Buka aplikasi/dashboard bawaan perangkat, cari URL untuk menyalakan dan mematikan (biasanya seperti http://192.168.1.xx/relay/0?turn=on dan .../turn=off). 2) Di sini, pilih protokol "HTTP Generik", isi kedua URL itu di kolom "URL untuk ON" dan "URL untuk OFF". 3) Simpan — coba tombol Nyalakan/Matikan di kartu perangkat untuk pastikan berhasil.'
                    )}
                  </p>
                )}

                {s.key === "tuya" && (
                  <div className="space-y-2">
                    <p>
                      {t(
                        "devices.guide.tuya.body",
                        'Untuk smart plug yang pakai aplikasi Tuya Smart / Smart Life. PENTING: outlet ini wajib punya akun Tuya Cloud API sendiri dulu (isi di Pengaturan > Integrasi Tuya Cloud API) — lihat langkah lengkapnya di Pusat Bantuan > Kontrol Perangkat. Setelah itu: 1) Pasang perangkat & hubungkan ke WiFi lewat aplikasi Tuya Smart / Smart Life seperti biasa. 2) Buka aplikasi itu, masuk ke detail perangkat > ikon pensil/Device Information, salin "Device ID"-nya. 3) Di sini, pilih protokol "Tuya Smart Life", tempel Device ID itu — kolom "Kode DP Switch" boleh dikosongkan (default switch_1). 4) Simpan dan coba tombol Nyalakan/Matikan.'
                      )}
                    </p>
                    <p className="text-amber-400/90">
                      {t(
                        "devices.guide.tuya.activationNote",
                        'Kalau tombol Nyalakan/Matikan belum berfungsi setelah Langkah 4, cek dulu: (1) sudah isi Access ID/Secret Tuya Cloud API outlet ini di Pengaturan? (2) langganan IoT Core di akun Tuya itu masih aktif (belum expired)? Kalau sudah benar tapi tetap gagal, hubungi tim NEXBILL lewat menu Chat/Bantuan.'
                      )}
                    </p>
                  </div>
                )}

                {s.key === "cozylife" && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-neutral-500">{t("devices.guide.level.label", "Tampilan panduan:")}</span>
                      <div className="flex flex-wrap gap-1 rounded-lg border border-neutral-800 bg-white/[0.02] p-1">
                        {(["full", "quick"] as const).map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => chooseLevel(l)}
                            className={`rounded-md px-2.5 py-1 text-xs ${level === l ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"}`}
                          >
                            {l === "full" ? t("devices.guide.level.full", "Lengkap — untuk pemula") : t("devices.guide.level.quick", "Ringkas — sudah paham teknologi")}
                          </button>
                        ))}
                      </div>
                    </div>
                    {level === "full" ? (
                      <CozylifeGuide level={level} />
                    ) : (
                  <div className="space-y-2">
                    <p>{t("devices.guide.cozylife.intro", "Untuk smart plug yang dipasang lewat aplikasi CozyLife. NEXBILL mengontrolnya langsung di WiFi outlet lewat NexbillAgent — tidak perlu akun cloud atau langganan apa pun.")}</p>
                    <ol className="list-decimal space-y-1 pl-4">
                      <li>{t("devices.guide.cozylife.s1", "Pasang NexbillAgent 1.7 atau lebih baru di PC kasir atau HP Android outlet (lihat bagian TV di bawah). Agent harus satu WiFi dengan smart plug.")}</li>
                      <li>{t("devices.guide.cozylife.s2", "Pasang plug di aplikasi CozyLife dan sambungkan ke WiFi 2.4 GHz outlet. Coba nyalakan/matikan sekali dari aplikasi untuk memastikan plug tersambung.")}</li>
                      <li>{t("devices.guide.cozylife.s3", "Cari IP plug di halaman router (daftar perangkat/DHCP client). Buat IP itu tetap (DHCP reservation/static lease) supaya tidak berganti setelah listrik padam.")}</li>
                      <li>{t("devices.guide.cozylife.s4", "Di Kontrol Perangkat, tambah perangkat → pilih \"Smart plug CozyLife (lewat NexbillAgent)\" → isi nama dan IP plug → Simpan.")}</li>
                      <li>{t("devices.guide.cozylife.s5", "Tekan Nyalakan/Matikan untuk menguji, lalu pasangkan perangkat ini ke unit rental. Saat internet putus, plug tetap bisa dikontrol dari Kontrol Lokal agent.")}</li>
                    </ol>
                    <p className="text-amber-400/90">{t("devices.guide.cozylife.trouble", "Kalau gagal: pastikan agent sudah versi 1.7+, plug menyala, IP benar, dan router tidak memakai AP/client isolation (perangkat WiFi harus bisa saling terhubung). Plug yang tidak memakai aplikasi CozyLife (mis. Tuya/Smart Life) pakai jenis perangkat Tuya.")}</p>
                  </div>
                    )}
                  </div>
                )}

                {s.key === "ewelink" && (
                  <p>
                    {t(
                      "devices.guide.ewelink.body",
                      'Untuk perangkat Sonoff yang pakai aplikasi eWeLink bawaan. Langkah: 1) Pasang & hubungkan perangkat ke WiFi lewat aplikasi eWeLink. 2) Di sini, pilih protokol "Sonoff eWeLink", isi nama perangkat lalu simpan — tidak ada kolom tambahan yang wajib diisi. 3) Kalau tombol Nyalakan/Matikan belum berfungsi, hubungi tim NEXBILL lewat menu Chat/Bantuan.'
                    )}
                  </p>
                )}

                {s.key === "tv" && (
                  <div className="space-y-3">
                    {/* "Pilih cara kontrol TV" — merchant awam tidak tahu harus memilih tab mana. Satu baris per
                        kondisi outlet → cara yang cocok; menekan baris membuka tab panduannya. */}
                    <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3 space-y-2">
                      <div className="text-neutral-200 font-medium">{t("devices.guide.choose.title", "Pilih cara kontrol TV yang cocok untuk outlet Anda")}</div>
                      <p className="text-neutral-500">{t("devices.guide.choose.sub", "Satu outlet boleh memakai lebih dari satu cara. Tekan salah satu untuk membuka panduannya.")}</p>
                      <div className="grid gap-1.5">
                        {(
                          [
                            { key: "app", Icon: Tv, ifText: t("devices.guide.choose.ifApp", "Android TV / Google TV yang bisa memasang aplikasi"), useText: t("devices.guide.choose.useApp", "Aplikasi NEXBILL TV — tanpa PC, tanpa HP tambahan") },
                            { key: "pc", Icon: Monitor, ifText: t("devices.guide.choose.ifPc", "Ada PC Windows di kasir yang selalu menyala"), useText: t("devices.guide.choose.usePc", "NexbillAgent di PC — semua TV dihubungkan dari satu layar") },
                            { key: "android", Icon: Smartphone, ifText: t("devices.guide.choose.ifAndroid", "Tidak ada PC, ada HP Android bekas"), useText: t("devices.guide.choose.useAndroid", "HP Android sebagai jembatan (aplikasi Termux)") },
                            { key: "smarttv", Icon: Wifi, ifText: t("devices.guide.choose.ifSmartTv", "Smart TV Samsung, LG, VIDAA (Hisense/Toshiba), atau Coocaa (Coolita OS)"), useText: t("devices.guide.choose.useSmartTv", "NexbillAgent lewat WiFi — TV standby, tidak diputus listriknya (Samsung/LG 1.6+, VIDAA/Coocaa 1.8+)") },
                          ] as const
                        ).map(({ key, Icon, ifText, useText }) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setTvPlatform(key)}
                            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition ${tvPlatform === key ? "border-cyan-400/50 bg-cyan-500/10" : "border-white/10 bg-white/[0.02] hover:border-cyan-400/30"}`}
                          >
                            <Icon size={16} className="mt-0.5 shrink-0 text-cyan-300" />
                            <span className="min-w-0">
                              <span className="block text-neutral-400">{ifText}</span>
                              <span className="block font-medium text-neutral-100">→ {useText}</span>
                            </span>
                          </button>
                        ))}
                        <Link href={URL_REKOMENDASI_SMART_PLUG} className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2 hover:border-cyan-400/30">
                          <Plug size={16} className="mt-0.5 shrink-0 text-cyan-300" />
                          <span className="min-w-0">
                            <span className="block text-neutral-400">{t("devices.guide.choose.ifPlug", "TV biasa lainnya (bukan Android, Samsung, LG, VIDAA, atau Coocaa)")}</span>
                            <span className="block font-medium text-neutral-100">→ {t("devices.guide.choose.usePlug", "Smart plug — TV menyala dan mati mengikuti aliran listrik")}</span>
                          </span>
                        </Link>
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 space-y-1">
                      <div className="text-neutral-200 font-medium">{t("devices.guide.failover.title", "Gabungkan beberapa jalur (failover otomatis)")}</div>
                      <p>
                        {t(
                          "devices.guide.failover.body",
                          "Satu unit boleh punya jalur cadangan, misalnya TV Android lewat NexbillAgent ditambah smart plug di colokan TV. Di Kontrol Perangkat, edit perangkat TV lalu pilih \"Cadangan: <smart plug>\". Saat sesi selesai NEXBILL mencoba aplikasi NEXBILL TV (bila aktif), lalu ADB atau WiFi; listrik baru diputus smart plug bila semua jalur TV gagal. Saat sesi mulai, smart plug yang tercatat mati dinyalakan dulu supaya TV bisa dibangunkan. Peringatan di kasir menyebut jalur mana yang dipakai."
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 rounded-xl border border-neutral-800 bg-white/[0.02] p-1 w-fit">
                      <button
                        type="button"
                        onClick={() => setTvPlatform("app")}
                        className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${tvPlatform === "app" ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"}`}
                      >
                        <Tv size={14} /> {t("devices.guide.tvApp.tab", "Aplikasi NEXBILL TV (paling mudah)")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTvPlatform("pc")}
                        className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${tvPlatform === "pc" ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"}`}
                      >
                        <Monitor size={14} /> {t("devices.guide.android.tabPc", "Pakai PC Windows")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTvPlatform("android")}
                        className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${tvPlatform === "android" ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"}`}
                      >
                        <Smartphone size={14} /> {t("devices.guide.android.tabAndroid", "Pakai HP Android (tanpa PC)")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTvPlatform("smarttv")}
                        className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${tvPlatform === "smarttv" ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"}`}
                      >
                        <Wifi size={14} /> {t("devices.guide.smartTv.tab", "Samsung / LG / VIDAA / Coocaa (lewat WiFi)")}
                      </button>
                    </div>

                    {(tvPlatform === "app" || tvPlatform === "android") && (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-neutral-500">{t("devices.guide.level.label", "Tampilan panduan:")}</span>
                          <div className="flex flex-wrap gap-1 rounded-lg border border-neutral-800 bg-white/[0.02] p-1">
                            {(["full", "quick"] as const).map((l) => (
                              <button
                                key={l}
                                type="button"
                                onClick={() => chooseLevel(l)}
                                className={`rounded-md px-2.5 py-1 text-xs ${level === l ? "bg-cyan-500/15 text-cyan-300" : "text-neutral-400 hover:text-neutral-200"}`}
                              >
                                {l === "full" ? t("devices.guide.level.full", "Lengkap — untuk pemula") : t("devices.guide.level.quick", "Ringkas — sudah paham teknologi")}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-[11px] text-neutral-500">{t("devices.guide.level.hint", "Isinya sama, hanya beda tingkat detail. Bingung di satu langkah? Pindah ke tampilan Lengkap.")}</p>
                      </div>
                    )}

                    {tvPlatform === "app" ? (
                      <TvAppGuide level={level} />
                    ) : tvPlatform === "smarttv" ? (
                      <SmartTvGuide />
                    ) : tvPlatform === "android" ? (
                      <AndroidRelayGuide onRequestToken={requestToken} requesting={requesting} level={level} />
                    ) : (
                    <>
                    <p>
                      {t(
                        "devices.guide.tv.intro",
                        "Untuk mengontrol Android TV / Google TV (nyalakan-matikan dari jauh) lewat aplikasi kecil bernama NexbillAgent yang jalan di PC outlet. Ikuti 5 langkah ini secara berurutan — cukup sekali saja per outlet."
                      )}
                    </p>

                    <div className="rounded-lg border border-cyan-400/30 bg-cyan-400/5 p-3 space-y-2">
                      <div className="text-neutral-200 font-medium">
                        {t("devices.guide.tv.fullGuideHeading", "Panduan Lengkap NexbillAgent")}
                      </div>
                      <p>
                        {t(
                          "devices.guide.tv.fullGuideBody",
                          "Baca dulu sebelum memasang. Berisi langkah demi langkah untuk PC kasir dan TV Android, cara mengunci IP TV, pengaturan daya TV, TV Screensaver, 28 masalah umum beserta solusinya (kode P01–P28), risiko dan cara mencegahnya, serta daftar cek harian. Tersedia dalam 6 bahasa dan bisa dicetak atau disimpan sebagai PDF."
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          className={linkButtonCls}
                          href={`${FULL_GUIDE_URL}?lang=${lang}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("devices.guide.tv.fullGuideRead", "Baca Panduan")}
                        </a>
                        <a className={linkButtonCls} href={`${FULL_GUIDE_URL}?lang=${lang}`} download={t("devices.guide.tv.fullGuideFilename", "Panduan-NexbillAgent.html")}>
                          {t("devices.guide.tv.fullGuideDownload", "Unduh Panduan")}
                        </a>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-neutral-300 font-medium">{t("devices.guide.tv.step1Heading", "Langkah 1 — Minta Token")}</div>
                      <p>
                        {t(
                          "devices.guide.tv.step1Body",
                          "Klik tombol di bawah — token dibuat otomatis dan langsung dikirim ke menu Chat/Bantuan, tidak perlu menunggu tim NEXBILL. Token ini rahasia, hanya dipakai satu kali di aplikasi NexbillAgent nanti, dan hanya bisa diminta sekali per outlet lewat tombol ini — kalau butuh token lagi (mis. TV/PC kedua), hubungi Customer Service lewat menu Chat/Bantuan."
                        )}
                      </p>
                      <Button className="text-xs" onClick={requestToken} disabled={requesting}>
                        {requesting ? t("devices.guide.tv.requesting", "Mengirim...") : t("devices.guide.tv.requestTokenButton", "Minta Token Relay Agent")}
                      </Button>
                    </div>

                    <div className="space-y-1">
                      <div className="text-neutral-300 font-medium">{t("devices.guide.tv.step2Heading", "Langkah 2 — Unduh Aplikasi NexbillAgent")}</div>
                      <p>
                        {t(
                          "devices.guide.tv.step2Body",
                          "Unduh file zip-nya, lalu extract ke folder mana saja di PC outlet. Satu file untuk semua bahasa — bahasanya dipilih saat aplikasi pertama kali dijalankan."
                        )}
                      </p>
                      <a className={linkButtonCls} href={agentDownload.url} download>
                        {t("devices.guide.tv.downloadButtonVersion", "Unduh NexbillAgent v{version}").replace("{version}", agentDownload.version)}
                      </a>
                    </div>

                    <div className="space-y-1">
                      <div className="text-neutral-300 font-medium">{t("devices.guide.tv.step3Heading", "Langkah 3 — Jalankan & Tempel Token")}</div>
                      <p>
                        {t(
                          "devices.guide.tv.step3Body",
                          "Buka folder hasil extract, jalankan NexbillAgent.exe. Browser akan membuka layar \"Hubungkan TV\" sendiri — tempel token dari Langkah 1 di sana lalu klik Simpan token (atau tempel di jendela agent). Token tersimpan otomatis, NexbillAgent menyala sendiri setiap kali PC ini login, dan pintasan \"NEXBILL - Hubungkan TV\" dibuat di Desktop."
                        )}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="text-neutral-300 font-medium">{t("devices.guide.tv.step4Heading", "Langkah 4 — Setup TV (sekali per TV)")}</div>
                      <p>
                        {t(
                          "devices.guide.tv.step4Body",
                          "Di TV: buka Settings > Device Preferences (System) > About > tekan baris versi build 7x sampai muncul \"Developer options\", lalu aktifkan \"Network debugging\". Di PC kasir, buka layar Hubungkan TV (pintasan di Desktop) dan klik \"Cari TV\" — IP tidak perlu dicatat. Klik Hubungkan pada TV-nya; layar TV menampilkan \"Allow debugging?\" — centang \"Always allow from this computer\" lalu Izinkan. Google TV / Android 11+ yang hanya punya \"Wireless debugging\": pakai bagian \"Pairing kode\" di layar yang sama."
                        )}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="text-neutral-300 font-medium">{t("devices.guide.tv.step5Heading", "Langkah 5 — Tambahkan di NEXBILL")}</div>
                      <p>
                        {t(
                          "devices.guide.tv.step5Body",
                          "Kembali ke halaman ini. TV yang sudah siap muncul di kartu \"Hubungkan TV tanpa Command Prompt\" — klik Tambahkan. Selesai — TV bisa dinyalakan/dimatikan dari dashboard ini, dan NexbillAgent menyambungkannya ulang sendiri bila TV sempat mati."
                        )}
                      </p>
                    </div>
                    </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
