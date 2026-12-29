import type { Metadata } from "next";
import { AdsCards, AdsChecklist, AdsLanding, AdsSection, AdsSteps, waCta } from "@/components/landing/AdsLanding";
import { monthlyCommission, REFEREE_SIGNUP_DISCOUNT_PERCENT, TIER_DEFAULT_PERCENT } from "@/lib/referral/terms";
import { SITE_URL } from "@/lib/site-config";
import { DEFAULT_PRICING } from "@/lib/subscription/pricing";
import { PartnerForm } from "./PartnerForm";

// Halaman publik program referral & mitra (G12, 2026-12-29). Semua angka dari lib/referral/terms.ts &
// lib/subscription/pricing.ts — sama dengan yang dipakai menghitung komisi.
export const metadata: Metadata = {
  title: "Program Mitra & Referral Rental PS",
  description: "Kenalkan NEXBILL ke pemilik rental PS dan dapat komisi setiap mereka membayar langganan. Untuk teknisi, penjual konsol, komunitas, dan kreator.",
  alternates: { canonical: `${SITE_URL}/mitra` },
  openGraph: { title: "Program mitra & referral NEXBILL", description: "Komisi berulang untuk setiap rental PS yang berlangganan lewat Anda.", url: `${SITE_URL}/mitra` },
};

const PCT = TIER_DEFAULT_PERCENT.customer;
const rp = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
const PRO = DEFAULT_PRICING.proFlat;
const STARTER_10 = DEFAULT_PRICING.starterPerUnit * 10;

const FAQ = [
  { q: "Apakah harus punya rental PS?", a: "Tidak. Anda hanya perlu akun NEXBILL supaya punya kode referral dan bisa melihat komisinya. Menu Referral tetap bisa dibuka walau masa coba gratis sudah berakhir dan Anda tidak berlangganan." },
  { q: "Kapan komisi masuk?", a: "Setiap kali tagihan langganan outlet yang Anda ajak lunas, saldo komisi Anda bertambah. Pencairan dilakukan tim NEXBILL seminggu sekali setiap Senin ke rekening bank Anda. Isi rekeningnya di menu Pengaturan selama masa coba, atau kirimkan ke tim NEXBILL." },
  { q: "Sampai kapan komisinya?", a: "Selama outlet itu terus membayar langganan dan kemitraan Anda aktif. Bila mereka berhenti, komisinya ikut berhenti." },
  { q: "Apakah masa coba gratis menghasilkan komisi?", a: "Belum. Komisi baru dihitung dari tagihan langganan yang benar-benar dibayar. Pembelian perangkat dan add-on tidak termasuk." },
  { q: "Bagaimana NEXBILL tahu outlet itu dari saya?", a: "Dari kode referral Anda. Pastikan mereka mendaftar lewat tautan Anda (berisi kode di belakang alamatnya), karena kode dicatat saat pendaftaran." },
  { q: "Bisa dapat komisi lebih besar?", a: "Bisa. Mitra yang aktif membawa pelanggan bisa dinaikkan ke tingkat komisi yang lebih tinggi. Tingkatnya ditentukan tim NEXBILL." },
];

export default function MitraPage() {
  return (
    <AdsLanding
      current="mitra"
      breadcrumb="Program Mitra"
      kicker="Mitra & Referral"
      h1="Kenalkan NEXBILL ke rental PS, dapat komisi setiap mereka berlangganan"
      lede={`Anda dapat ${PCT}% dari setiap tagihan langganan yang dibayar outlet yang Anda ajak. Outlet itu dapat potongan ${REFEREE_SIGNUP_DISCOUNT_PERCENT}% untuk tagihan pertamanya.`}
      primaryCta={{ label: "Daftar jadi mitra", href: "#daftar-mitra" }}
      secondaryCta={waCta("Tanya soal kemitraan", "Halo Admin NEXBILL, saya ingin tanya soal program mitra NEXBILL. Nama saya: ")}
      trust={["Tanpa biaya pendaftaran", "Komisi terlihat di dashboard", "Dicairkan setiap Senin"]}
      faqTitle="Pertanyaan soal program mitra"
      faq={FAQ}
    >
      <AdsSection kicker="Cocok untuk" title="Anda yang sering bertemu pemilik rental PS">
        <AdsCards
          items={[
            { title: "Teknisi & servis konsol", desc: "Anda sudah datang ke outletnya. Saat pemilik mengeluh TV harus dimatikan satu-satu atau kas selisih, Anda punya jawabannya." },
            { title: "Penjual konsol & aksesoris", desc: "Pembeli yang memborong beberapa unit biasanya sedang membuka rental dan belum punya sistem kasir." },
            { title: "Komunitas & penyelenggara turnamen", desc: "Bagikan kode ke pemilik rental di jaringan Anda, misalnya tempat turnamen digelar." },
            { title: "Kreator konten", desc: "Buat ulasan atau panduan usaha rental, lalu sertakan tautan referral Anda. Sampaikan ke penonton bahwa tautan itu memberi Anda komisi." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Hitungannya" title="Berapa komisinya?" sub={`Contoh perhitungan dengan komisi ${PCT}%, bila outlet membayar bulanan. Ini ilustrasi, bukan janji penghasilan.`}>
        <div className="max-w-3xl overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-left text-[15px]">
            <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3">Outlet yang berlangganan</th>
                <th className="px-4 py-3">Tagihan/bulan</th>
                <th className="px-4 py-3">Komisi/bulan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-neutral-300">
              {[
                { label: "1 outlet paket Pro", fee: PRO, n: 1 },
                { label: "5 outlet paket Pro", fee: PRO, n: 5 },
                { label: "1 outlet Starter 10 unit", fee: STARTER_10, n: 1 },
              ].map((r) => (
                <tr key={r.label}>
                  <td className="px-4 py-3">{r.label}</td>
                  <td className="px-4 py-3">{rp(r.fee * r.n)}</td>
                  <td className="px-4 py-3 font-semibold text-emerald-300">{rp(monthlyCommission(r.fee, r.n))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-2xl text-sm text-neutral-500">Komisi tagihan pertama lebih kecil karena dihitung setelah potongan {REFEREE_SIGNUP_DISCOUNT_PERCENT}% untuk outlet baru.</p>
      </AdsSection>

      <AdsSection kicker="Cara kerja" title="Tiga langkah">
        <AdsSteps
          steps={[
            { title: "Daftar dan buat akun", desc: "Isi formulir di bawah, lalu buat akun NEXBILL. Kode dan tautan referral Anda ada di menu Referral." },
            { title: "Bagikan tautannya", desc: "Pemilik rental mendaftar lewat tautan Anda dan mencoba gratis 30 hari. Setup dibantu tim NEXBILL, Anda tidak perlu menjadi teknisinya." },
            { title: "Pantau dan terima komisi", desc: "Status tiap outlet, komisi, dan riwayat pencairan terlihat di dashboard." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Aturan main" title="Supaya sama-sama jelas">
        <AdsChecklist
          items={[
            "Tidak boleh memakai kode sendiri untuk outlet sendiri.",
            "Jangan menjanjikan fitur atau harga yang tidak ada di nexbill.id.",
            "Jangan mengirim pesan massal ke nomor yang tidak Anda kenal.",
            "Kemitraan bisa dihentikan bila aturan ini dilanggar.",
          ]}
        />
      </AdsSection>

      <AdsSection id="daftar-mitra" kicker="Pendaftaran" title="Daftar jadi mitra NEXBILL" sub="Tim kami akan menghubungi Anda lewat WhatsApp.">
        <PartnerForm />
      </AdsSection>
    </AdsLanding>
  );
}
