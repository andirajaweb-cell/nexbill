import { BlogArticle, blogArticleMetadata } from "@/components/blog/BlogArticle";

// Judul, dek, tanggal, URL & pasangan hreflang: blog-data.ts ("startGuide"). Versi Inggris: src/app/en/blog/.
// Target pencarian: cara memulai bisnis rental ps, cara buka rental ps (pemula), bikin/buat rental ps, persiapan buka rental ps, tips buka rental ps, hari pertama buka rental ps.
export const metadata = blogArticleMetadata("startGuide", "id");

export default function Page() {
  return (
    <BlogArticle lang="id" articleKey="startGuide" relatedPillars={["app", "billing"]} relatedArticles={["startupCost", "billingSetup", "closeShift"]}>
      <p>
        Banyak orang membuka rental PS dengan urutan terbalik: beli konsol dulu, baru memikirkan lokasi, tarif, dan cara mencatat uang. Hasilnya, outlet ramai di minggu pertama lalu pelan-pelan bocor. Checklist ini disusun dari pengalaman mengelola outlet rental PS sendiri, dalam urutan yang sebaiknya Anda ikuti.
      </p>

      <h2>1. Riset Lokasi dan Pasar</h2>
      <ul>
        <li>Siapa calon pelanggan Anda: anak sekolah, mahasiswa, pekerja, atau keluarga? Ini menentukan jam ramai dan harga yang wajar.</li>
        <li>Datangi rental PS terdekat pada jam ramai. Catat tarif per jam, jenis konsol, kondisi tempat, dan apakah mereka sering penuh.</li>
        <li>Perhatikan akses: dekat sekolah, kampus, atau jalan yang dilewati banyak orang biasanya lebih mudah ramai.</li>
      </ul>

      <h2>2. Hitung Modal dan Titik Impas</h2>
      <p>
        Susun modal awal, biaya bulanan, dan dana cadangan dengan panduan <a href="/blog/usaha-rental-ps/modal-buka-usaha-rental-ps">rincian modal buka usaha rental PS</a>, lalu hitung jam sewa minimum per bulan dengan rumus <a href="/blog/billing-dan-operasional/bep-rental-ps">BEP rental PS</a>. Kalau target jam sewanya terasa mustahil untuk lokasi itu, ubah rencana sekarang — jangan setelah barang dibeli.
      </p>

      <h2>3. Pilih Konsol, TV, dan Jumlah Unit</h2>
      <ul>
        <li>Mulai dari jumlah unit yang bisa Anda awasi dengan baik. Lebih baik 3 unit yang selalu penuh daripada 8 unit yang setengahnya kosong.</li>
        <li>Campuran PS4 dan sedikit PS5 sering jadi kompromi yang baik antara modal dan daya tarik.</li>
        <li>Saat memilih TV, pikirkan sejak awal bagaimana TV akan dinyalakan dan dimatikan sesuai waktu sewa. Android TV atau TV Samsung/LG bisa dikontrol otomatis tanpa alat tambahan; TV biasa memerlukan smart plug.</li>
      </ul>

      <h2>4. Tata Ruang dan Kelistrikan</h2>
      <ul>
        <li>Beri jarak antar bilik supaya suara tidak saling mengganggu dan kasir bisa melihat semua unit.</li>
        <li>Cek daya listrik. Banyak konsol, TV, dan pendingin ruangan menyala bersamaan berjam-jam; hindari stop kontak bertumpuk.</li>
        <li>Siapkan sirkulasi udara — konsol yang panas lebih cepat rusak.</li>
        <li>Pastikan WiFi menjangkau semua bilik bila memakai TV pintar atau smart plug.</li>
      </ul>

      <h2>5. Tentukan Tarif dan Paket</h2>
      <p>
        Tarif per jam, paket hemat (misalnya 3 jam), harga member, dan tarif malam perlu ditetapkan sebelum buka dan ditulis jelas di tempat. Panduannya ada di <a href="/blog/billing-dan-operasional/cara-hitung-tarif-sewa-ps">cara menghitung tarif sewa PS</a>.
      </p>

      <h2>6. Siapkan Cara Mencatat Sewa dan Kas</h2>
      <p>
        Ini bagian yang paling sering diremehkan. Ada tiga pilihan umum:
      </p>
      <ul>
        <li><strong>Buku dan stopwatch</strong> — murah, tapi rawan salah hitung durasi dan sulit dicek ulang.</li>
        <li><strong>Timer terpisah per unit</strong> — waktu lebih tertib, tapi pencatatan uang, member, dan laporan tetap manual.</li>
        <li><strong>Sistem billing rental PS</strong> — durasi dan tagihan dihitung otomatis, TV bisa mati sendiri saat waktu habis, dan laporan shift tersusun sendiri. Cara memasangnya dijelaskan di <a href="/blog/usaha-rental-ps/cara-pasang-billing-rental-ps">cara pasang billing rental PS</a>.</li>
      </ul>

      <h2>7. Aturan Kasir dan Tata Tertib Pelanggan</h2>
      <ul>
        <li>Siapa yang boleh memulai dan mengakhiri sesi, dan bagaimana menangani tambah waktu.</li>
        <li>Aturan deposit atau jaminan bila ada.</li>
        <li>Aturan kerusakan stik dan barang.</li>
        <li>Cara tutup shift: hitung uang fisik dan cocokkan dengan catatan — lihat <a href="/blog/billing-dan-operasional/cara-tutup-shift-kasir-rental-ps">cara tutup shift kasir rental PS</a>.</li>
      </ul>

      <h2>8. Uji Coba dan Hari Pertama Buka</h2>
      <ul>
        <li>Sehari sebelum buka, jalankan uji coba: nyalakan semua unit bersamaan, cek listrik, internet, suara, dan stik.</li>
        <li>Lakukan simulasi sesi pendek di setiap unit untuk memastikan timer dan tagihan benar.</li>
        <li>Di hari pertama, catat jam-jam ramai dan unit yang paling dicari. Data ini menjadi dasar promo dan penambahan unit.</li>
        <li>Siapkan cara pelanggan menghubungi Anda: nomor WhatsApp, lokasi di Google Maps, dan bila memungkinkan booking online.</li>
      </ul>

      <h2>Ringkasan Checklist</h2>
      <ul>
        <li>Lokasi dan pasar sudah dicek langsung.</li>
        <li>Modal, biaya bulanan, dana cadangan, dan BEP sudah dihitung.</li>
        <li>Jumlah unit, jenis konsol, dan jenis TV sudah dipilih.</li>
        <li>Listrik, ventilasi, dan WiFi sudah siap.</li>
        <li>Tarif dan aturan tertulis jelas.</li>
        <li>Cara mencatat sewa dan kas sudah diuji sebelum buka.</li>
      </ul>
    </BlogArticle>
  );
}
