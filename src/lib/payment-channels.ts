export type PaymentVaOption = {
  id: string;
  bank: string;
  vaNumber: string;
  note: string;
};

export type PaymentChannelOption = {
  id: string;
  methodName: string;
  title: string;
  channel: string;
  beneficiary: string;
  codeLabel: string;
  codeValue: string;
  hint: string;
  isQris?: boolean;
  qrisImageUrl?: string;
  vaOptions?: PaymentVaOption[];
  accountMode: "temporary" | "official";
};

function normalizeDigits(raw: string | undefined): string {
  return (raw || "").replace(/\D+/g, "");
}

function buildDanaVaOptions(phoneDigits: string): PaymentVaOption[] {
  return [
    {
      id: "dana-direct",
      bank: "Sesama DANA",
      vaNumber: phoneDigits,
      note: "Gratis via aplikasi DANA: Kirim ke Nomor HP / Kontak.",
    },
    {
      id: "dana-bca",
      bank: "BCA VA",
      vaNumber: `3901${phoneDigits}`,
      note: "m-BCA / myBCA → m-Transfer → BCA Virtual Account (kode 3901 + No. HP).",
    },
    {
      id: "dana-mandiri",
      bank: "Mandiri VA",
      vaNumber: `89508${phoneDigits}`,
      note: "Livin' by Mandiri → Top-Up / Bayar → e-Wallet → DANA (kode 89508 + No. HP).",
    },
    {
      id: "dana-bri",
      bank: "BRI (BRIVA)",
      vaNumber: `88810${phoneDigits}`,
      note: "BRImo → Dompet Digital / BRIVA → DANA (kode 88810 + No. HP).",
    },
    {
      id: "dana-bni",
      bank: "BNI VA",
      vaNumber: `8881${phoneDigits}`,
      note: "BNI Mobile / wondr → E-Wallet → DANA atau Virtual Account Billing (kode 8881 + No. HP).",
    },
  ];
}

export const DEFAULT_TESTING_PAYMENT_CHANNELS: PaymentChannelOption[] = [
  {
    id: "qris-instan",
    methodName: "QRIS Instan",
    title: "Scan QRIS (DANA · Semua E-Wallet & Bank)",
    channel: "Bisa dibayar dari DANA, GoPay, OVO, ShopeePay, BCA, Mandiri, BRI, BNI & SeaBank",
    beneficiary: "WAHYU ARGO",
    codeLabel: "Nomor DANA Terkait",
    codeValue: "081226983990",
    hint: "Scan atau unduh gambar QRIS di atas, transfer sesuai nominal tepat (termasuk kode unik bila ada), lalu unggah screenshot bukti berhasil.",
    isQris: true,
    qrisImageUrl: "/images/qris-dana-testing.jpg",
    accountMode: "temporary",
  },
  {
    id: "dana-va",
    methodName: "DANA & Virtual Account",
    title: "Transfer DANA & Virtual Account Bank",
    channel: "DANA · BCA VA · Mandiri VA · BRI (BRIVA) · BNI VA",
    beneficiary: "WAHYU ARGO",
    codeLabel: "Nomor DANA",
    codeValue: "081226983990",
    hint: "Pilih bank pengirim di bawah untuk melihat kode Virtual Account DANA yang sesuai, transfer nominal tepat, lalu lampirkan SS bukti berhasil.",
    vaOptions: buildDanaVaOptions("081226983990"),
    accountMode: "temporary",
  },
];

/**
 * Ambil daftar kanal pembayaran manual aktif dari Environment Variables.
 * Memudahkan migrasi 0-kode dari rekening uji coba sementara ke rekening resmi PT Rejeki Digital Cemerlang.
 */
export function getActivePaymentChannels(): {
  mode: "temporary" | "official";
  beneficiary: string;
  channels: PaymentChannelOption[];
} {
  const rawMode = (process.env.PAYMENT_ACCOUNT_MODE || "").trim().toLowerCase();
  const mode: "temporary" | "official" = rawMode === "official" ? "official" : "temporary";

  const beneficiary =
    (process.env.PAYMENT_BENEFICIARY_NAME || "").trim() ||
    (mode === "official" ? "PT Rejeki Digital Cemerlang" : "WAHYU ARGO");

  const qrisImageUrl =
    (process.env.PAYMENT_QRIS_IMAGE_URL || "").trim() || "/images/qris-dana-testing.jpg";
  const qrisNmid = (process.env.PAYMENT_QRIS_NMID || "").trim();

  const danaRaw =
    process.env.PAYMENT_DANA_NUMBER !== undefined
      ? process.env.PAYMENT_DANA_NUMBER
      : mode === "temporary"
      ? "081226983990"
      : "";
  const danaDigits = normalizeDigits(danaRaw);

  const gopayDigits = normalizeDigits(process.env.PAYMENT_GOPAY_NUMBER);
  const shopeepayDigits = normalizeDigits(process.env.PAYMENT_SHOPEEPAY_NUMBER);
  const ovoDigits = normalizeDigits(process.env.PAYMENT_OVO_NUMBER);

  const bankName = (process.env.PAYMENT_BANK_NAME || "").trim();
  const bankCode = (process.env.PAYMENT_BANK_CODE || "").trim();
  const bankAccount = (process.env.PAYMENT_BANK_ACCOUNT || "").trim();

  const channels: PaymentChannelOption[] = [];

  if (qrisImageUrl) {
    channels.push({
      id: "qris-instan",
      methodName: "QRIS Instan",
      title:
        mode === "official"
          ? "Scan / Bayar via QRIS Nasional Resmi"
          : "Scan QRIS (DANA · Semua E-Wallet & Bank)",
      channel: "Mendukung DANA, GoPay, OVO, ShopeePay, BCA, Mandiri, BRI, BNI & SeaBank",
      beneficiary,
      codeLabel: qrisNmid ? "NMID Merchant Resmi" : "Nomor DANA Terkait",
      codeValue: qrisNmid || danaDigits || "-",
      hint: `Pastikan nama penerima tampil sebagai ${beneficiary} dan transfer sesuai nominal tepat (termasuk kode unik bila ada), lalu unggah screenshot bukti berhasil.`,
      isQris: true,
      qrisImageUrl,
      accountMode: mode,
    });
  }

  if (danaDigits) {
    channels.push({
      id: "dana-va",
      methodName: "DANA & Virtual Account",
      title: "Transfer DANA & Virtual Account Bank",
      channel: "DANA · BCA VA · Mandiri VA · BRI (BRIVA) · BNI VA",
      beneficiary,
      codeLabel: "Nomor DANA",
      codeValue: danaDigits,
      hint: `Pilih tab bank di bawah untuk menyalin nomor Virtual Account DANA a.n ${beneficiary}, transfer nominal tepat, lalu lampirkan SS bukti berhasil.`,
      vaOptions: buildDanaVaOptions(danaDigits),
      accountMode: mode,
    });
  }

  if (gopayDigits) {
    channels.push({
      id: "gopay",
      methodName: "GoPay",
      title: "Transfer GoPay & VA Top-Up",
      channel: "GoPay · BCA (70001) · Mandiri (60737) · BRI (301341)",
      beneficiary,
      codeLabel: "Nomor GoPay",
      codeValue: gopayDigits,
      hint: `Transfer ke nomor GoPay a.n ${beneficiary} atau top-up via VA bank pengirim, lalu unggah SS bukti berhasil.`,
      vaOptions: [
        { id: "gopay-direct", bank: "Sesama GoPay", vaNumber: gopayDigits, note: "Kirim langsung via aplikasi GoPay / Gojek." },
        { id: "gopay-bca", bank: "BCA VA", vaNumber: `70001${gopayDigits}`, note: "m-BCA → BCA Virtual Account (kode 70001 + No. HP)." },
        { id: "gopay-mandiri", bank: "Mandiri VA", vaNumber: `60737${gopayDigits}`, note: "Livin' by Mandiri → e-Wallet → GoPay (kode 60737 + No. HP)." },
        { id: "gopay-bri", bank: "BRI (BRIVA)", vaNumber: `301341${gopayDigits}`, note: "BRImo → Dompet Digital / BRIVA → GoPay." },
      ],
      accountMode: mode,
    });
  }

  if (shopeepayDigits) {
    channels.push({
      id: "shopeepay",
      methodName: "ShopeePay",
      title: "Transfer ShopeePay & VA Top-Up",
      channel: "ShopeePay · BCA (122) · Mandiri (893) · BRI (112) · BNI (8807)",
      beneficiary,
      codeLabel: "Nomor ShopeePay",
      codeValue: shopeepayDigits,
      hint: `Transfer ke ShopeePay a.n ${beneficiary} atau top-up via VA bank pilihan, lalu unggah SS bukti berhasil.`,
      vaOptions: [
        { id: "spay-direct", bank: "ShopeePay", vaNumber: shopeepayDigits, note: "Kirim langsung antar akun ShopeePay / SeaBank." },
        { id: "spay-bca", bank: "BCA VA", vaNumber: `122${shopeepayDigits}`, note: "m-BCA → BCA Virtual Account (kode 122 + No. HP)." },
        { id: "spay-mandiri", bank: "Mandiri VA", vaNumber: `893${shopeepayDigits}`, note: "Livin' by Mandiri → Top-Up ShopeePay (kode 893 + No. HP)." },
        { id: "spay-bri", bank: "BRI (BRIVA)", vaNumber: `112${shopeepayDigits}`, note: "BRImo → BRIVA → ShopeePay (kode 112 + No. HP)." },
        { id: "spay-bni", bank: "BNI VA", vaNumber: `8807${shopeepayDigits}`, note: "BNI Mobile → E-Wallet → ShopeePay (kode 8807 + No. HP)." },
      ],
      accountMode: mode,
    });
  }

  if (ovoDigits) {
    channels.push({
      id: "ovo",
      methodName: "OVO",
      title: "Transfer OVO",
      channel: "OVO Cash",
      beneficiary,
      codeLabel: "Nomor OVO",
      codeValue: ovoDigits,
      hint: `Transfer nominal tepat ke nomor OVO a.n ${beneficiary}, lalu unggah SS bukti berhasil.`,
      accountMode: mode,
    });
  }

  if (bankAccount) {
    const bankLabel = bankName || "Transfer Bank Resmi";
    const bankMeta = bankCode ? `${bankLabel} (Kode ${bankCode})` : bankLabel;
    channels.push({
      id: "bank-transfer",
      methodName: "Transfer Bank",
      title: `Transfer ${bankLabel} (BI-FAST / Antar-Bank)`,
      channel: bankMeta,
      beneficiary,
      codeLabel: "Nomor Rekening",
      codeValue: bankAccount,
      hint: `Transfer via BI-FAST atau antar-bank ke rekening ${bankLabel} a.n ${beneficiary}, lalu unggah SS bukti transfer.`,
      accountMode: mode,
    });

    if (mode === "official") {
      channels.push({
        id: "invoice-b2b",
        methodName: "Invoice B2B & Transfer PT (IDR)",
        title: "Pembayaran Invoice B2B Korporat",
        channel: `${bankMeta} · Faktur Pajak Resmi`,
        beneficiary,
        codeLabel: "Rekening Giro Perusahaan",
        codeValue: bankAccount,
        hint: "Anda dapat mengajukan pesanan terlebih dahulu untuk mencetak Invoice B2B resmi, lalu mengunggah bukti transfer PT menyusul.",
        accountMode: mode,
      });
    }
  }

  if (channels.length === 0) {
    return {
      mode: "temporary",
      beneficiary: "WAHYU ARGO",
      channels: DEFAULT_TESTING_PAYMENT_CHANNELS,
    };
  }

  return { mode, beneficiary, channels };
}

/**
 * Cocokkan methodName order dengan kanal pembayaran aktif secara fleksibel
 * (termasuk fallback aman untuk order historis agar tidak menampilkan rekening fiktif).
 */
export function resolveChannelForMethod(
  channels: PaymentChannelOption[],
  methodName: string
): PaymentChannelOption {
  const pool = channels.length > 0 ? channels : DEFAULT_TESTING_PAYMENT_CHANNELS;
  const exact = pool.find((c) => c.methodName === methodName);
  if (exact) return exact;

  const lower = (methodName || "").toLowerCase();
  if (lower.includes("qris")) {
    return pool.find((c) => c.isQris) ?? pool[0];
  }
  if (lower.includes("dana") || lower.includes("virtual account") || lower.includes("va")) {
    return pool.find((c) => c.id === "dana-va") ?? pool[0];
  }
  if (lower.includes("gopay")) {
    return pool.find((c) => c.id === "gopay") ?? pool[0];
  }
  if (lower.includes("shopee")) {
    return pool.find((c) => c.id === "shopeepay") ?? pool[0];
  }
  if (lower.includes("ovo")) {
    return pool.find((c) => c.id === "ovo") ?? pool[0];
  }
  if (lower.includes("invoice") || lower.includes("b2b") || lower.includes("transfer")) {
    return pool.find((c) => c.id === "invoice-b2b" || c.id === "bank-transfer") ?? pool[0];
  }
  return pool[0];
}
