import { BlogArticle, blogArticleMetadata } from "@/components/blog/BlogArticle";

// Judul, dek, tanggal, URL & pasangan hreflang: blog-data.ts ("startupCost"). Versi Inggris: src/app/en/blog/.
// Target pencarian: modal buka rental ps, biaya buka rental ps4/ps3, rincian usaha rental ps, buka rental ps modal berapa, paket usaha playstation.
export const metadata = blogArticleMetadata("startupCost", "id");

export default function Page() {
  return (
    <BlogArticle lang="id" articleKey="startupCost" relatedPillars={["billing", "app"]} relatedArticles={["startGuide", "breakEven", "pricing"]}>
      <p>
        Pertanyaan paling sering dari calon pemilik rental PS adalah &ldquo;buka rental PS modal berapa?&rdquo;. Jawaban jujurnya: tidak ada satu angka yang berlaku untuk semua orang. Modal ditentukan oleh tiga hal — <strong>berapa unit</strong> yang mau dibuka, <strong>generasi konsol</strong> (PS3, PS4, atau PS5), dan <strong>tempat</strong> (rumah sendiri atau sewa ruko). Artikel ini membantu Anda menyusun angka sendiri, bukan meniru angka orang lain.
      </p>

      <h2>Dua Jenis Biaya: Modal Awal dan Biaya Bulanan</h2>
      <p>
        Banyak rencana rental PS gagal bukan karena modal awal kurang, tapi karena biaya bulanan tidak dihitung sejak awal. Pisahkan keduanya:
      </p>
      <ul>
        <li><strong>Modal awal (sekali keluar)</strong> — dibelanjakan sebelum hari pertama buka.</li>
        <li><strong>Biaya bulanan (berulang)</strong> — harus tertutup pendapatan setiap bulan, ramai atau sepi.</li>
      </ul>

      <h2>Rincian Pos Modal Awal per Unit</h2>
      <p>Satu &ldquo;unit&rdquo; rental PS biasanya terdiri dari:</p>
      <ul>
        <li><strong>Konsol</strong> — PS3, PS4, atau PS5. Ini pos terbesar. Konsol bekas jauh lebih murah, tapi periksa kondisi kipas, port HDMI, dan riwayat servis.</li>
        <li><strong>TV atau monitor</strong> — ukuran 32&ndash;43 inci umum dipakai. Jenis TV juga menentukan cara kontrol otomatis nanti (lihat bagian billing di bawah).</li>
        <li><strong>Stik tambahan</strong> — minimal 2 stik per unit; siapkan cadangan karena stik paling cepat rusak.</li>
        <li><strong>Game</strong> — digital (akun) atau kaset/disk. Hitung game populer yang memang dicari pelanggan di daerah Anda.</li>
        <li><strong>Meja/bilik, kursi, kabel, stop kontak</strong> — termasuk kabel HDMI cadangan.</li>
      </ul>
      <p>Lalu ada pos <strong>sekali untuk seluruh outlet</strong>:</p>
      <ul>
        <li>Renovasi ringan, penerangan, kipas atau AC, dan papan nama.</li>
        <li>Router WiFi dan koneksi internet (dibutuhkan untuk billing, booking online, dan pembayaran QRIS).</li>
        <li>HP Android atau komputer untuk kasir, printer struk thermal (opsional).</li>
        <li>Stok awal makanan dan minuman bila menjual F&amp;B.</li>
        <li>Deposit sewa tempat bila tidak memakai rumah sendiri.</li>
      </ul>

      <h2>Rincian Biaya Bulanan</h2>
      <ul>
        <li>Sewa tempat (bila menyewa).</li>
        <li>Listrik — konsol, TV, dan pendingin ruangan menyala berjam-jam setiap hari.</li>
        <li>Internet.</li>
        <li>Gaji penjaga atau kasir bila tidak dijaga sendiri.</li>
        <li>Perawatan: stik pengganti, thermal paste, pembersihan debu, servis.</li>
        <li>Langganan game atau sistem kasir/billing.</li>
      </ul>

      <h2>Contoh Cara Menghitung untuk 4 Unit</h2>
      <p>
        <em>Angka di bawah ini hanya ilustrasi untuk menunjukkan cara hitungnya — harga konsol, TV, dan sewa tempat berbeda di tiap kota dan berubah dari waktu ke waktu. Ganti dengan harga yang Anda cek sendiri di toko atau marketplace.</em>
      </p>
      <p>Susun tabel sederhana seperti ini:</p>
      <ul>
        <li>Modal per unit = harga konsol + TV + stik tambahan + game + meja/kabel.</li>
        <li>Modal unit total = modal per unit × 4.</li>
        <li>Modal outlet = renovasi + router + perangkat kasir + stok F&amp;B + deposit tempat.</li>
        <li><strong>Total modal awal = modal unit total + modal outlet + dana cadangan 2&ndash;3 bulan biaya bulanan.</strong></li>
      </ul>
      <p>
        Dana cadangan sering dilupakan, padahal bulan-bulan pertama biasanya belum ramai. Tanpa cadangan, satu bulan sepi bisa memaksa Anda menjual unit.
      </p>

      <h2>PS3, PS4, atau PS5: Mana yang Lebih Masuk Akal?</h2>
      <ul>
        <li><strong>PS3</strong> — modal paling kecil, cocok untuk pasar harga murah dan pelanggan anak-anak. Pilihan game baru terbatas dan unit tua lebih sering perlu servis.</li>
        <li><strong>PS4</strong> — pilihan paling seimbang untuk kebanyakan rental: gamenya masih banyak dicari, harga unit bekas sudah terjangkau.</li>
        <li><strong>PS5</strong> — modal paling besar, tapi tarif per jam bisa lebih tinggi dan menarik pelanggan yang mencari game terbaru. Banyak outlet memulai dengan campuran: beberapa PS4 plus satu atau dua PS5.</li>
      </ul>
      <p>
        Selisih tarif antar generasi perlu diatur supaya kedua jenis unit tetap laku — lihat <a href="/blog/billing-dan-operasional/harga-sewa-ps4-vs-ps5">cara menentukan harga sewa PS4 vs PS5</a>.
      </p>

      <h2>Berapa Lama Balik Modal?</h2>
      <p>
        Setelah total modal dan biaya bulanan diketahui, hitung berapa jam sewa per bulan yang dibutuhkan supaya impas. Rumus dan contoh simulasinya ada di artikel <a href="/blog/billing-dan-operasional/bep-rental-ps">BEP rental PS</a>. Dari situ Anda bisa menilai: apakah target jam sewa itu realistis untuk lokasi Anda?
      </p>

      <h2>Cara Menekan Modal Tanpa Mengorbankan Pelanggan</h2>
      <ul>
        <li><strong>Mulai dari sedikit unit</strong> dan tambah setelah data pemakaian menunjukkan unit sering penuh.</li>
        <li><strong>Pakai HP Android sebagai kasir</strong> — tidak wajib membeli komputer.</li>
        <li><strong>Pilih TV yang mudah dikontrol otomatis.</strong> Android TV atau TV Samsung/LG bisa dimatikan otomatis tanpa alat tambahan; TV biasa butuh smart plug.</li>
        <li><strong>Jangan bocor sejak awal.</strong> Kebocoran kas dari hitungan durasi manual sering lebih besar dari selisih harga barang yang Anda tawar. Baca <a href="/blog/billing-dan-operasional/kesalahan-kasir-rental-ps">5 kesalahan kasir rental PS</a>.</li>
      </ul>

      <h2>Checklist Sebelum Belanja</h2>
      <ul>
        <li>Sudah tahu target pelanggan dan harga sewa rata-rata di sekitar lokasi.</li>
        <li>Sudah punya tabel modal awal + biaya bulanan + dana cadangan.</li>
        <li>Sudah menghitung BEP dan jam sewa minimum per bulan.</li>
        <li>Sudah memutuskan cara mencatat sewa dan kas — manual atau dengan <a href="/billing-rental-ps">sistem billing rental PS</a>.</li>
      </ul>
      <p>
        Langkah berikutnya setelah modal siap: ikuti <a href="/blog/usaha-rental-ps/cara-memulai-usaha-rental-ps">checklist cara memulai usaha rental PS</a> dari persiapan sampai hari pertama buka.
      </p>
    </BlogArticle>
  );
}
