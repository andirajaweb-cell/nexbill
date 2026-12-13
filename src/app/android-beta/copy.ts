/** Teks halaman /android-beta (uji tertutup aplikasi Android) — 6 bahasa. {email} di pesan WhatsApp diisi sendiri oleh pengguna. */
export type BetaLang = "id" | "en" | "ms" | "th" | "fil" | "vi";
export const BETA_LANGS: BetaLang[] = ["id", "en", "ms", "th", "fil", "vi"];

export interface BetaCopy {
  title: string;
  intro: string;
  step1Title: string;
  step1Group: string;
  step1GroupButton: string;
  step1Admin: string;
  step1AdminButton: string;
  step1AdminMessage: string;
  step2Title: string;
  step2Body: string;
  step2Button: string;
  step3Title: string;
  step3Body: string;
  step3Button: string;
  step4Title: string;
  step4Body: string;
  troubleTitle: string;
  trouble: string[];
  browserNote: string;
  back: string;
}

export const BETA_COPY: Record<BetaLang, BetaCopy> = {
  id: {
    title: "Pasang Aplikasi Android NEXBILL (Uji Tertutup)",
    intro: "Aplikasi Android NEXBILL sedang dalam uji tertutup di Google Play. Google hanya membuka aplikasinya untuk akun yang sudah terdaftar sebagai penguji, jadi ikuti langkah di bawah dengan akun Google yang SAMA dengan Play Store di HP Anda.",
    step1Title: "Daftar sebagai penguji",
    step1Group: "Buka grup penguji NEXBILL lalu klik “Gabung ke grup”, masuk dengan akun Google yang dipakai di Play Store HP Anda.",
    step1GroupButton: "Gabung grup penguji",
    step1Admin: "Kirim email akun Google (Play Store) Anda ke admin NEXBILL. Admin akan mendaftarkannya sebagai penguji — biasanya di jam kerja.",
    step1AdminButton: "Kirim email ke admin via WhatsApp",
    step1AdminMessage: "Halo Admin NEXBILL, saya ingin ikut uji coba aplikasi Android. Email Google Play saya: {email}",
    step2Title: "Aktifkan akses penguji",
    step2Body: "Setelah terdaftar, buka halaman penguji Google Play dan klik “Jadi penguji”. Bila halaman belum tersedia, tunggu beberapa menit lalu coba lagi.",
    step2Button: "Buka halaman penguji",
    step3Title: "Pasang dari Play Store",
    step3Body: "Buka halaman aplikasi di Play Store dari HP Anda, lalu tekan Instal.",
    step3Button: "Buka di Play Store",
    step4Title: "Masuk dengan akun NEXBILL",
    step4Body: "Buka aplikasi dan login dengan email dan kata sandi NEXBILL Anda. Masa coba 30 hari tetap berjalan seperti biasa.",
    troubleTitle: "Kalau aplikasi tidak ditemukan",
    trouble: [
      "Pastikan akun Google di Play Store HP sama dengan akun yang didaftarkan sebagai penguji (ganti akun lewat foto profil di Play Store).",
      "Perubahan daftar penguji bisa butuh beberapa menit sampai beberapa jam.",
      "Buka halaman penguji dari browser yang login dengan akun Google yang sama.",
      "Masih gagal? Hubungi admin lewat WhatsApp.",
    ],
    browserNote: "Sambil menunggu, NEXBILL tetap bisa dipakai penuh dari browser HP di dashboard.nexbill.id.",
    back: "← Kembali",
  },
  en: {
    title: "Install the NEXBILL Android App (Closed Testing)",
    intro: "The NEXBILL Android app is in closed testing on Google Play. Google only shows the app to accounts registered as testers, so follow these steps with the SAME Google account used by the Play Store on your phone.",
    step1Title: "Register as a tester",
    step1Group: "Open the NEXBILL tester group and click “Join group”, signed in with the Google account used by the Play Store on your phone.",
    step1GroupButton: "Join the tester group",
    step1Admin: "Send your Google (Play Store) account email to the NEXBILL admin, who will register it as a tester — usually during working hours.",
    step1AdminButton: "Send email to admin via WhatsApp",
    step1AdminMessage: "Hi NEXBILL Admin, I'd like to join the Android app test. My Google Play email: {email}",
    step2Title: "Activate tester access",
    step2Body: "Once registered, open the Google Play tester page and click “Become a tester”. If the page isn't available yet, wait a few minutes and try again.",
    step2Button: "Open the tester page",
    step3Title: "Install from the Play Store",
    step3Body: "Open the app page in the Play Store on your phone and tap Install.",
    step3Button: "Open in Play Store",
    step4Title: "Sign in with your NEXBILL account",
    step4Body: "Open the app and sign in with your NEXBILL email and password. Your 30-day trial continues as usual.",
    troubleTitle: "If the app can't be found",
    trouble: [
      "Make sure the Google account in your phone's Play Store is the one registered as a tester (switch accounts via your profile picture in the Play Store).",
      "Tester list changes can take a few minutes to a few hours.",
      "Open the tester page in a browser signed in with the same Google account.",
      "Still stuck? Contact the admin on WhatsApp.",
    ],
    browserNote: "In the meantime, NEXBILL works fully in your phone's browser at dashboard.nexbill.id.",
    back: "← Back",
  },
  ms: {
    title: "Pasang Aplikasi Android NEXBILL (Ujian Tertutup)",
    intro: "Aplikasi Android NEXBILL sedang dalam ujian tertutup di Google Play. Google hanya membuka aplikasi untuk akaun yang didaftarkan sebagai penguji, jadi ikut langkah di bawah dengan akaun Google yang SAMA dengan Play Store di telefon anda.",
    step1Title: "Daftar sebagai penguji",
    step1Group: "Buka kumpulan penguji NEXBILL dan klik “Sertai kumpulan”, log masuk dengan akaun Google yang digunakan di Play Store telefon anda.",
    step1GroupButton: "Sertai kumpulan penguji",
    step1Admin: "Hantar e-mel akaun Google (Play Store) anda kepada admin NEXBILL. Admin akan mendaftarkannya sebagai penguji — biasanya pada waktu pejabat.",
    step1AdminButton: "Hantar e-mel kepada admin melalui WhatsApp",
    step1AdminMessage: "Hai Admin NEXBILL, saya ingin menyertai ujian aplikasi Android. E-mel Google Play saya: {email}",
    step2Title: "Aktifkan akses penguji",
    step2Body: "Selepas didaftarkan, buka halaman penguji Google Play dan klik “Jadi penguji”. Jika halaman belum tersedia, tunggu beberapa minit dan cuba lagi.",
    step2Button: "Buka halaman penguji",
    step3Title: "Pasang dari Play Store",
    step3Body: "Buka halaman aplikasi di Play Store dari telefon anda, kemudian tekan Pasang.",
    step3Button: "Buka di Play Store",
    step4Title: "Log masuk dengan akaun NEXBILL",
    step4Body: "Buka aplikasi dan log masuk dengan e-mel dan kata laluan NEXBILL anda. Tempoh percubaan 30 hari diteruskan seperti biasa.",
    troubleTitle: "Jika aplikasi tidak dijumpai",
    trouble: [
      "Pastikan akaun Google di Play Store telefon sama dengan akaun yang didaftarkan sebagai penguji (tukar akaun melalui gambar profil di Play Store).",
      "Perubahan senarai penguji boleh mengambil masa beberapa minit hingga beberapa jam.",
      "Buka halaman penguji dari pelayar yang log masuk dengan akaun Google yang sama.",
      "Masih gagal? Hubungi admin melalui WhatsApp.",
    ],
    browserNote: "Sementara menunggu, NEXBILL boleh digunakan sepenuhnya dari pelayar telefon di dashboard.nexbill.id.",
    back: "← Kembali",
  },
  th: {
    title: "ติดตั้งแอป NEXBILL บน Android (ทดสอบแบบปิด)",
    intro: "แอป NEXBILL บน Android อยู่ระหว่างการทดสอบแบบปิดใน Google Play ซึ่งจะแสดงแอปเฉพาะบัญชีที่ลงทะเบียนเป็นผู้ทดสอบเท่านั้น โปรดทำตามขั้นตอนด้านล่างด้วยบัญชี Google เดียวกับที่ใช้ใน Play Store บนมือถือ",
    step1Title: "ลงทะเบียนเป็นผู้ทดสอบ",
    step1Group: "เปิดกลุ่มผู้ทดสอบ NEXBILL แล้วกด “เข้าร่วมกลุ่ม” โดยเข้าสู่ระบบด้วยบัญชี Google ที่ใช้ใน Play Store บนมือถือ",
    step1GroupButton: "เข้าร่วมกลุ่มผู้ทดสอบ",
    step1Admin: "ส่งอีเมลบัญชี Google (Play Store) ของคุณให้แอดมิน NEXBILL เพื่อลงทะเบียนเป็นผู้ทดสอบ — โดยปกติในเวลาทำการ",
    step1AdminButton: "ส่งอีเมลให้แอดมินทาง WhatsApp",
    step1AdminMessage: "สวัสดีแอดมิน NEXBILL ฉันต้องการเข้าร่วมทดสอบแอป Android อีเมล Google Play ของฉัน: {email}",
    step2Title: "เปิดสิทธิ์ผู้ทดสอบ",
    step2Body: "เมื่อลงทะเบียนแล้ว เปิดหน้าผู้ทดสอบของ Google Play แล้วกด “เป็นผู้ทดสอบ” หากหน้ายังไม่พร้อม ให้รอสักครู่แล้วลองใหม่",
    step2Button: "เปิดหน้าผู้ทดสอบ",
    step3Title: "ติดตั้งจาก Play Store",
    step3Body: "เปิดหน้าแอปใน Play Store บนมือถือแล้วกดติดตั้ง",
    step3Button: "เปิดใน Play Store",
    step4Title: "เข้าสู่ระบบด้วยบัญชี NEXBILL",
    step4Body: "เปิดแอปแล้วเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน NEXBILL ช่วงทดลองใช้ 30 วันยังคงดำเนินต่อตามปกติ",
    troubleTitle: "หากไม่พบแอป",
    trouble: [
      "ตรวจสอบว่าบัญชี Google ใน Play Store บนมือถือตรงกับบัญชีที่ลงทะเบียนเป็นผู้ทดสอบ (สลับบัญชีได้ที่รูปโปรไฟล์ใน Play Store)",
      "การเปลี่ยนแปลงรายชื่อผู้ทดสอบอาจใช้เวลาตั้งแต่ไม่กี่นาทีถึงหลายชั่วโมง",
      "เปิดหน้าผู้ทดสอบจากเบราว์เซอร์ที่เข้าสู่ระบบด้วยบัญชี Google เดียวกัน",
      "ยังไม่ได้? ติดต่อแอดมินทาง WhatsApp",
    ],
    browserNote: "ระหว่างรอ คุณใช้ NEXBILL ได้เต็มรูปแบบผ่านเบราว์เซอร์บนมือถือที่ dashboard.nexbill.id",
    back: "← กลับ",
  },
  fil: {
    title: "I-install ang NEXBILL Android App (Closed Testing)",
    intro: "Nasa closed testing pa sa Google Play ang NEXBILL Android app. Ipinapakita lang ng Google ang app sa mga account na naka-register bilang tester, kaya sundin ang mga hakbang gamit ang PAREHONG Google account na nasa Play Store ng phone mo.",
    step1Title: "Mag-register bilang tester",
    step1Group: "Buksan ang NEXBILL tester group at i-click ang “Join group”, naka-sign in gamit ang Google account na nasa Play Store ng phone mo.",
    step1GroupButton: "Sumali sa tester group",
    step1Admin: "Ipadala ang email ng Google (Play Store) account mo sa NEXBILL admin, na magre-register nito bilang tester — karaniwan sa oras ng trabaho.",
    step1AdminButton: "Ipadala ang email sa admin sa WhatsApp",
    step1AdminMessage: "Hi NEXBILL Admin, gusto kong sumali sa test ng Android app. Ang Google Play email ko: {email}",
    step2Title: "I-activate ang tester access",
    step2Body: "Kapag naka-register na, buksan ang Google Play tester page at i-click ang “Become a tester”. Kung hindi pa available ang page, maghintay ng ilang minuto at subukan ulit.",
    step2Button: "Buksan ang tester page",
    step3Title: "I-install mula sa Play Store",
    step3Body: "Buksan ang app page sa Play Store sa phone mo at i-tap ang Install.",
    step3Button: "Buksan sa Play Store",
    step4Title: "Mag-sign in gamit ang NEXBILL account",
    step4Body: "Buksan ang app at mag-sign in gamit ang NEXBILL email at password mo. Tuloy pa rin ang 30-araw na trial.",
    troubleTitle: "Kung hindi makita ang app",
    trouble: [
      "Siguraduhing ang Google account sa Play Store ng phone ay ang account na naka-register bilang tester (palitan ang account sa profile picture sa Play Store).",
      "Puwedeng tumagal ng ilang minuto hanggang ilang oras ang pagbabago sa tester list.",
      "Buksan ang tester page sa browser na naka-sign in sa parehong Google account.",
      "Hindi pa rin? Kontakin ang admin sa WhatsApp.",
    ],
    browserNote: "Habang naghihintay, gumagana nang buo ang NEXBILL sa browser ng phone mo sa dashboard.nexbill.id.",
    back: "← Bumalik",
  },
  vi: {
    title: "Cài ứng dụng Android NEXBILL (Thử nghiệm kín)",
    intro: "Ứng dụng Android NEXBILL đang thử nghiệm kín trên Google Play. Google chỉ hiển thị ứng dụng cho tài khoản đã đăng ký làm người thử nghiệm, vì vậy hãy làm theo các bước dưới đây bằng CÙNG tài khoản Google đang dùng trên Play Store của điện thoại.",
    step1Title: "Đăng ký làm người thử nghiệm",
    step1Group: "Mở nhóm người thử nghiệm NEXBILL và bấm “Tham gia nhóm”, đăng nhập bằng tài khoản Google dùng trên Play Store của điện thoại.",
    step1GroupButton: "Tham gia nhóm thử nghiệm",
    step1Admin: "Gửi email tài khoản Google (Play Store) của bạn cho quản trị viên NEXBILL để được đăng ký làm người thử nghiệm — thường trong giờ làm việc.",
    step1AdminButton: "Gửi email cho quản trị viên qua WhatsApp",
    step1AdminMessage: "Chào Admin NEXBILL, tôi muốn tham gia thử nghiệm ứng dụng Android. Email Google Play của tôi: {email}",
    step2Title: "Kích hoạt quyền thử nghiệm",
    step2Body: "Sau khi được đăng ký, mở trang thử nghiệm của Google Play và bấm “Trở thành người thử nghiệm”. Nếu trang chưa có, hãy đợi vài phút rồi thử lại.",
    step2Button: "Mở trang thử nghiệm",
    step3Title: "Cài đặt từ Play Store",
    step3Body: "Mở trang ứng dụng trên Play Store bằng điện thoại và bấm Cài đặt.",
    step3Button: "Mở trong Play Store",
    step4Title: "Đăng nhập bằng tài khoản NEXBILL",
    step4Body: "Mở ứng dụng và đăng nhập bằng email và mật khẩu NEXBILL. Thời gian dùng thử 30 ngày vẫn tiếp tục như bình thường.",
    troubleTitle: "Nếu không tìm thấy ứng dụng",
    trouble: [
      "Đảm bảo tài khoản Google trên Play Store của điện thoại là tài khoản đã đăng ký thử nghiệm (đổi tài khoản qua ảnh hồ sơ trong Play Store).",
      "Thay đổi danh sách người thử nghiệm có thể mất từ vài phút đến vài giờ.",
      "Mở trang thử nghiệm trên trình duyệt đã đăng nhập cùng tài khoản Google.",
      "Vẫn chưa được? Liên hệ quản trị viên qua WhatsApp.",
    ],
    browserNote: "Trong lúc chờ, bạn vẫn dùng đầy đủ NEXBILL trên trình duyệt điện thoại tại dashboard.nexbill.id.",
    back: "← Quay lại",
  },
};
