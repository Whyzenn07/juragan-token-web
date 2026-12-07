import fs from "node:fs";
import path from "node:path";
import nodemailer, { type SendMailOptions } from "nodemailer";

export interface SendReceiptPayload {
  customerName: string;
  customerEmail: string;
  packageName: string;
  priceIdr: number;
  paymentMethod: string;
  apiKey: string;
  gatewayUrl?: string;
  invoiceId: string;
  isTopUp?: boolean;
}

export type SendReceiptResult = { status: "sent" | "simulated"; messageId?: string; message?: string };

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function resolveEmailSmtpConfig() {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  const fromName = process.env.GMAIL_FROM_NAME?.trim() || "Juragantoken — PT Rejeki Digital Cemerlang";
  const isConfigured = Boolean(
    gmailUser && gmailPass && !gmailPass.includes("xxxx") && gmailUser.includes("@")
  );
  return { gmailUser, gmailPass, fromName, isConfigured };
}

function resolvePublicWebOrigin(): string {
  const fallbackOrigin = "https://juragan-token-web.netlify.app";
  const isValidPublicOrigin = (val?: string) =>
    Boolean(
      val &&
        val.startsWith("http") &&
        !val.includes("localhost") &&
        !val.includes("127.0.0.1") &&
        !val.includes("tokotokenai.com") &&
        !val.includes("juragan-token-web-retail.vercel.app")
    );

  return (
    isValidPublicOrigin(process.env.NEXT_PUBLIC_APP_URL)
      ? process.env.NEXT_PUBLIC_APP_URL!
      : isValidPublicOrigin(process.env.URL)
      ? process.env.URL!
      : isValidPublicOrigin(process.env.DEPLOY_PRIME_URL)
      ? process.env.DEPLOY_PRIME_URL!
      : isValidPublicOrigin(process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
      ? `https://${process.env.VERCEL_URL}`
      : isValidPublicOrigin(
          process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
            : undefined
        )
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : fallbackOrigin
  ).replace(/\/+$/, "");
}

function resolveCustomerGatewayBaseUrl(explicit?: string): string {
  const cleanExplicit = (explicit || "").trim();
  if (cleanExplicit) return cleanExplicit;
  const envUrl = (process.env.GATEWAY_BASE_URL || "").trim();
  if (envUrl && !envUrl.includes("api.tokotokenai.com")) {
    return envUrl;
  }
  return `${resolvePublicWebOrigin()}/v1`;
}

/** Dipanggil hanya dari server setelah pembayaran terkonfirmasi. Melempar error jika SMTP gagal. */
export async function sendReceiptEmail(payload: SendReceiptPayload): Promise<SendReceiptResult> {
  const {
    customerEmail,
    priceIdr,
    invoiceId,
    gatewayUrl: explicitGatewayUrl,
  } = payload;
  const rawGatewayUrl = resolveCustomerGatewayBaseUrl(explicitGatewayUrl);

  const customerName = escapeHtml(payload.customerName);
  const packageName  = escapeHtml(payload.packageName);
  const paymentMethod = escapeHtml(payload.paymentMethod);
  const apiKey       = escapeHtml(payload.apiKey);
  const gatewayUrl   = escapeHtml(rawGatewayUrl);

  const formattedPrice = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(priceIdr);

  const now = new Date();
  const datePart = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(now);

  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(now).replace(":", ".");

  const transactionDate = `${datePart} pukul ${timePart} WIB`;

  const adminWaRaw = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "6281226983990").replace(/[^0-9]/g, "");
  const adminWaFormatted = adminWaRaw.startsWith("62")
    ? `+62 ${adminWaRaw.slice(2, 5)}-${adminWaRaw.slice(5, 9)}-${adminWaRaw.slice(9)}`
    : `+${adminWaRaw}`;

  const webOrigin = resolvePublicWebOrigin();

  const badgeUrl = `${webOrigin}/assets/email/success-check-badge.png`;

  // Embed ikon centang PNG langsung via inline CID agar 100% tampil di Gmail Desktop/Mobile tanpa bergantung fetch eksternal
  const BADGE_CID = "success-check-badge@juragantoken";
  let badgeSrc = badgeUrl;
  let badgeAttachments: SendMailOptions["attachments"] | undefined;

  try {
    const badgePath = path.join(process.cwd(), "public", "assets", "email", "success-check-badge.png");
    if (fs.existsSync(badgePath)) {
      badgeAttachments = [
        {
          filename: "success-check-badge.png",
          content: fs.readFileSync(badgePath),
          cid: BADGE_CID,
          contentDisposition: "inline",
          contentType: "image/png",
        },
      ];
      badgeSrc = `cid:${BADGE_CID}`;
    }
  } catch {
    // Fallback ke badgeUrl HTTPS apabila pembacaan file lokal gagal
  }

  const { gmailUser, gmailPass, fromName, isConfigured } = resolveEmailSmtpConfig();

  if (!isConfigured || !gmailUser || !gmailPass) {
    console.log(`[SIMULASI EMAIL] Ke: ${customerEmail} | Invoice: ${invoiceId} | Paket: ${payload.packageName}`);
    return {
      status: "simulated",
      message: `Mode simulasi: kredensial Gmail belum diisi, email untuk ${customerEmail} tidak dikirim.`,
    };
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: gmailUser,
      pass: gmailPass.replace(/\s+/g, ""),
    },
  });

  // ─── Template Email HTML — Clean Fintech Receipt v4 ───────────────────────
  const htmlContent = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invoice Pembayaran Berhasil</title>
  <style>
    @media only screen and (max-width: 520px) {
      .ew td[align="center"] { padding: 14px 6px !important; }
      .eh { padding: 20px 16px !important; }
      .eb { padding: 24px 16px 20px !important; }
      .slogan { font-size: 11px !important; }
      .price { font-size: 19px !important; }
      .h1   { font-size: 20px !important; }
      .inv-num { font-size: 10.5px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;line-height:1.5;">

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="ew" style="background-color:#eef2f7;">
    <tr>
      <td align="center" style="padding:28px 10px;">

        <!-- ░░░ CARD ░░░ -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
               style="max-width:540px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 4px 24px rgba(15,23,42,0.09);border:1px solid #e2e8f0;">

          <!-- HEADER -->
          <tr>
            <td class="eh" style="background:linear-gradient(135deg,#0a2d75 0%,#1346c0 55%,#1e6beb 100%);padding:24px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <div style="color:#ffffff;font-size:18px;font-weight:800;letter-spacing:-0.3px;line-height:1.1;">QRIS</div>
                    <div style="color:rgba(255,255,255,0.72);font-size:9px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;margin-top:3px;">Payment Gateway</div>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div class="slogan" style="color:rgba(255,255,255,0.88);font-style:italic;font-size:12px;font-weight:500;text-align:right;line-height:1.4;">
                      Transaksi Aman,<br>Mudah &amp; Terpercaya
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- BODY -->
          <tr>
            <td class="eb" style="padding:30px 26px 24px;">

              <!-- Authentic Fintech Success Badge (Identik 100% PaymentSuccessMark Website) -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto 18px;">
                <tr>
                  <td align="center" valign="middle" style="padding:0;text-align:center;">
                    <img src="${badgeSrc}"
                         width="96"
                         height="96"
                         alt="Pembayaran Berhasil"
                         style="display:block;width:96px;height:96px;max-width:96px;border:0;outline:none;margin:0 auto;text-align:center;border-radius:50%;" />
                  </td>
                </tr>
              </table>

              <!-- Headline -->
              <div style="text-align:center;margin-bottom:24px;">
                <div class="h1" style="font-size:23px;font-weight:800;color:#0f172a;letter-spacing:-0.4px;margin-bottom:6px;">
                  Pembayaran <span style="color:#00b37e;">Berhasil!</span>
                </div>
                <div style="font-size:13.5px;color:#64748b;font-weight:500;">
                  Halo <strong style="color:#0f172a;">${customerName}</strong>, pembayaran Anda telah dikonfirmasi.
                </div>
              </div>

              <!-- ─── Detail Invoice ─── -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                     style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:16px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:10px;font-weight:700;color:#94a3b8;letter-spacing:1.4px;text-transform:uppercase;margin-bottom:12px;">DETAIL INVOICE</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size:13px;color:#64748b;padding:7px 0;border-bottom:1px solid #f1f5f9;width:38%;">No. Invoice</td>
                        <td align="right" class="inv-num" style="font-size:11.5px;color:#0f172a;font-weight:700;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;padding:7px 0;border-bottom:1px solid #f1f5f9;white-space:nowrap;letter-spacing:0.2px;">${invoiceId}</td>
                      </tr>
                      <tr>
                        <td style="font-size:13px;color:#64748b;padding:7px 0;border-bottom:1px solid #f1f5f9;">Tanggal</td>
                        <td align="right" style="font-size:12.5px;color:#1e293b;padding:7px 0;border-bottom:1px solid #f1f5f9;">${transactionDate}</td>
                      </tr>
                      <tr>
                        <td style="font-size:13px;color:#64748b;padding:7px 0;border-bottom:1px solid #f1f5f9;">Paket</td>
                        <td align="right" style="padding:7px 0;border-bottom:1px solid #f1f5f9;">
                          <span style="background-color:#dbeafe;color:#1d4ed8;font-weight:700;font-size:12px;padding:3px 10px;border-radius:4px;display:inline-block;">${packageName}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size:13px;color:#64748b;padding:7px 0;">Metode Bayar</td>
                        <td align="right" style="font-size:13px;color:#1e293b;font-weight:600;padding:7px 0;">${paymentMethod}</td>
                      </tr>
                    </table>
                    <!-- Total highlight -->
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                           style="margin-top:12px;background-color:#eff6ff;border-radius:8px;border:1px solid #bfdbfe;">
                      <tr>
                        <td style="padding:12px 14px;font-size:13.5px;font-weight:700;color:#1e293b;vertical-align:middle;">Total Pembayaran</td>
                        <td align="right" class="price" style="padding:12px 14px;font-size:21px;font-weight:800;color:#1d4ed8;vertical-align:middle;">${formattedPrice}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- ─── Kredensial API ─── -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                     style="background-color:#f0f5fc;border:1px solid #d4e0f3;border-radius:12px;margin-bottom:16px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:10px;font-weight:700;color:#94a3b8;letter-spacing:1.4px;text-transform:uppercase;margin-bottom:12px;">KREDENSIAL API ANDA</div>
                    <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">&#128273; API Key (Rahasia)</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                           style="background-color:#0c1829;border-radius:8px;margin-bottom:12px;">
                      <tr>
                        <td style="padding:11px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;color:#38bdf8;font-weight:600;word-break:break-all;letter-spacing:0.2px;">${apiKey}</td>
                      </tr>
                    </table>
                    <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">&#128279; Base URL Gateway</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                           style="background-color:#dde8f5;border:1px solid #c5d9ed;border-radius:8px;">
                      <tr>
                        <td style="padding:10px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;color:#1e3a5f;font-weight:600;word-break:break-all;">${gatewayUrl}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- ─── Panduan Integrasi Cepat (/docs) ─── -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                     style="background-color:#eff6ff;border:1.5px solid #bfdbfe;border-radius:12px;margin-bottom:16px;">
                <tr>
                  <td style="padding:15px 18px;">
                    <div style="font-size:13px;font-weight:800;color:#0a2540;margin-bottom:4px;">
                      &#128218; Panduan Cara Pakai Kunci API (/docs)
                    </div>
                    <div style="font-size:12px;color:#475569;line-height:1.5;margin-bottom:12px;">
                      Lihat contoh kode Python, Node.js, cURL, serta petunjuk konfigurasi di Cursor IDE, Claude Code CLI, Windsurf &amp; Continue:
                    </div>
                    <a href="${webOrigin}/docs" target="_blank"
                       style="display:inline-block;background:#0a58ca;color:#ffffff;text-decoration:none;font-size:12px;font-weight:700;padding:9px 18px;border-radius:8px;box-shadow:0 2px 6px rgba(10,88,202,0.22);">
                      Buka Dokumentasi Integrasi (/docs) &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- ─── Tips Keamanan ─── -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                     style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;margin-bottom:22px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size:17px;vertical-align:top;padding-right:10px;line-height:1.3;">&#128161;</td>
                        <td style="vertical-align:top;">
                          <div style="font-size:12.5px;font-weight:700;color:#78350f;margin-bottom:2px;">Tips Keamanan</div>
                          <div style="font-size:12px;color:#92400e;line-height:1.5;">Simpan API Key Anda dengan aman. Jangan bagikan kepada siapa pun.</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- ─── Footer ─── -->
              <div style="text-align:center;font-size:12px;color:#94a3b8;line-height:1.75;border-top:1px solid #f1f5f9;padding-top:18px;">
                <div style="color:#64748b;font-weight:500;margin-bottom:6px;">Terima kasih telah menggunakan layanan Juragantoken (PT Rejeki Digital Cemerlang).</div>
                <div>
                  <a href="${webOrigin}/docs" target="_blank" style="color:#0a58ca;font-weight:700;text-decoration:none;">Panduan Integrasi (/docs)</a>
                  &nbsp;&bull;&nbsp;
                  <a href="https://wa.me/${adminWaRaw}" target="_blank" style="color:#16a34a;font-weight:700;text-decoration:none;">WhatsApp Admin (${adminWaFormatted})</a>
                  &nbsp;&bull;&nbsp;
                  <a href="${webOrigin}" target="_blank" style="color:#0a58ca;font-weight:700;text-decoration:none;">Website Toko</a>
                </div>
              </div>

            </td>
          </tr>

          <!-- ACCENT FOOTER LINE -->
          <tr>
            <td style="line-height:0;font-size:0;padding:0;height:4px;background:linear-gradient(90deg, #0a2d75 0%, #1e6beb 100%);">
              &nbsp;
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>

</body>
</html>`;

  const info = await transporter.sendMail({
    from: `"${fromName}" <${gmailUser}>`,
    to: customerEmail,
    subject: `Invoice Pembayaran Berhasil — ${invoiceId}`,
    html: htmlContent,
    attachments: badgeAttachments,
  });
  console.log(`[EMAIL BERHASIL] ID: ${info.messageId} dikirim ke ${customerEmail}`);

  return { status: "sent", messageId: info.messageId };
}

export interface SendPasswordResetPayload {
  customerName: string;
  customerEmail: string;
  resetUrl: string;
  expiresMinutes?: number;
}

export async function sendPasswordResetEmail(
  payload: SendPasswordResetPayload
): Promise<SendReceiptResult> {
  const { gmailUser, gmailPass, fromName, isConfigured } = resolveEmailSmtpConfig();
  if (!isConfigured || !gmailUser || !gmailPass) {
    console.log(`[SIMULASI RESET EMAIL] Ke: ${payload.customerEmail} | URL: ${payload.resetUrl}`);
    return {
      status: "simulated",
      message: `Mode simulasi: kredensial Gmail belum diisi, tautan reset untuk ${payload.customerEmail} tidak dikirim via SMTP.`,
    };
  }

  const safeName = escapeHtml(payload.customerName || "Pengguna");
  const safeResetUrl = escapeHtml(payload.resetUrl);
  const expiresMinutes = payload.expiresMinutes ?? 30;
  const webOrigin = resolvePublicWebOrigin();
  const adminWaRaw = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "6281226983990").replace(
    /[^0-9]/g,
    ""
  );

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: gmailUser,
      pass: gmailPass.replace(/\s+/g, ""),
    },
  });

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reset Kata Sandi — Juragan Token</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="540" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#0a2d75;padding:22px 26px;color:#ffffff;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">juragantoken.</div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">PT Rejeki Digital Cemerlang · Keamanan Akun Portal</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px;">
              <h1 style="margin:0 0 10px 0;font-size:19px;font-weight:800;color:#0f172a;">Permintaan Reset Kata Sandi</h1>
              <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">
                Halo <strong>${safeName}</strong>, kami menerima permintaan untuk mengatur ulang kata sandi akun Portal Juragan Token Anda.
              </p>
              <div style="margin:22px 0;">
                <a href="${safeResetUrl}" target="_blank" style="display:inline-block;background:#0a58ca;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;">
                  Buat Kata Sandi Baru &rarr;
                </a>
              </div>
              <p style="margin:0 0 12px 0;font-size:12.5px;line-height:1.6;color:#475569;">
                Tautan ini berlaku selama <strong>${expiresMinutes} menit</strong> dan hanya dapat dipakai satu kali. Jika tombol di atas tidak berfungsi, salin URL berikut ke browser Anda:
              </p>
              <div style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;font-family:monospace;font-size:11.5px;word-break:break-all;color:#0f172a;margin-bottom:18px;">
                ${safeResetUrl}
              </div>
              <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:11px 13px;font-size:12px;color:#92400e;line-height:1.5;">
                Jika Anda tidak pernah meminta reset kata sandi, abaikan email ini. Kata sandi akun Anda tetap aman dan tidak berubah.
              </div>
              <div style="margin-top:20px;padding-top:16px;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;text-align:center;">
                <a href="${webOrigin}" style="color:#0a58ca;text-decoration:none;font-weight:600;">Portal Juragan Token</a>
                &nbsp;&bull;&nbsp;
                <a href="https://wa.me/${adminWaRaw}" style="color:#16a34a;text-decoration:none;font-weight:600;">WhatsApp Admin</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const info = await transporter.sendMail({
    from: `"${fromName}" <${gmailUser}>`,
    to: payload.customerEmail,
    subject: "Reset Kata Sandi Akun — Juragantoken (PT Rejeki Digital Cemerlang)",
    html,
  });
  console.log(`[RESET EMAIL BERHASIL] ID: ${info.messageId} dikirim ke ${payload.customerEmail}`);

  return { status: "sent", messageId: info.messageId };
}

export interface SendSignupOtpPayload {
  customerName: string;
  customerEmail: string;
  otpCode: string;
  expiresMinutes?: number;
}

export async function sendSignupOtpEmail(
  payload: SendSignupOtpPayload
): Promise<SendReceiptResult> {
  const { gmailUser, gmailPass, fromName, isConfigured } = resolveEmailSmtpConfig();
  if (!isConfigured || !gmailUser || !gmailPass) {
    console.log(`[SIMULASI OTP EMAIL] Ke: ${payload.customerEmail} | OTP: ${payload.otpCode}`);
    return {
      status: "simulated",
      message: "SMTP belum aktif; mode simulasi lokal.",
    };
  }

  const safeName = escapeHtml(payload.customerName || "Pengguna");
  const safeOtp = escapeHtml(payload.otpCode);
  const expiresMinutes = payload.expiresMinutes ?? 10;
  const webOrigin = resolvePublicWebOrigin();
  const adminWaRaw = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "6281226983990").replace(
    /[^0-9]/g,
    ""
  );

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: gmailUser,
      pass: gmailPass.replace(/\s+/g, ""),
    },
  });

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Kode Verifikasi OTP Pendaftaran — Juragantoken</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="540" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#0a2d75;padding:22px 26px;color:#ffffff;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">juragantoken.</div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">PT Rejeki Digital Cemerlang · Verifikasi Kepemilikan Email</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px;">
              <h1 style="margin:0 0 10px 0;font-size:19px;font-weight:800;color:#0f172a;">Kode Verifikasi Pendaftaran Anda</h1>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">
                Halo <strong>${safeName}</strong>, masukkan kode OTP 6 digit berikut di halaman pendaftaran Juragantoken untuk mengaktifkan akun Anda:
              </p>
              <div style="background:#f1f5f9;border:1.5px dashed #93c5fd;border-radius:12px;padding:18px 16px;text-align:center;margin:18px 0;">
                <span style="font-family:'SFMono-Regular',Consolas,monospace;font-size:32px;letter-spacing:8px;font-weight:800;color:#0a2d75;display:inline-block;">
                  ${safeOtp}
                </span>
              </div>
              <p style="margin:0 0 14px 0;font-size:13px;line-height:1.6;color:#475569;">
                Kode ini berlaku selama <strong>${expiresMinutes} menit</strong> dan hanya sah untuk alamat email <strong>${escapeHtml(payload.customerEmail)}</strong>.
              </p>
              <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:11px 13px;font-size:12px;color:#92400e;line-height:1.5;">
                Demi keamanan akun Anda, <strong>jangan pernah membagikan kode OTP ini</strong> kepada siapa pun, termasuk pihak yang mengaku sebagai admin.
              </div>
              <div style="margin-top:20px;padding-top:16px;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;text-align:center;">
                <a href="${webOrigin}" style="color:#0a58ca;text-decoration:none;font-weight:600;">Portal Juragantoken</a>
                &nbsp;&bull;&nbsp;
                <a href="https://wa.me/${adminWaRaw}" style="color:#16a34a;text-decoration:none;font-weight:600;">WhatsApp Admin</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const info = await transporter.sendMail({
    from: `"${fromName}" <${gmailUser}>`,
    to: payload.customerEmail,
    subject: "Kode Verifikasi OTP Pendaftaran — Juragantoken",
    html,
  });
  console.log(`[OTP EMAIL BERHASIL] ID: ${info.messageId} dikirim ke ${payload.customerEmail}`);

  return { status: "sent", messageId: info.messageId };
}
