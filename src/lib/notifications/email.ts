/**
 * Minimal transactional email sender for NEXBILL platform billing (trial
 * reminders, "masa percobaan habis" + payment info, invoice paid receipts).
 * This codebase had NO email infrastructure before this feature — everything
 * else (booking reminders, session-time warnings) goes out over WhatsApp via
 * scripts/whatsapp-bot.ts. Email is used here specifically because the
 * outlet owner needs a payment notice that survives even if nobody's
 * watching WhatsApp that day, per the original request ("mengirimkan email
 * untuk informasi pembayaran").
 *
 * Uses Resend (https://resend.com) via a plain fetch call — no SDK
 * dependency needed, one env var. If RESEND_API_KEY isn't set, every call
 * here is a safe no-op that just logs to the console, so local dev / a
 * fresh checkout of this repo never crashes for lack of email credentials.
 *
 * ENV required for real sending:
 *   RESEND_API_KEY
 *   RESEND_FROM_EMAIL   e.g. "NEXBILL <noreply@nexbill.id>" — must be a
 *                        domain verified in your Resend account.
 * Optional:
 *   RESEND_REPLY_TO     e.g. "sales@nexbill.id" — where replies from owners land (a real
 *                        mailbox), so the From address itself needs no inbox.
 */
import { SALES_WHATSAPP } from "@/lib/site-config";

interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  /** Header tambahan, mis. List-Unsubscribe untuk email panduan. */
  headers?: Record<string, string>;
}

function isConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export async function sendEmail(input: SendEmailInput): Promise<{ sent: boolean; reason?: string }> {
  if (!input.to) return { sent: false, reason: "no-recipient" };
  if (!isConfigured()) {
    console.log(`[email:MOCK] To: ${input.to} — Subject: ${input.subject} (RESEND_API_KEY belum diset, email tidak benar-benar terkirim)`);
    return { sent: false, reason: "not-configured" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL,
        ...(process.env.RESEND_REPLY_TO ? { reply_to: process.env.RESEND_REPLY_TO.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
        to: [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.headers ? { headers: input.headers } : {}),
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`[email] Resend error ${res.status}: ${text}`);
      return { sent: false, reason: `resend-${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.error("[email] Gagal kirim email:", err);
    return { sent: false, reason: "exception" };
  }
}

function wrapTemplate(title: string, bodyHtml: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111">
    <h2 style="color:#0891b2;margin-bottom:4px">${title}</h2>
    ${bodyHtml}
    <p style="margin-top:32px;font-size:12px;color:#888">NEXBILL — Rental &amp; Billing System</p>
  </div>`;
}

export function trialReminderEmail(outletName: string, daysLeft: number, billingUrl: string) {
  const urgency = daysLeft === 0 ? "berakhir hari ini" : `tersisa ${daysLeft} hari lagi`;
  return {
    subject: daysLeft === 0 ? `Masa percobaan NEXBILL ${outletName} berakhir hari ini` : `Masa percobaan NEXBILL ${outletName} ${urgency}`,
    html: wrapTemplate(
      "Masa Percobaan Segera Berakhir",
      `<p>Halo,</p>
       <p>Masa percobaan gratis NEXBILL untuk outlet <strong>${outletName}</strong> ${urgency}.</p>
       <p>Setelah masa percobaan habis, dashboard akan masuk mode terbatas (read-only) sampai berlangganan aktif. Data kamu tetap aman dan tidak hilang.</p>
       <p><a href="${billingUrl}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">Berlangganan Sekarang</a></p>`
    ),
  };
}

/** Pengingat H-5 perpanjangan langganan: tanggal habis + batas akhir masa tenggang. */
export function renewalReminderEmail(outletName: string, daysLeft: number, periodEnd: string, graceUntil: string, billingUrl: string) {
  const when = daysLeft <= 0 ? "berakhir hari ini" : `berakhir dalam ${daysLeft} hari`;
  return {
    subject: `Langganan NEXBILL ${outletName} ${when} (${periodEnd})`,
    html: wrapTemplate(
      "Pengingat Perpanjangan Langganan",
      `<p>Halo,</p>
       <p>Langganan NEXBILL untuk outlet <strong>${outletName}</strong> ${when}, yaitu pada <strong>${periodEnd}</strong>.</p>
       <p>Silakan lakukan pembayaran perpanjangan sebelum tanggal tersebut. Bila belum dibayar, outlet masih mendapat <strong>masa tenggang sampai ${graceUntil}</strong> — dashboard tetap bisa dipakai. Setelah batas itu lewat, akses NEXBILL dikunci sampai tagihan dilunasi. Data outlet tetap aman.</p>
       <p><a href="${billingUrl}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">Bayar Perpanjangan</a></p>`
    ),
  };
}

export function trialExpiredPaymentInfoEmail(outletName: string, billingUrl: string) {
  return {
    subject: `Masa percobaan NEXBILL ${outletName} telah berakhir — informasi pembayaran`,
    html: wrapTemplate(
      "Masa Percobaan Telah Berakhir",
      `<p>Halo,</p>
       <p>Masa percobaan 30 hari untuk outlet <strong>${outletName}</strong> telah berakhir. Dashboard sekarang dalam mode terbatas (read-only) — data transaksi kamu tetap tersimpan utuh.</p>
       <p>Untuk mengaktifkan kembali akses penuh, silakan selesaikan langganan lewat halaman Langganan. Sistem akan otomatis menghitung kebutuhan smart plug berdasarkan jenis TV yang sudah kamu daftarkan.</p>
       <p><a href="${billingUrl}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">Lihat Info Pembayaran</a></p>`
    ),
  };
}

export function forgotPasswordEmail(name: string, resetUrl: string) {
  return {
    subject: "Reset password akun NEXBILL kamu",
    html: wrapTemplate(
      "Reset Password",
      `<p>Halo ${name},</p>
       <p>Ada permintaan untuk mereset password akun NEXBILL kamu. Klik tombol di bawah untuk membuat password baru — link ini berlaku 30 menit.</p>
       <p><a href="${resetUrl}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">Reset Password</a></p>
       <p style="font-size:12px;color:#888">Kalau kamu tidak meminta ini, abaikan saja email ini — password kamu tidak akan berubah.</p>`
    ),
  };
}

export function verifyEmailEmail(name: string, verifyUrl: string) {
  return {
    subject: "Verifikasi email akun NEXBILL kamu",
    html: wrapTemplate(
      "Verifikasi Email",
      `<p>Halo ${name},</p>
       <p>Terima kasih sudah mendaftar di NEXBILL. Klik tombol di bawah untuk memverifikasi alamat email akun kamu — link ini berlaku 3 hari.</p>
       <p><a href="${verifyUrl}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">Verifikasi Email</a></p>
       <p style="font-size:12px;color:#888">Kalau kamu tidak merasa mendaftar di NEXBILL, abaikan saja email ini.</p>`
    ),
  };
}

/**
 * Undangan uji tertutup aplikasi Android (lib/android-beta.ts) — dikirim ke setiap pendaftar
 * trial. Google Play hanya membuka aplikasi untuk akun Google yang terdaftar sebagai penguji.
 */
export function androidBetaInviteEmail(name: string, signupEmail: string, guideUrl: string) {
  const gmail = /@(gmail|googlemail)\.com$/i.test(signupEmail.trim());
  return {
    subject: "Pasang aplikasi Android NEXBILL (uji tertutup) — daftar penguji dulu",
    html: wrapTemplate(
      "Aplikasi Android NEXBILL",
      `<p>Halo ${escapeHtml(name)},</p>
       <p>Aplikasi Android NEXBILL saat ini dalam <strong>uji tertutup</strong> di Google Play. Google hanya menampilkan aplikasi untuk akun Google yang sudah terdaftar sebagai penguji.</p>
       <ol>
         <li>Daftar sebagai penguji dengan <strong>akun Google yang sama dengan Play Store di HP kamu</strong>${gmail ? ` (misalnya ${escapeHtml(signupEmail)})` : " — email pendaftaran kamu bukan Gmail, jadi pakai akun Google yang aktif di Play Store"}.</li>
         <li>Buka halaman penguji Google Play dan klik "Jadi penguji".</li>
         <li>Pasang aplikasi dari Play Store, lalu login dengan akun NEXBILL kamu.</li>
       </ol>
       <p><a href="${guideUrl}" style="background:#0891b2;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">Lihat Panduan &amp; Daftar Penguji</a></p>
       <p style="font-size:12px;color:#888">Sambil menunggu, NEXBILL tetap bisa dipakai penuh dari browser HP di dashboard.nexbill.id.</p>`
    ),
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function invoicePaidEmail(outletName: string, invoiceNumber: string, amount: number, manualUrl?: string) {
  return {
    subject: `Pembayaran diterima — ${invoiceNumber}`,
    html: wrapTemplate(
      "Pembayaran Diterima",
      `<p>Halo,</p>
       <p>Pembayaran untuk outlet <strong>${outletName}</strong> — invoice <strong>${invoiceNumber}</strong> sebesar <strong>Rp${amount.toLocaleString("id-ID")}</strong> telah diterima. Terima kasih!</p>
       ${manualUrl ? `<p>Buku manual smart plug bisa diunduh di sini: <a href="${manualUrl}">${manualUrl}</a></p>` : ""}`
    ),
  };
}

/** Kode konfirmasi permintaan hapus akun (Kebijakan Privasi bagian 9). */
export function accountDeletionCodeEmail(name: string, code: string, outletNames: string, ttlMinutes: number) {
  return {
    subject: `Kode konfirmasi hapus akun NEXBILL: ${code}`,
    html: wrapTemplate(
      "Konfirmasi Hapus Akun",
      `<p>Halo ${name},</p>
       <p>Ada permintaan untuk <b>menghapus akun NEXBILL</b> beserta data outlet: <b>${outletNames}</b>.</p>
       <p>Masukkan kode berikut di halaman Pengaturan → Akun Saya untuk melanjutkan (berlaku ${ttlMinutes} menit):</p>
       <p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:16px 0">${code}</p>
       <p>Setelah dikonfirmasi, akun dan outlet langsung dinonaktifkan, lalu data pribadi dihapus atau dianonimkan paling lambat 30 hari kemudian. Catatan transaksi dan invoice yang wajib disimpan menurut hukum tetap disimpan tanpa identitas.</p>
       <p style="font-size:12px;color:#888">Kalau kamu tidak meminta ini, abaikan email ini dan segera ganti password akunmu — tidak ada yang dihapus tanpa kode di atas.</p>`
    ),
  };
}

/** Pemberitahuan bahwa penghapusan akun sudah dikonfirmasi dan dijadwalkan. */
export function accountDeletionConfirmedEmail(name: string, outletNames: string, purgeDate: string) {
  return {
    subject: "Permintaan hapus akun NEXBILL dikonfirmasi",
    html: wrapTemplate(
      "Akun Dinonaktifkan",
      `<p>Halo ${name},</p>
       <p>Akun NEXBILL kamu dan outlet <b>${outletNames}</b> sudah dinonaktifkan sesuai permintaan.</p>
       <p>Data pribadi akan dihapus atau dianonimkan paling lambat <b>${purgeDate}</b>. Kalau ini keliru dan ingin membatalkan, balas email ini atau hubungi WhatsApp ${SALES_WHATSAPP.display} sebelum tanggal tersebut.</p>
       <p style="font-size:12px;color:#888">Terima kasih sudah memakai NEXBILL.</p>`
    ),
  };
}
