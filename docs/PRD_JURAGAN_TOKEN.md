# Product Requirement Document (PRD): Juragantoken

**Versi Dokumen:** 4.6.5  
**Status:** Living Document / Streamlined Company Profile, Self-Service Customer Portal, Zero-Friction Workbench, Dedicated Cloudflare Workers Streaming Gateway (`v4.6.5`), Full Codex `/v1/responses` & Claude Code Compatibility, Live Pricing Parity (`RETAIL_MARKUP`), Error Shield `403→503`, Enterprise B2B & Production Hardened  
**Tanggal Pembaruan:** 8 Desember 2026  
**Platform:** Web Application (Next.js 16.4.6 App Router, React 19, TypeScript, Vanilla CSS + Responsive Flexbox, Supabase Cloud, Netlify Hosting)  
**Entitas Resmi:** PT Rejeki Digital Cemerlang  
**Domain Hosting Produksi:** `https://juragan-token-web.netlify.app` *(Upstream AI Engine: `https://api.tokotokenai.com`)*  
**Repository:** `Whyzenn07/juragan-token-web`  

---

## 1. Ikhtisar Produk (Product Overview — Selaras 12 Slide PDF PT Rejeki Digital Cemerlang)

### 1.1 Positioning & 2 Pilar Utama
**Juragantoken** (`One Gateway. Every Intelligence.`) adalah gerbang utama API AI terpadu di Indonesia yang dikelola resmi oleh **PT Rejeki Digital Cemerlang** untuk menjembatani **kebutuhan teknis tim IT** sekaligus **efisiensi administratif tim Purchasing/Finance**, sambil tetap menyediakan jalur **Standard** yang fleksibel bagi developer dan tim kecil:

1. **Pilar Tim IT (Keunggulan Teknis & Keamanan):**
   - **1 Universal API Key (`jt-live-...`)** & **1 Base URL Pelanggan (`https://juragan-token-web.netlify.app/v1`)** untuk mengakses 100+ model AI lintas 10+ provider (Anthropic Claude Opus/Sonnet 5.5, OpenAI Chat GPT 6 Astra / GPT-6 Sol, Google Gemini 4 Argon / 3.8 Flash, DeepSeek V4, Alibaba Qwen 3.7, xAI Grok 4, Kimi, MiniMax, GLM, Seed) melalui *upstream engine* server-side (`https://api.tokotokenai.com/v1`).
   - **Kontrol Whitelist IP Enterprise (`allowed_ips`):** Membatasi akses API Key hanya dari IP kantor atau server produksi (`403 ip_not_whitelisted_or_inactive` bagi IP tidak dikenal).
   - **Zero-Training & Zero-Retention Privacy:** Enkripsi TLS 1.3 dan hashing API Key satu arah SHA-256 tanpa menyimpan isi percakapan/kode sumber pengguna.
2. **Pilar Tim Purchasing & Legal (Kepatuhan & Efisiensi Korporat):**
   - **Legalitas PT Lokal Resmi (`PT Rejeki Digital Cemerlang`):** Menyediakan Invoice B2B resmi dalam Rupiah (IDR), dukungan **Faktur Pajak & NPWP**, tanpa kartu kredit luar negeri, bebas biaya valas (*cross-border fees*), dan menghapus beban reimbursement karyawan.
   - **Dukungan Langsung Principal & Keamanan Deposit 100%:** Saldo kredit permanen tanpa kedaluwarsa bulanan, SLA WhatsApp lokal (`0812-2698-3990` pada mode uji), dan jalur infrastruktur *High Availability*.
3. **Jalur Standard Fleksibel:**
   - Developer individu, startup tahap awal, dan akademisi dapat mendaftar langsung di `/signup`, memesan kredit IDR mulai Rp 15.000 via QRIS/Transfer Bank di `/dashboard`, dan langsung menerima *Universal API Key* tanpa minimum kontrak besar.

### 1.2 Latar Belakang & Masalah Fragmentasi (Slide 2 PDF)
Adopsi kecerdasan buatan modern di perusahaan maupun tim developer Indonesia menghadapi 3 hambatan utama:
1. **Tim IT — Titik Buta Keamanan & Fragmentasi SDK:** Penggunaan API key pihak ketiga yang tersebar tanpa kontrol akses IP serta pemeliharaan banyak SDK/kredensial berbeda per provider.
2. **Tim Purchasing — Kekacauan Administratif & Reimbursement:** Ratusan transaksi kartu kredit pribadi karyawan dan klaim *petty cash* berulang setiap bulan.
3. **Legal & Compliance — Risiko Kepatuhan & Biaya Valas:** Pembayaran ke entitas asing tanpa faktur pajak lokal resmi serta beban kurs dan biaya transaksi lintas negara.

---

## 2. Arsitektur & Diagram Alur (Flowcharts)

### 2.1 Alur Pengguna Utama (End-to-End Customer Journey)

```mermaid
flowchart TD
    Start([User Masuk ke Website https://juragan-token-web.netlify.app]) --> Hero[Hero Section: Value Proposition & CTA]
    Hero --> Choice{Pilihan Interaksi}
    
    Choice -->|Eksplorasi Model| Catalog[Katalog Model AI & Kalkulator IDR]
    Catalog --> Filter[Filter Kategori & Pencarian Model]
    Filter --> DetailModel[Modal Detail Model & Perbandingan Harga]
    DetailModel --> RetailAnchor[Scroll ke Katalog Paket Ritel]
    
    Choice -->|Cek Saldo Sisa| BalancePortal[Buka Modal Cek Saldo Key]
    BalancePortal --> VerifyOldKey[Verifikasi Kunci jt-live-xxxx]
    VerifyOldKey --> ShowBalance[Tampilkan Sisa Saldo IDR & Estimasi Token]
    ShowBalance --> DirectTopUp[Klik: Top-Up Saldo Kunci Ini Sekarang ↗]
    
    Choice -->|Beli / Top-Up Paket| Retail[Katalog Paket Ritel: 4 Pilihan]
    Retail --> SelectPkg[Pilih Paket: Uji Coba, Produktivitas, Riset, Agensi]
    
    DirectTopUp --> OpenCheckout[Buka Payment Modal: Mode Top-Up Kunci Lama]
    SelectPkg --> OpenCheckoutNew[Buka Payment Modal: Mode Kunci Baru / Top-Up]
    
    OpenCheckoutNew --> InModalSwitch{Ingin Ganti Paket?}
    InModalSwitch -->|Ya| SwitchPkg[Ganti Paket via In-Modal Package Switcher]
    InModalSwitch -->|Tidak| InputData[Isi Nama, Email, & No. WhatsApp]
    SwitchPkg --> InputData
    OpenCheckout --> InputData
    
    InputData --> SelectAccordion[Pilih Kategori: QRIS / VA & e-Wallet / Transfer Bank]
    SelectAccordion --> SelectChannel[Pilih Channel Pembayaran]
    
    SelectChannel --> StepInvoice[Step 2: Layar Invoice Pembayaran QRIS / VA]
    StepInvoice --> CountdownTimer[Timer 15 Menit + Progress Bar Berjalan]
    StepInvoice --> CopyDetails[Fitur 1-Klik Salin: No. Invoice, No. Rek/VA, Nominal Persis]
    StepInvoice --> GuideTabs[Petunjuk Cara Bayar: m-Banking, i-Banking, ATM]
    
    StepInvoice --> UserPay[User Melakukan Transfer / Scan QRIS]
    UserPay --> VerifyPay{Verifikasi Pembayaran}
    VerifyPay -->|Otomatis Webhook / Polling| CheckMode{Mode Pesanan?}
    
    CheckMode -->|Pesanan Baru| GenerateKey[Generate Kunci CSPRNG: jt-live-xxxx]
    CheckMode -->|Top-Up Kunci| AddBalance[Tambah Saldo ke Kunci Eksisting Secara Atomik]
    
    GenerateKey --> StepSuccess[Step 3: Layar Sukses & Animasi Centang Hijau Retina]
    AddBalance --> StepSuccess
    
    StepSuccess --> SendEmailTrigger[Kirim Email Invoice & Kredensial via Gmail SMTP]
    SendEmailTrigger --> EmailDelivered[Pelanggan Menerima Email Bersih + Checkmark Badge + API Key]
    StepSuccess --> SetupGuide[Lihat Panduan Setup di Beranda / Docs]
    SetupGuide --> ColokTools[Colok Base URL & Key ke Cursor / Claude Code / Chatbox / Python]
    ColokTools --> PromptUse[Kirim Prompt Coding / Bisnis]
    PromptUse --> RealtimeDeduct[Saldo Terpotong Otomatis Per Request Sesuai Token]
    RealtimeDeduct --> Done([Selesai: User Menikmati Akses Multi-AI Tanpa Kartu Kredit])
```

---

### 2.2 Alur Universal AI Gateway & Deduplikasi Saldo (AI Inference Flowchart)

```mermaid
sequenceDiagram
    autonumber
    actor Client as Klien AI (Cursor / Claude Code / Chatbox)
    participant Rewrite as Next.js Router (/v1/* -> /api/v1/*)
    participant Gateway as /api/v1/chat/completions
    participant Auth as Gateway Auth & Supabase DB
    participant Engine as Upstream Provider (Gemini / Pass-Through)
    participant Audit as Audit Logger (public.usage_logs)

    Client->>Rewrite: POST /v1/chat/completions (Bearer jt-live-...)
    Rewrite->>Gateway: Forward ke route handler internal
    Gateway->>Auth: Validasi Authorization Header & SHA-256 Hash
    
    alt API Key Tidak Ditemukan / Tidak Aktif
        Auth-->>Gateway: Return 401 Unauthorized
        Gateway-->>Client: Error 401: invalid_api_key
    else Saldo Habis (Balance <= 0)
        Auth-->>Gateway: Return 402 Payment Required
        Gateway-->>Client: Error 402: insufficient_quota
    else Autentikasi Sukses
        Auth-->>Gateway: Return KeyRecord & Saldo IDR
    end

    Gateway->>Gateway: Resolve Upstream Model (Gemini vs Frontier)
    
    alt Model = Gemini (e.g. gemini-3.8-flash)
        Gateway->>Engine: POST Google AI Studio (OpenAI-compatible endpoint)
    else Model = Frontier (Claude / GPT-4o / DeepSeek)
        Gateway->>Engine: Pass-Through ke https://api.tokotokenai.com/v1
    end

    alt Upstream Sukses
        Engine-->>Gateway: Stream chunks / JSON response
        Gateway-->>Client: Teruskan Stream SSE / JSON ke Klien
        Gateway->>Auth: Potong Saldo IDR (deductKeyBalance di Supabase & Local)
        Gateway->>Audit: Catat Riwayat ke public.usage_logs (Model, Token, Biaya)
    else Upstream Error / Timeout (500 / 502 / 504)
        Engine-->>Gateway: Error response
        Gateway->>Auth: Rollback pemotongan provisional (Saldo Tetap Utuh)
        Gateway-->>Client: Error 502: upstream_service_unavailable
    end
```

---

### 2.3 Alur Dual-Persistence Data (Cloud Database & Local Fallback)

```mermaid
flowchart LR
    A[Mutasi Transaksi / Kunci / Saldo] --> B{Supabase Cloud Terhubung?}
    B -->|Ya| C[Tulis ke PostgreSQL: public.orders / public.keys / public.usage_logs]
    B -->|Offline / Fallback| D[Tulis ke Local Atomic Store: data/store.json]
    C --> E[Sync Mirror ke Memory Cache Lokal]
    D --> E
    E --> F[Respon Instan < 50ms ke Pengguna]
```

---

### 2.4 Alur Sistem Notifikasi Email Server-Side (Gmail SMTP Integration)

```mermaid
sequenceDiagram
    autonumber
    actor User as Pengguna / Webhook
    participant Confirm as POST /api/orders/[id]/confirm
    participant Orders as src/lib/orders.ts (confirmOrder)
    participant Receipt as src/lib/receipt-email.ts
    participant SMTP as Gmail SMTP Server (smtp.gmail.com)
    actor Inbox as Gmail Inbox Pengguna

    User->>Confirm: Konfirmasi Pembayaran Lunas
    Confirm->>Orders: confirmOrder(orderId)
    Orders->>Orders: Terbitkan Kunci CSPRNG / Tambah Saldo Top-Up
    Orders->>Receipt: sendReceiptEmail({ customerName, customerEmail, packageName, priceIdr, paymentMethod, apiKey, invoiceId, isTopUp })
    
    Receipt->>Receipt: Muat GMAIL_USER, GMAIL_APP_PASSWORD & GMAIL_FROM_NAME ("Juragantoken — PT Rejeki Digital Cemerlang")
    alt Kredensial Lengkap & Valid
        Receipt->>SMTP: Connect via TLS Gmail Service
        Receipt->>SMTP: Kirim HTML Receipt v4 (Badge Centang Retina + Kartu Panduan /docs + API Key)
        SMTP-->>Inbox: Email Masuk dari "Juragantoken — PT Rejeki Digital Cemerlang"
        Receipt-->>Orders: Return { status: 'sent', messageId }
    else Kredensial Kosong / Mode Pengujian Lokal
        Receipt-->>Orders: Return { status: 'simulated' }
    end
    Orders->>Orders: Sinkronkan emailStatus ke Supabase Cloud & Local Store
```

---

### 2.5 Alur Webhook Otomatis Payment Gateway (Tripay, Midtrans, Xendit)

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Pelanggan (Transfer / Scan QRIS)
    participant PG as Payment Gateway (Tripay / Midtrans / Xendit)
    participant Webhook as POST /api/webhooks/payment
    participant Orders as lib/orders.ts (confirmOrder)
    participant Store as Supabase Cloud & Local Store
    participant Email as Nodemailer Worker

    Customer->>PG: Selesaikan Pembayaran Nominal Persis
    PG->>Webhook: Callback HTTP POST (Payload + Signature Header)
    
    alt Provider = Tripay
        Webhook->>Webhook: Verifikasi HMAC-SHA256 (x-callback-signature)
    else Provider = Midtrans
        Webhook->>Webhook: Verifikasi SHA-512 (orderId + statusCode + grossAmount + serverKey)
    else Provider = Xendit
        Webhook->>Webhook: Verifikasi x-callback-token
    end

    alt Signature Valid & Status = PAID / Settlement
        Webhook->>Orders: confirmOrder(orderId)
        Orders->>Store: Mutasi Status Order -> 'paid' & Tambah Saldo / Buat Kunci
        Orders->>Email: Kirim Bukti Pembayaran Resmi ke Email Pembeli
        Webhook-->>PG: Return HTTP 200 OK { success: true }
    else Signature Invalid
        Webhook-->>PG: Return HTTP 403 Forbidden { error: 'Invalid signature' }
    end
```

---

## 3. Spesifikasi Fungsional Produk (Feature Specifications)

| Modul | Komponen / Endpoint | Deskripsi Fungsional & Standar Teknis |
| :--- | :--- | :--- |
| **Universal AI Gateway** | `/v1/chat/completions`<br>`/api/v1/chat/completions` | Endpoint kompatibel 100% dengan OpenAI API. Mendukung Server-Sent Events (SSE) streaming dengan sanitasi chunk otomatis (`createOpenAISanitizerStream`), multi-tier Gemini resilience, proteksi rate-limiting (60/20 RPM), dan batas konkurensi 5 stream per key. |
| **Model Registry & Sync** | `/v1/models`<br>`/api/models/sync` | Mengembalikan daftar model yang tersedia (`gemini-3.8-flash`, `gemini-1.5-pro`, `claude-sonnet-5-5`, `claude-opus-5-5`, `gpt-4o`, `deepseek-chat`). Sinkronisasi harga live IDR per 1k token. |
| **Router Rewrite** | `next.config.ts` | Konfigurasi internal rewrites: mapping otomatis dari `/v1/:path*` ke `/api/v1/:path*` agar klien AI pihak ketiga (Cursor/Claude CLI) dapat langsung memanggil root URL. |
| **Deduplikasi Saldo & Metering** | `src/lib/gateway.ts` | Perhitungan tarif rupiah riil per request berdasarkan jumlah token input/output (baik non-streaming maupun akumulasi dinamis SSE streaming). Mengurangi `balance_idr` secara atomik via RPC `deduct_token_balance` di Supabase dan lokal. |
| **Audit Usage Logging** | `public.usage_logs` | Pencatatan riwayat pemakaian API setiap kali request inferensi selesai (mencatat model, provider, prompt tokens, completion tokens, biaya IDR, dan sisa saldo). |
| **Portal Cek Saldo & Riwayat Key** | `TokenBalanceModal.tsx`<br>`/api/keys/check` | Modal verifikasi saldo sisa IDR, estimasi token, status keaktifan permanen, tampilan daftar **Histori Pemakaian Terbaru** langsung dari `public.usage_logs`, proteksi rate-limiting (15 req/menit), masking kunci (`jt-live-...xxxx`), dan tombol 1-klik "Tempel Kunci Terakhir". |
| **Integrasi Cek Saldo ➔ Direct Top-Up** | `TokenBalanceModal.tsx` ➔ `PaymentModal.tsx` | Alur konversi langsung: tombol *"Top-Up Saldo Kunci Ini Sekarang ↗"* membuka kasir checkout dalam mode `topup` dengan data API Key yang langsung terisi dan terverifikasi otomatis. |
| **Mode Top-Up Kunci yang Ada** | `PaymentModal.tsx`<br>`src/lib/orders.ts` | Mode khusus untuk pelanggan lama yang ingin menambah saldo ke kunci yang sama tanpa perlu mengubah konfigurasi API key di Cursor atau terminal. |
| **In-Modal Package Switcher** | `PaymentModal.tsx` | Pemilih paket interaktif di dalam kartu ringkasan pesanan (*order summary*) untuk berpindah paket secara instan tanpa perlu menutup modal. |
| **Universal Webhook Engine** | `/api/webhooks/payment/route.ts` | Endpoint terpadu yang memproses notifikasi pembayaran otomatis (`PAID` & `EXPIRED`) dari Tripay (HMAC-SHA256), Midtrans (SHA-512), dan Xendit beserta sinkronisasi penuh ke Supabase. |
| **Sinkronisasi Kurs Real-Time (BI Rate)** | `CurrencyRateModal.tsx`<br>`src/app/page.tsx` | Menampilkan modal kurs valas Bank Indonesia dengan visual grafik tren historis (1HR s/d Maks), perhitungan margin proteksi selisih kurs, dan pemicu pembaruan katalog tarif live. |
| **Kalkulator Penghematan AI** | `SavingsCalculator.tsx` | Kalkulator interaktif perbandingan biaya langganan bulanan ($20/bulan) vs sistem prabayar IDR Juragan Token sesuai intensitas pemakaian pengguna. |
| **Katalog Model Favorit** | `src/app/page.tsx` | Fitur simpan/bookmark model AI favorit dengan filter `Tersimpan (★)` yang tersimpan di memori browser pengguna. |
| **Panduan Setup 4-in-1 & Halaman `/docs`** | `SetupGuides.tsx`<br>`src/app/docs/page.tsx` | Tab panduan interaktif siap salin di beranda serta halaman dokumentasi mandiri (`/docs`) untuk: Cursor AI, Windsurf, Claude Code CLI, Chatbox, dan Python/Node.js SDK. |
| **Halaman Status & Kesehatan Cloud** | `src/app/status/page.tsx`<br>`/api/supabase/status` | Dashboard pemantauan status operasional gateway, latensi database Supabase Cloud, dan sinkronisasi dua arah (`syncBidirectionalStore`). |
| **Halaman Legalitas & Kepatuhan** | `/privacy`, `/terms` | Halaman Kebijakan Privasi (*Zero-Retention Prompt Privacy*) dan Syarat & Ketentuan layanan ritel kredit API. |
| **Sistem Checkout Multi-Channel & Accordion** | `PaymentModal.tsx` | Modal checkout 3 langkah dengan navigasi accordion interaktif bersusun halus (QRIS, VA & e-Wallet, Transfer Bank), validasi anti-typo domain email (`@gmai.com`, dll.), dan integrasi WhatsApp. |
| **Invoice Standar Traveloka / Tiket.com** | `PaymentModal.tsx` (Step 2) | Layar invoice pembayaran resmi OTA benchmark: countdown timer 15 menit dengan recovery batas waktu habis, tombol 1-klik salin nomor invoice, salin nomor rekening/VA, salin nominal persis, serta petunjuk pembayaran multi-tab. |
| **Floating WhatsApp & Notifikasi CS** | `FloatingWhatsApp.tsx`<br>`PaymentModal.tsx` | Tombol mengambang (*floating widget*) konsultasi WhatsApp di pojok kanan bawah layar (responsif desktop & mobile), konfirmasi bayar WhatsApp di Step 2, dan cadangkan kredensial di Step 3 (`081226983990`). |
| **Layanan Email Kuitansi Otomatis** | `src/lib/receipt-email.ts`<br>`/api/test-email` | Pengiriman bukti bayar resmi dan kredensial API Key otomatis dari server (`confirmOrder`) via Gmail SMTP dengan nama pengirim **Juragantoken — PT Rejeki Digital Cemerlang**, badge centang Retina identik website (`PaymentSuccessMark`), dan tombol panduan `/docs`. |
| **SEO & OpenGraph Metadata** | `src/app/layout.tsx` | Metadata komersial profesional: Title, Description berdaya konversi tinggi, OpenGraph WhatsApp preview, Twitter card, Canonical URL, dan bebas dari kata "simulasi". |

---

### 3.1 Arsitektur Pembayaran & Standar Desain Invoice (Benchmark Traveloka & Tiket.com)

1. **Pengelompokan Kanal Pembayaran (Interactive Accordion):**
   - **QRIS Instan:** Mendukung BCA, Mandiri, BRI, BNI, GoPay, OVO, ShopeePay, DANA, dan LinkAja (Bebas Biaya Admin, verifikasi instan).
   - **Virtual Account & e-Wallet:** Menampilkan 8 pilihan (DANA, ShopeePay, OVO, GoPay, BCA VA, Mandiri VA, BRI VA, BNI VA) dengan badge biaya transparan.
   - **Transfer Bank:** 5 bank nasional (BCA, Mandiri, BRI, BNI, BSI) dengan verifikasi cepat & rekening terdaftar resmi.
2. **Layar Invoice Resmi (Step 2):**
   - **Timer Dinamis:** 15 menit hitung mundur dengan progress bar visual berwarna emas/amber dan tombol *Perbarui Tagihan ↻* saat kedaluwarsa.
   - **Identitas Invoice & Order ID:** Nomor unik (`INV-YYYYMMDD-XXXX`) dengan tombol 1-klik salin.
   - **Nomor Rekening / VA Monospace Fit:** Disajikan dengan spasi terpisah yang pas tanpa terpotong di layar mobile berlayar sempit.
   - **Nominal Transfer Persis:** Angka rupiah total tebal dengan tombol 1-klik salin jumlah transfer.
   - **Petunjuk Cara Pembayaran Multi-Tab:** Tab interaktif `m-Banking`, `i-Banking`, dan `ATM`.

---

## 4. Status Implementasi Detail (Audit Codebase)

```
[✓] SUDAH DIIMPLEMENTASIKAN (100% Siap & Berfungsi di Codebase)
[~] SEBAGIAN / SIAP AKTIVASI (Logika Siap, Memerlukan Kredensial / Saklar Produksi)
[ ] ROADMAP TAHAP BERIKUTNYA
```

### 4.1 AI Gateway & Inference Engine
- [x] **[✓] Endpoint Kompatibel OpenAI (`/v1/chat/completions`):** Streaming SSE & non-streaming JSON aktif dengan sanitasi chunk otomatis.
- [x] **[✓] Endpoint Daftar Model (`/v1/models`):** JSON response berstandar OpenAI models schema.
- [x] **[✓] Rewrites Router (`next.config.ts`):** Mapping `/v1/*` ke `/api/v1/*` selesai.
- [x] **[✓] Direct Master Key Routing Google Gemini:** Routing `gemini-3.8-flash` & `gemini-1.5-pro` langsung ke Google AI Studio dengan multi-tier resilience & key pool rotation.
- [x] **[✓] Pass-Through Engine Frontier Models:** Routing Claude Opus 5.5, Claude Sonnet 5.5, GPT-4o, dan DeepSeek diteruskan ke `UPSTREAM_ENGINE_URL` (`api.tokotokenai.com`) dengan graceful fallback.
- [x] **[✓] Pemotongan Saldo Real-Time (`deductKeyBalance`):** Pemotongan IDR per request berbasis volume token dinamis (baik JSON maupun akumulasi SSE streaming) via RPC atomik Supabase.
- [x] **[✓] Rate-Limiting & Concurrency Protection:** Pembatasan 60 RPM (model umum), 20 RPM (frontier), dan maksimal 5 stream simultan per API key.
- [x] **[✓] Audit Log Pemakaian (`recordUsageLog`):** Pencatatan riwayat pemakaian ke `public.usage_logs` dan ditampilkan langsung di modal Cek Saldo.

### 4.2 Data & Database Cloud (Supabase)
- [x] **[✓] Migrasi Tabel Orders & Keys:** `public.orders` (termasuk kolom `is_top_up` & `target_key_hash`) dan `public.keys` aktif dengan Row Level Security (RLS).
- [x] **[✓] Migrasi Tabel Usage Logs:** `public.usage_logs` aktif dengan indeks pencarian per key hash dan waktu.
- [x] **[✓] Autentikasi Kunci SHA-256:** Kunci `jt-live-...` dienkripsi satu arah dengan SHA-256 sebelum disimpan. Kunci mentah tidak pernah disimpan permanen di database.
- [x] **[✓] Serverless Dual-Persistence & Hydration:** Sinkronisasi otomatis ke Supabase Cloud untuk seluruh status pesanan (`pending`, `paid`, `expired`) dengan fallback `/tmp/juragan-token-store.json` di Vercel.

### 4.3 E-Commerce, Kasir, Email & Bantuan Pelanggan
- [x] **[✓] Alur Checkout Kunci Baru & Top-Up Kunci Eksisting:** Teruji penuh di `PaymentModal.tsx` dan `orders.ts`.
- [x] **[✓] In-Modal Package Switcher:** Pengguna dapat berpindah paket ritel langsung di dalam modal.
- [x] **[✓] Integrasi Direct Top-Up & Riwayat Pemakaian di Cek Saldo:** Menampilkan daftar pemakaian terakhir dari `usage_logs` serta tombol *"Top-Up Saldo Kunci Ini Sekarang ↗"*.
- [x] **[✓] Universal Webhook Handler (`/api/webhooks/payment`):** Verifikasi signature Tripay, Midtrans, dan Xendit.
- [x] **[✓] Email Kuitansi Otomatis Gmail SMTP (`receipt-email.ts`):** Terkirim otomatis atas nama **Juragantoken — PT Rejeki Digital Cemerlang** lengkap dengan badge centang Retina identik website dan panduan `/docs`.
- [x] **[✓] Floating WhatsApp Consultation Widget (`FloatingWhatsApp.tsx`):** Tombol bantuan mengambang responsif di pojok kanan bawah layar.
- [x] **[✓] Panduan Setup Interaktif 4-in-1 & Halaman `/docs`, `/status`, `/privacy`, `/terms`:** Lengkap dan aktif.
- [x] **[✓] Metadata SEO & OpenGraph:** Tampilan share WhatsApp profesional dan bebas kata "simulasi".

### 4.4 Komponen Kesiapan Operasional & Hardening Produksi
- [x] **[✓] Penguncian Mode Produksi (`DEMO_MODE=false`, `NEXT_PUBLIC_DEMO_MODE=false`, `PRODUCTION_HARDENED=true`):** Aktif di Netlify Production; endpoint konfirmasi demo (`BUG-007`) terkunci `403`.
- [x] **[✓] Master Engine AI Upstream (`UPSTREAM_ENGINE_KEY` & `GEMINI_API_KEY`):** Terpasang di Netlify Production dalam mode `live_central_engine`.
- [x] **[✓] Sandi Aplikasi Gmail SMTP (16 Karakter):** Sudah dikonfigurasi dan aktif mengirim email di Netlify Production.
- [ ] **[~] Gambar QRIS Merchant Resmi / Dynamic QRIS API (Payment Gateway Otomatis):** Mode pembayaran saat ini berjalan pada verifikasi transfer + bukti SS (`manual`); menunggu gambar QRIS ber-NMID resmi & kredensial *Create Transaction* Tripay/Midtrans/Xendit bila diotomatiskan.

---

## 5. Spesifikasi Teknis Metering Saldo & Kurs USD/IDR Real-Time

Setiap request inferensi yang melalui ketiga protokol gateway (`/v1/chat/completions`, `/v1/messages`, dan `/v1beta/models/*`) dihitung biayanya secara presisi berdasarkan rasio harga masing-masing model katalog (`ratio` & `completionRatio`) dikalikan dengan **kurs USD/IDR real-time (`activeUsdRate`)** dari `getLiveUsdIdrRate()` ([`src/lib/exchange-rate.ts`](../src/lib/exchange-rate.ts)):

$$\text{Biaya (IDR)} = \max\left(\text{MinCost},\; \left\lceil \frac{\text{Prompt Tokens} \times \text{InputUSD}_{1\text{M}} + \text{Completion Tokens} \times \text{OutputUSD}_{1\text{M}}}{1.000.000} \times \text{Kurs Live USD/IDR} \right\rceil\right)$$

- **Sumber Kurs Live & Cache 15 Menit (`src/lib/exchange-rate.ts`):** Mengambil kurs pasar spot terbaru dari `open.er-api.com` (primer) dengan *failover* otomatis ke `api.frankfurter.app` (cadangan ECB) dan fallback snapshot `USD_RATE` (`Rp 18.075`), di-cache selama 15 menit dengan *in-flight deduplication* serta opsional margin proteksi valas `FX_SPREAD_PERCENT`. Kurs aktif disematkan pada header respons `x-juragan-usd-rate`.
- **Fallback Model Non-Katalog:** Apabila ID model kustom belum terdaftar di katalog lokal, gateway menggunakan tarif pengaman proporsional yang juga diskalakan terhadap `activeUsdRate / USD_RATE`:

| Kategori Model Fallback | Contoh Model | Tarif Dasar Acuan (pada Kurs Dasar) | Minimal Potong per Request | Jalur Pemrosesan |
| :--- | :--- | :---: | :---: | :--- |
| **Gemini Flash (Super Hemat)** | `gemini-3.8-flash`, `gemini-2.0-flash` | Proporsional `ratio` × Kurs Live | Rp 5 (diskalakan kurs) | Direct Google AI Studio / Central Engine |
| **Gemini Pro (Analisis & Riset)** | `gemini-1.5-pro`, `gemini-4-argon` | Proporsional `ratio` × Kurs Live | Rp 10 (diskalakan kurs) | Direct Google AI Studio / Central Engine |
| **Frontier Coding & Reasoning** | `claude-sonnet-5-5`, `claude-opus-5-5`, `gpt-6.2-astra`, `deepseek-v4.1-flash` | Proporsional `ratio` × Kurs Live | Rp 15 – Rp 25 (diskalakan kurs) | Pass-Through Central Engine |

*Catatan untuk Streaming (SSE):* Saat client menggunakan opsi `stream: true`, sistem memotong estimasi saldo provisional di awal stream, mencatat log audit pemakaian, dan jika upstream gagal merespons, saldo provisional di-rollback seketika.

---

## 6. Spesifikasi Integrasi Klien (4-in-1 Client Connectors)

Sistem Juragan Token menjamin kompatibilitas 100% dengan 4 alat kerja utama pengembang:

### 6.1 Cursor AI & Windsurf IDE
- **Base URL:** `https://juragan-token-web.netlify.app/v1` (atau `http://localhost:3000/v1` pada tahap lokal)
- **API Key:** `jt-live-xxxxxxxxxxxxxxxxxxxx`
- **Model Override:** `claude-sonnet-5-5`, `gpt-4o`, `gemini-3.8-flash`
- **Konfigurasi:** Masuk ke `Cursor Settings` > `Models` > Aktifkan `OpenAI API Key` > Masukkan Base URL & API Key.

### 6.2 Claude Code CLI (Terminal Anthropic)
- **Environment Variables:**
  ```bash
  export ANTHROPIC_BASE_URL="https://juragan-token-web.netlify.app"
  export ANTHROPIC_API_KEY="jt-live-xxxxxxxxxxxxxxxxxxxx"
  ```
- **Eksekusi:** Jalankan perintah `claude` langsung di terminal kerja.

### 6.3 Chatbox (Desktop & Web App)
- **AI Model Provider:** Pilih `OpenAI API`
- **API Host:** `https://juragan-token-web.netlify.app` (otomatis menambahkan `/v1`)
- **API Key:** `jt-live-xxxxxxxxxxxxxxxxxxxx`
- **Model:** `claude-opus-5-5` atau `gemini-3.8-flash`

### 6.4 Python OpenAI SDK
```python
from openai import OpenAI

client = OpenAI(
    base_url="https://juragan-token-web.netlify.app/v1",
    api_key="jt-live-xxxxxxxxxxxxxxxxxxxx"
)

response = client.chat.completions.create(
    model="gemini-3.8-flash",
    messages=[{"role": "user", "content": "Halo Juragan Token!"}]
)
print(response.choices[0].message.content)
```

---

## 7. Matriks Variabel Lingkungan (Environment Variables Matrix)

| Nama Variabel | Wajib/Opsional | Nilai Default / Format | Fungsi & Keterangan |
| :--- | :---: | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Wajib | `https://juragan-token-web.netlify.app` | URL domain publik website untuk canonical SEO, OpenGraph, dan callback OAuth. |
| `GATEWAY_BASE_URL` | Wajib | `https://juragan-token-web.netlify.app/v1` | URL gateway pelanggan pada email bukti pembayaran & workbench `/docs`. |
| `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL` | Wajib | `https://<project-ref>.supabase.co` | Endpoint REST API & Auth Cloud PostgreSQL Supabase. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY` | Wajib | `sb_publishable_...` | Kunci publik/publishable untuk autentikasi dan query RLS Supabase. |
| `SUPABASE_SECRET_KEY` | Opsional | `sb_secret_...` | Service Role Secret Key khusus server-side untuk operasi Admin & atomic RPC. |
| `SUPABASE_JWKS_URL` | Opsional | `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` | Endpoint JWKS untuk verifikasi signature JWT sesi pengguna secara cepat di server. |
| `GEMINI_API_KEY` | Wajib | `AIza...` / `AQ....` | Master API Key Google AI Studio untuk pemrosesan direct model Gemini Flash/Pro. |
| `UPSTREAM_ENGINE_URL` | Wajib | `https://api.tokotokenai.com/v1` | Endpoint Central Engine untuk pass-through request Claude, GPT, DeepSeek, Qwen, Kimi, GLM. |
| `UPSTREAM_ENGINE_KEY` | Wajib (Prod) | `sk-...` | Master API Key rahasia server untuk autentikasi ke supplier Central Engine. |
| `GOOGLE_OAUTH_CLIENT_ID` | Disarankan | `<id>.apps.googleusercontent.com` | Mengaktifkan **Direct Google OAuth (`id_token + form_post`)** agar layar Google menampilkan Juragan Token, bukan `*.supabase.co`. |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Opsional | `GOCSPX-...` | Opsional untuk mengaktifkan alur Direct Google OAuth `authorization_code`. |
| `GMAIL_USER` / `GMAIL_APP_PASSWORD` | Opsional | `email@gmail.com` / 16 digit sandi | Kredensial SMTP Gmail untuk pengiriman email bukti transaksi, reset sandi, dan OTP 6 digit. |
| `GMAIL_FROM_NAME` | Opsional | `Juragantoken — PT Rejeki Digital Cemerlang` | Nama pengirim resmi yang tampil di inbox pembeli. |
| `REQUIRE_SIGNUP_OTP` | Opsional | `"true"` / `"false"` | Override verifikasi OTP 6 digit pendaftaran `/signup` (default aktif otomatis saat SMTP/hardening aktif). |
| `FX_SPREAD_PERCENT` | Opsional | `"0"` – `"50"` (default `"0"`) | Persentase margin proteksi selisih kurs di atas kurs spot USD/IDR live pada `src/lib/exchange-rate.ts`. |
| `PAYMENT_ACCOUNT_MODE` | Opsional | `"temporary"` / `"official"` | Mode rekening tujuan pembayaran manual di `/dashboard` (`temporary` = DANA + QRIS uji coba; `official` = rekening PT resmi tanpa ubah kode). |
| `PAYMENT_BENEFICIARY_NAME` | Opsional | `WAHYU ARGO` / `PT REJEKI DIGITAL CEMERLANG` | Nama penerima resmi pada kartu tujuan pembayaran QRIS, E-Wallet, dan Transfer Bank. |
| `PAYMENT_QRIS_IMAGE_URL` / `PAYMENT_QRIS_NMID` | Opsional | `/images/qris-dana-testing.jpg` | Path/URL gambar QRIS aktif (mendukung perbesar & unduh) serta nomor NMID opsional. |
| `PAYMENT_DANA_NUMBER` | Opsional | `081226983990` | Nomor akun DANA sekaligus pembentuk otomatis kode Virtual Account Top-Up BCA (`3901`), Mandiri (`89508`), BRI (`88810`), dan BNI (`8881`). |
| `PAYMENT_GOPAY_NUMBER` / `PAYMENT_SHOPEEPAY_NUMBER` / `PAYMENT_OVO_NUMBER` | Opsional | Nomor E-Wallet | Mengaktifkan kanal E-Wallet tambahan secara otomatis bila diisi. |
| `PAYMENT_BANK_NAME` / `PAYMENT_BANK_CODE` / `PAYMENT_BANK_ACCOUNT` | Opsional | Mis. `BCA` / `014` / No. Rek | Mengaktifkan kanal Transfer Bank langsung rekening korporat PT Rejeki Digital Cemerlang. |
| `TRIPAY_PRIVATE_KEY` / `MIDTRANS_SERVER_KEY` / `XENDIT_CALLBACK_TOKEN` | Opsional | String Kunci Rahasia | Kunci verifikasi callback webhook untuk provider Payment Gateway live. |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Wajib | `6281226983990` | Nomor WhatsApp resmi Customer Care & Konfirmasi Pesanan. |
| `PRODUCTION_HARDENED` | Wajib (Prod) | `"true"` / `"false"` | Mengunci mode produksi *fail-closed* (menonaktifkan simulasi demo & seeded fallback). |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | Wajib | `"true"` / `"false"` | Mengontrol tombol simulasi bayar di backend dan modal frontend (`"false"` di produksi). |
| `ADMIN_SECRET` / `ADMIN_EMAILS` | Wajib | String acak 32+ char / CSV email | Kunci admin API internal & daftar email berhak menjadi administrator `/admin`. |

---

## 8. Tata Kelola, Keamanan & Metrik Produk (Product Governance & KPIs)

### 8.1 Kebijakan Privasi Data & Zero-Prompt Retention
Juragan Token didesain dengan prinsip keamanan data (*privacy-by-design*):
- **Stateless Streaming:** Seluruh payload percakapan pengguna (prompt, kode, dokumen, instruksi sistem) diteruskan secara langsung ke upstream provider melalui memori RAM tanpa pernah disimpan ke disk lokal maupun database PostgreSQL.
- **Audit Terbatas:** Tabel audit `usage_logs` hanya mencatat metrik kuantitatif: hash kunci API, nama model, jumlah prompt token, completion token, biaya rupiah, dan stempel waktu.

### 8.2 Concurrency Control & Runaway Spend Protection
- **Batas Konkurensi:** Maksimal 5 stream simultan per API key untuk menjaga stabilitas jalur upstream.
- **Rate-Limiting Kunci:** 60 request/menit untuk model umum, 20 request/menit untuk model frontier reasoning.
- **Pencegahan Saldo Minus:** Validasi saldo ketat sebelum inferensi dimulai memastikan pemakaian tidak pernah melampaui sisa saldo rupiah.

### 8.3 Target Metrik Keberhasilan Produk (KPIs)
1. **Checkout Completion Rate:** $\ge 70\%$ dari pengunjung yang membuka modal checkout berhasil menyelesaikan transaksi hingga `paid`.
2. **Top-Up Retention Rate:** $\ge 40\%$ pelanggan aktif melakukan pengisian ulang saldo dalam 30 hari.
3. **Gateway Proxy Latency Overhead:** Rata-rata penambahan latensi oleh gateway $\le 45\text{ ms}$.
4. **Instant Payment Activation:** Pembayaran terkonfirmasi otomatis dan kunci/saldo aktif dalam waktu $\le 5\text{ detik}$.

---

## 9. Langkah Verifikasi Fungsional (Sebelum Go-Live)

1. **Uji Coba Inferensi Kunci Aktif:**
   - Gunakan kunci aktif pelanggan (`jt-live-xxxxxxxxxxxxxxxxxxxx`) untuk memanggil `POST /v1/chat/completions` dengan model `gemini-3.8-flash`.
   - Pastikan saldo di Supabase berkurang sesuai formula tarif.
   - Pastikan log transaksi tercatat di tabel `public.usage_logs`.
2. **Uji Coba Portal Cek Saldo & Top-Up Terusan:**
   - Masukkan kunci ke modal *Cek Saldo Key* di beranda.
   - Tekan tombol *Top-Up Saldo Kunci Ini Sekarang ↗* dan pastikan kasir terbuka dalam mode top-up dengan kunci terisi.
3. **Uji Coba Alur Pesanan Portal `/dashboard` & `PaymentModal`:**
   - Buka form pesanan di `/dashboard`, uji pilihan QRIS Instan & DANA/VA (`081226983990`), kode unik 3 digit, serta upload bukti transfer.
4. **Transisi Produksi Terakhir:**
   - Masukkan Sandi Aplikasi Gmail ke `GMAIL_APP_PASSWORD`.
   - Unggah gambar QRIS merchant resmi.
   - Ubah `NEXT_PUBLIC_DEMO_MODE="false"`.


---

## 10. Pembaruan v3.0.0 — Company Profile, Showcase Keahlian Model AI, & Roadmap Enterprise B2B

### 10.1 Perubahan Positioning & Mode Tampilan (`NEXT_PUBLIC_ENABLE_CHECKOUT`)
Pada rilis **v3.0.0**, tampilan depan website **Juragantoken** (`One Gateway. Every Intelligence.`) difokuskan sebagai **Company Profile & Katalog Keahlian Model LLM** tanpa menghapus kode backend pembayaran yang sudah dibangun:
- **Feature Flag (`src/lib/site-config.ts`):**
  - `ENABLE_CHECKOUT = process.env.NEXT_PUBLIC_ENABLE_CHECKOUT === "true"` (default: `false`).
  - `SHOW_CATALOG_PRICING = ENABLE_CHECKOUT` (default: `false`).
- **Saat Mode Company Profile (`ENABLE_CHECKOUT = false`):**
  - Seluruh tombol *"Beli Token"*, seksi *Paket Prabayar Ritel* (`#katalog-retail`), *Bundle Banner*, serta nominal harga Rupiah per token/gambar disembunyikan dari UI kartu katalog maupun `ModelDetailModal`.
  - Seluruh route backend (`/api/orders`, `/api/webhooks/payment`, `/api/v1/chat/completions`, `/api/keys/check`) dan komponen `PaymentModal.tsx` tetap tersimpan utuh di codebase dan dapat diaktifkan kembali kapan saja dengan menyetel `NEXT_PUBLIC_ENABLE_CHECKOUT="true"`.
  - Nomor WhatsApp untuk pengujian dan konsultasi tetap menggunakan `0812-2698-3990` (`NEXT_PUBLIC_WHATSAPP_NUMBER`).

### 10.2 Kurasi Keahlian & Efektivitas Model AI
Untuk membantu calon pengguna dan tim teknis memilih model yang tepat tanpa kebingungan ratusan nama model, halaman utama menyediakan **Showcase Keahlian Model (`ModelExpertiseShowcase.tsx`)** dan **Animasi Marquee Model (`LogoMarquee.tsx`)** yang terbagi ke dalam tiga fokus beban kerja:
1. **Ngoding & Arsitektur Sistem:**
   - **Model Unggulan:** `Claude Opus 5.5` (`claude-opus-5-5`), `Chat GPT 6 Astra` (`chatgpt-6-astra`), `Gemini 4 Argon` (`gemini-4-argon`), serta `Claude Sonnet 5.5` (`claude-sonnet-5-5`).
   - **Efektivitas:** Refactoring multi-file, debugging algoritma kompleks, perancangan API/database, dan integrasi langsung di Cursor IDE maupun Claude Code CLI.
2. **Riset, Analisa & Penalaran Mendalam:**
   - **Model Unggulan:** `GPT-6 Sol` (`gpt-6-sol`), `GPT-5.6 Terra` (`gpt-5.6-terra`), `GPT-6 Luna` (`gpt-6-luna`), dan `DeepSeek V4 Pro` (`deepseek-v4-pro`).
   - **Efektivitas:** Kajian dokumen panjang, sintesis laporan riset, evaluasi hipotesis, dan penalaran logika bertahap.
3. **Operasional Cepat & Efisiensi Biaya:**
   - **Model Unggulan:** `DeepSeek V4 Flash` (`deepseek-v4-flash`), `DeepSeek V3 Chat` (`deepseek-chat-v3`), `Qwen 3.7 Max` (`qwen3.7-max`), `Qwen 3.6 Flash` (`qwen3.6-flash`), serta model ekosistem Asia lainnya (`GLM 5.3 Flash`, `Kimi K2.6 Flash`, `MiniMax M2.7`).
   - **Efektivitas:** Chatbot layanan pelanggan, ekstraksi JSON terstruktur, translasi, dan automasi harian berbiaya rendah dengan throughput tinggi.

### 10.3 Komponen Visual & Animasi Baru (`src/components/landing/`)
- **`HeroOrbit.tsx`:** Visualisasi cincin orbit berputar (`@keyframes jt-orbit-spin` + counter-rotation agar logo provider tetap tegak) yang mengelilingi hub `juragantoken.` (`/v1/chat/completions`), dilengkapi pratinjau konsol request OpenAI-compatible.
- **`LogoMarquee.tsx`:** Dua baris chip model + logo provider bergerak berlawanan arah secara halus, berhenti saat di-hover, dan membuka modal spesifikasi model saat diklik.
- **`ModelExpertiseShowcase.tsx`:** Panel tab interaktif untuk membandingkan model unggulan Ngoding, Riset, dan Hemat Biaya beserta tombol pintas ke filter katalog.
- **`GatewayFlow.tsx`:** Diagram alir SVG beranimasi (`stroke-dashoffset`) yang memperlihatkan satu titik integrasi menuju berbagai provider AI global.
- **`WhyChooseUs.tsx`:** Empat pilar keunggulan aktual Juragantoken dan tabel perbandingan pendekatan integrasi menggunakan **kategori netral** (*Daftar Langsung per Vendor* vs *Platform Agregator Umum* vs *Juragantoken Gateway*) guna menghindari risiko *comparative advertising* terhadap merek pihak ketiga.
- **Kepatuhan Aksesibilitas & Performa:** Seluruh animasi hanya menggunakan properti GPU (`transform`, `opacity`, `stroke-dashoffset`) tanpa library eksternal, serta mematuhi `@media (prefers-reduced-motion: reduce)`.

### 10.4 Status Realisasi Roadmap Enterprise B2B (Update v4.0.0)
Kebutuhan korporat di bawah ini berasal dari dokumen presentasi B2B (*PT Rejeki Digital Cemerlang*) dan sebagian besar telah terealisasi penuh di rilis **v4.0.0**:

| Modul Roadmap B2B | Deskripsi Kebutuhan | Status Implementasi Saat Ini (v4.0.0) | Target Pengembangan Lanjutan |
| :--- | :--- | :--- | :--- |
| **1. Kontrol Whitelist IP (Tim IT)** | Membatasi penggunaan Virtual API Key hanya dari alamat IP server kantor atau VPN korporat agar key tetap aman bila bocor. | **✓ Sudah Aktif:** Kolom `allowed_ips`, fungsi `isIpAllowed()` (IPv4 eksak, wildcard `.*`, subnet `/24`) di `src/lib/gateway.ts`, serta form edit di `/admin` (`PATCH /api/admin/keys/[hash]`). Request dari IP non-terdaftar ditolak `403 ip_not_whitelisted_or_inactive`. | Penambahan wildcard CIDR arbitrer (`/16`, `/20`, IPv6) serta self-service IP whitelist dengan OTP/approval di `/dashboard`. |
| **2. Identitas Korporat & Alokasi Multi-Key** | Pengelolaan key per perusahaan & departemen (Engineering, Finance, Legal, Marketing) di bawah satu akun Gmail / portal. | **~ Sebagian Aktif:** Metadata `accountTier` (`standard` \| `enterprise`), `companyName`, dan `department` tersimpan pada `orders` & `keys` (tabel PostgreSQL `public.keys`). | Normalisasi tabel `public.organizations` & `public.departments` dengan *shared master wallet* serta limit kuota bulanan otomatis per sub-key. |
| **3. Invoice B2B, Bukti SS Pembayaran & Permintaan Faktur Pajak** | Pengadaan saldo melalui **PT Rejeki Digital Cemerlang** lengkap dengan nomor invoice resmi, NPWP, permintaan Faktur Pajak, dan bukti screenshot transfer. | **✓ Sudah Aktif:** Komponen cetak `InvoiceDocument` (kop PT Rejeki Digital Cemerlang, detail NPWP, badge Faktur Pajak & status Lunas/Pending), `ProofUploadDropzone` (PNG/JPG/WebP base64 terkompresi), Slide-Over Drawer Admin 760px, serta migrasi SQL `20261120020000_order_payment_proof_invoice.sql`. | Otomasi integrasi nomor seri e-Faktur DJP & PDF generator server-side untuk pengunduhan dokumen pajak langsung dari `/dashboard`. |
| **4. SLA Korporat & Jalur Principal** | Ketersediaan tinggi dan dukungan teknis terdedikasi untuk beban transaksi enterprise. | Fallback hybrid Gemini + Central Engine (`live_central_engine` / `hybrid_gemini_fallback`) & rate-limit 60/20 RPM sudah aktif. | Multi-region failover upstream, distributed Redis rate limiter, serta halaman *public uptime telemetry*. |

---

## 11. Pembaruan v4.0.0 — Portal User & Admin, Invoice & Bukti SS Transaksi, Precision Docs Workbench, & Next.js 16.4.6

Rilis **v4.0.0** menutup siklus penuh *end-to-end* mulai dari pendaftaran pengguna, pengajuan pesanan + upload screenshot transfer, verifikasi Admin via Slide-Over Drawer, penerbitan 1 Universal API Key (`jt-live-...`), hingga penggunaan langsung dari IDE & Terminal CLI di **Windows, macOS, dan Linux**:

1. **Upgrade Core Framework (`Next.js 16.4.6` + `eslint-config-next 16.4.6`):**
   - Menutup celah keamanan dependensi (`npm audit --omit=dev` = `0 vulnerabilities`) serta mempertahankan build bersih pada seluruh 32 route App Router + Turbopack + `proxy.ts`.
2. **Portal Autentikasi & RBAC (`src/lib/auth.ts`, `src/proxy.ts`):**
   - Route terproteksi `/login`, `/dashboard` (role `user`), dan `/admin` (role `admin`).
   - Mendukung **Supabase Auth** penuh serta **Local Dev Fallback** otomatis dengan akun ter-seed (`admin@juragantoken.id`, `budi.dev@gmail.com`, `sari.analytics@gmail.com`) saat `.env.local` belum terhubung ke Postgres produksi.
   - Proteksi server-side (`requireAdmin()`, `requireUser()`, ownership validation anti-IDOR pada `PATCH /api/user/dashboard`).
3. **Alur Invoice Resmi & Bukti Pembayaran Screenshot (SS):**
   - **Database & Validasi:** Kolom `payment_proof_url`, `payment_proof_name`, `payment_proof_uploaded_at`, `payment_proof_uploaded_by`, dan `payment_reference` pada tabel `public.orders` (migrasi `20261120020000_order_payment_proof_invoice.sql`). Validasi ketat `validatePaymentProofUrl()` di `src/lib/admin-service.ts` hanya menerima gambar raster PNG/JPG/WebP base64 (`<= 1_200_000` karakter), path lokal `/images/...`, atau `https://`, dan langsung menolak payload SVG/XSS dengan HTTP `400`.
   - **Komponen UI Portal (`src/components/portal/`):**
     - `InvoiceDocument.tsx`: Dokumen invoice & kwitansi resmi PT Rejeki Digital Cemerlang lengkap dengan status lunas/pending, rincian NPWP & Faktur Pajak, metode pembayaran, referensi bank, API Key tersamarkan, dan fitur cetak/simpan PDF.
     - `ProofUploadDropzone.tsx`: Komponen unggah screenshot transfer dengan pratinjau langsung, kompresi gambar sisi klien, dan validasi format aman.
   - **Admin Console Redesign (`src/app/admin/AdminDashboardClient.tsx`):**
     - Tata letak 4 tab sidebar ramping (*Ringkasan*, *Pesanan & Invoice*, *User & API Key*, *Audit Log*) bebas tumpang tindih tabel (`overflow-x` bersih di desktop 1440px dan mobile 390px) serta *FloatingWhatsApp* otomatis disembunyikan di `/admin`.
     - **Signature 760px Slide-Over Drawer:** Memungkinkan Admin memeriksa bukti screenshot transfer beresolusi penuh (*Perbesar Penuh* / *Unduh SS*), memperbarui referensi/SS, meninjau & mencetak `InvoiceDocument` resmi, dan mengeksekusi aksi *Setujui & Terbitkan API Key* tanpa meninggalkan konteks tabel.
4. **Precision Docs Workbench (`/docs`):**
   - Konfigurasi interaktif berbasis `1 Universal Key` (`jt-live-...`) dengan pengalih OS **macOS / Linux / Windows PowerShell / Windows CMD** yang persisten via `localStorage` (`jt-docs-os`), pemilih model cepat across 10 provider, token & syntax highlighting murni CSS tanpa pustaka berat, serta contoh siap tempel untuk **Claude Code CLI, OpenAI Codex CLI, Cursor IDE, Windsurf IDE, Gemini CLI, Continue.dev, VS Code, Python SDK, Node.js SDK, dan cURL**.
5. **Pembaruan v4.1.0 — Perampingan Company Profile 8-Blok + Flexbox Mobile Reflow + Self-Service Model Ordering (`/dashboard`):**
   - **Landing Page 8-Blok Ringkas (`src/app/page.tsx`, `src/app/landing.css`):** Mempertahankan 100% desain visual asli sembari meringkas struktur dari 13 blok menjadi 8 blok (Navbar 4 menu `Solusi B2B`, `Cara Kerja`, `Katalog`, `FAQ`; Hero + Platform Metrics + Marquee 10 Provider; Solusi Enterprise B2B `PT Rejeki Digital Cemerlang` & Standard dinaikkan ke atas; Cara Kerja Gateway; Katalog 9 Model Unggulan default *expandable* ke 54 model + 100+ Model Picker; Tabel Komparasi Enterprise; 5 FAQ kunci + link ke `/docs`; Pre-Footer CTA & Footer Global) dilengkapi Flexbox reflow mobile (`<= 720px`) bebas overflow horizontal.
   - **Self-Service Ordering & One-Time Key Reveal (`src/app/dashboard/UserDashboardClient.tsx`, `ModelDetailModal.tsx`):** Tombol langsung dari katalog (`/dashboard?order=1&model=claude-opus-5-5`), pemilih model target + banner *1 Saldo = 100+ Model AI*, kartu tujuan pembayaran resmi **PT Rejeki Digital Cemerlang** (QRIS NMID, BCA, Mandiri, Invoice B2B) di atas upload SS, serta kartu *One-Time Plaintext API Key Reveal* (`.usr-reveal-card`) yang terhapus permanen setelah dikonfirmasi user via `PATCH /api/user/dashboard` (`action: "dismiss_reveal"`).

---

## 12. Analisis Kesenjangan Sistem (*Gap Analysis* — Status Pembaruan `v4.5.0`)

Audit kode sumber awal pada **24 November 2026** mengidentifikasi kesenjangan di bawah ini. Sebagian besar telah ditutup pada rilis **`v4.2.0` – `v4.5.0`**, menyisakan item skalabilitas & operasional berikut:

| Prioritas | Komponen / File Terkait | Item Kesenjangan & Status Aktual | Dampak / Kondisi Saat Ini | Status |
| :---: | :--- | :--- | :--- | :---: |
| **P0** | Netlify Env, `src/lib/gateway.ts`, `src/lib/receipt-email.ts` | Konfigurasi `UPSTREAM_ENGINE_KEY`, `GEMINI_API_KEY`, Supabase Cloud SDK + JWKS, Gmail SMTP, & `PRODUCTION_HARDENED=true` di Netlify Production. *(Catatan: pool Claude di supplier `api.tokotokenai.com` masih perlu verifikasi kuota/routing aktif di dashboard supplier; `NEXT_PUBLIC_ENABLE_CHECKOUT` sengaja tetap `false` untuk mode Company Profile).* | Gateway OpenAI, Gemini Direct/Native, email & DB cloud live berfungsi (`19/19` Live QA `v4.4.5`). | **`[✓] SELESAI`** *(Gateway Live; cek pool Claude supplier)* |
| **P0** | `src/lib/gateway.ts`, `src/lib/keys.ts` (`rateLimited`) | Rate limiter (`60 RPM` umum, `20 RPM` frontier, max `5` concurrent stream) & rate limit `/api/auth/*` masih memakai `Map` *in-memory* per isolate Node.js. | Pada *serverless* multi-instance (Netlify Functions), hitungan tidak sinkron antar instance & ter-reset saat *cold start*. | **`[ ] TERBUKA`** *(Target Upstash Redis)* |
| **P0** | `src/app/api/v1/messages/route.ts`, `src/app/api/v1beta/models/[...slug]/route.ts`, `next.config.ts` | Adapter protokol Anthropic (`/v1/messages`) dan Gemini Native (`/v1beta/models/[...slug]`) beserta failover & timeout budget `20s / 7.5s`. | Terimplementasi penuh dan teruji pada rilis `v4.4.2` – `v4.4.5`. | **`[✓] SELESAI (`v4.4.5`)`** |
| **P1** | `src/app/dashboard/UserDashboardClient.tsx`, `/api/user/dashboard` | Tabel riwayat pemakaian token (`usage_logs`) & aksi mandiri **Rotate / Revoke Key** + **Show Full Key Workbench** langsung di portal `/dashboard`. | Pelanggan melihat log pemakaian harian, mengelola key mandiri, & copas snippet siap pakai. | **`[✓] SELESAI (`v4.4.0`–`v4.4.3`)`** |
| **P1** | `src/app/admin/AdminDashboardClient.tsx`, `/api/admin/users` | UI toggle role `user` $\leftrightarrow$ `admin` (`PATCH /api/admin/users`) + ekspor CSV dengan proteksi *CSV formula injection* (Orders, Keys, Users, Audit Log). | Admin dapat mengelola hak akses & mengunduh rekapan CSV langsung dari panel `/admin`. | **`[✓] SELESAI (`v4.5.0`)`** |
| **P1** | `src/lib/admin-service.ts`, `/api/webhooks/payment`, `public/images/qris-code.png` | Integrasi API *Create Transaction* Payment Gateway otomatis (Dynamic QRIS / VA Tripay/Midtrans/Xendit) + kode unik 3 digit & gambar QRIS ber-NMID resmi. | Saat ini verifikasi order portal sengaja berjalan pada mode `manual` + upload bukti SS lewat Admin Drawer. | **`[ ] TERBUKA`** *(Sesuai keputusan PG)* |
| **P2** | `src/app/status/StatusClient.tsx`, `PaymentModal.tsx`, `catalog.ts`, `receipt-email.ts` | Penyeragaman branding hukum ke **PT Rejeki Digital Cemerlang**, perbaikan Base URL pelanggan di `/status`, & penghapusan sisa teks lama `PT JURAGAN TOKEN INDONESIA` / `Juragan Token Indonesia`. | Konsisten menggunakan identitas PT resmi dan domain gateway pelanggan. | **`[✓] SELESAI (`v4.5.0`)`** |
| **P2** | CI/CD & Test Automation (`package.json`, `.github/workflows/`) | Promosi skrip pengujian E2E (`run_qa_suite.mjs`, `verify_v44_features.mjs`, `run_prod_api_qa.mjs`) ke dalam `npm test` & GitHub Actions workflow. | Skrip uji lengkap sudah tersedia & lolos lokal (`23/23` & `6/6`), belum terotomasi di GitHub Actions. | **`[ ] TERBUKA`** |

---

## 13. Laporan Pengujian End-to-End Terakhir (20 November 2026)

Seluruh skenario berikut dieksekusi langsung terhadap server lokal **`http://localhost:3000`** (`Next.js 16.4.6` Turbopack, mode lokal aktif tanpa kebocoran kredensial upstream) menggunakan kombinasi skrip audit keamanan bawaan, pengujian negatif/error API, API fungsional User–Admin–Gateway, serta verifikasi peramban **Chrome Headless via Chrome DevTools Protocol (CDP)**:

### 13.1 Security & Error Handling Audit Bawaan Repo
1. **`node scripts/security-audit.cjs` — LULUS (`Exit Code 0`, 100% Secure):**
   - Memeriksa dokumen HTML awal dan seluruh **19 client JavaScript bundles** di `_next/static/chunks`. Tidak ditemukan kebocoran rahasia server di browser.
2. **`node scripts/test-errors.cjs` — LULUS (`13/13` Skenario, 100%):**
   - Penolakan `401` (tanpa API key & key palsu), `400` (JSON rusak & tanpa array `messages`), `404` (Cek Saldo key fiktif), `400` (nama kosong, format email salah, `packageId` palsu di `POST /api/orders`), `405` (`GET /api/keys/check`), serta `403` (webhook fraud tanpa signature & endpoint sensitif `/api/webhooks/payment`, `/api/supabase/status`, `/api/test-email` tanpa kredensial Admin).

### 13.2 Pengujian E2E Alur User, Admin, Keamanan, Gateway, & UI Browser (`14/14` LULUS)
Run eksekusi: `e2e.tester.1795148205424@gmail.com` (*Raka Pradipta*, Enterprise B2B — `PT Nusantara Dev / Engineering`), Order `INV-JT-MWOGW4KFFE4E`, Universal Key prefix `jt-live-s61p4V...`:

| No | Skenario Pengujian E2E | Hasil Observasi Live Server & Browser | Status |
| :---: | :--- | :--- | :---: |
| **1** | Daftar User Baru (`POST /api/auth/signup`) & Verifikasi Sesi (`GET /api/auth/me`) | HTTP `200`, role `user`, redirect `/dashboard`, sesi cookie HttpOnly aktif | **PASS** |
| **2** | Isolasi RBAC Negatif: User coba akses endpoint Admin | `GET /api/admin/overview` (`403`), `GET /api/admin/orders` (`403`), `PATCH /api/admin/orders/INV-ANY` (`403`) | **PASS** |
| **3** | User Mengajukan Pesanan Enterprise + Upload SS PNG (`POST /api/user/dashboard`) | HTTP `200`, Order `INV-JT-MWOGW4KFFE4E`, status `pending`, `totalIdr: 75000`, NPWP & SS tersimpan | **PASS** |
| **4** | Proteksi Upload XSS (`PATCH /api/user/dashboard` dengan payload `data:image/svg+xml`) | HTTP `400`: *"Format bukti transaksi harus berupa gambar PNG, JPG/JPEG, atau WebP yang valid."* | **PASS** |
| **5** | User Memperbarui SS Pembayaran & Nomor Referensi (`PATCH /api/user/dashboard`) | HTTP `200`, referensi diperbarui ke `BCA-E2E-UPDATED-991` | **PASS** |
| **6** | Proteksi Anti-IDOR (`budi.dev@gmail.com` mencoba ubah bukti order milik Raka) | HTTP `403`: *"Anda tidak memiliki akses ke pesanan ini."* | **PASS** |
| **7** | Admin Login (`admin@juragantoken.id`) & Inspeksi Pesanan Masuk | HTTP `200` (`overview` & `orders`), bukti referensi `BCA-E2E-UPDATED-991` terbaca utuh | **PASS** |
| **8** | Admin *Approve* Pesanan & Penerbitan Key (`PATCH /api/admin/orders/[id]`) | HTTP `200`, order menjadi `paid`, terbit 1 key `jt-live-...` dengan saldo awal `Rp 75.000` | **PASS** |
| **9** | Portal Cek Saldo (`POST /api/keys/check`) & Tolak `GET` | `GET` ditolak `405 Method Not Allowed`; `POST` mengembalikan `200` saldo `Rp 75.000` | **PASS** |
| **10** | Enterprise IP Whitelist (`203.0.113.10`) & Gateway `POST /v1/chat/completions` | Request dari IP lain (`198.51.100.99`) ditolak `403 ip_not_whitelisted_or_inactive`; IP terdaftar `203.0.113.10` lolos auth+IP (`400` saat `messages` kosong, `503` saat payload valid karena upstream key dev belum diset — bebas `401`/`403`) | **PASS** |
| **11** | Admin Top-Up Manual Saldo +Rp 25.000 (`adjust_balance`) | HTTP `200`, saldo key naik menjadi `Rp 100.000` dan sinkron di `/api/keys/check` | **PASS** |
| **12** | Admin Kontrol Kunci: `suspend` $\rightarrow$ Gateway `403` $\rightarrow$ `activate` $\rightarrow$ Lolos | Saat `suspended`, gateway menolak `403`; setelah `activate`, gateway kembali menerima autentikasi (`400` validasi body) | **PASS** |
| **13** | Kelengkapan Admin Audit Log (`GET /api/admin/overview`) | Seluruh 5 aksi tercatat berurutan (`order.approve`, `key.update_ip_whitelist`, `key.adjust_balance`, `key.suspend`, `key.activate`) | **PASS** |
| **14** | Verifikasi Visual Browser Nyata via Chrome CDP (Desktop `1440x960`) | `/dashboard` menampilkan `Rp 100.000`, `1 IP Terdaftar`, `LUNAS`, `INV-JT-MWOGW4KFFE4E`, Modal `Invoice & Bukti Transaksi` memuat gambar SS & data `PT Nusantara Dev`; `/admin` membuka Slide-Over Drawer berisi SS & Invoice; `overflowX: false`, `consoleErrors: 0` | **PASS** |

> [!NOTE]
> Catatan cakupan lingkungan dev lokal: Karena `.env.local` pada pengujian ini tidak menyimpan `UPSTREAM_ENGINE_KEY` maupun `GEMINI_API_KEY` aktif, pemanggilan aktual `/v1/chat/completions` dengan payload `messages` lengkap membuktikan jalur autentikasi, validasi saldo `> 0`, status key `active`, dan pencocokan `allowed_ips` lulus seluruhnya lalu berhenti rapi pada penjaga upstream `503 awaiting_dev_key` tanpa memotong saldo secara keliru.

---

## 14. Pembaruan v4.2.0 – v4.4.1 — Atomic RPC Supabase, Migrasi Netlify, Self-Service Portal, Forgot/Reset Password & Hardening Produksi

Seluruh gap prioritas P0/P1 yang teridentifikasi pada Bagian 12 telah diselesaikan, diverifikasi penuh secara lokal, dan di-push ke branch `main` GitHub (`v4.4.1-preprod-security-polish`):

1. **Database Atomik & Supabase Server SDK (`v4.2.4` – `v4.2.5`):**
   - Menambahkan 4 Stored Procedure atomik di PostgreSQL (`confirm_order_atomic`, `consume_order_reveal_atomic`, `adjust_key_balance_atomic`, `deduct_token_balance`) beserta integrasi `@supabase/server` + verifikasi JWT JWKS lokal (`SUPABASE_JWKS_URL`) untuk menghilangkan *race condition* persetujuan pesanan dan pemotongan saldo.
2. **Migrasi Hosting Produksi ke Netlify Free (`v4.3.0` – `v4.3.1`):**
   - Konfigurasi [`netlify.toml`](../netlify.toml) (`@netlify/plugin-nextjs`) dengan strategi deploy efisien kuota (1x deploy bersih setelah validasi lokal tuntas untuk menghemat batas 300 kredit/bulan).
3. **Self-Service Customer Portal `/dashboard` (`v4.4.0`):**
   - **Tab Riwayat Pemakaian (`#portal-usage`):** Mengambil data `public.usage_logs` (`fetchUsageLogsForKeysFromSupabase`) beserta ringkasan total request, total token, total biaya IDR, dan filter per API Key.
   - **Kontrol API Key Mandiri (`PATCH /api/user/keys`):** Pemilik kunci dapat melakukan **Rotasi** (otomatis memindahkan 100% sisa saldo ke `jt-live-...` baru & mencabut kunci lama dengan *concurrency lock* + one-time reveal) atau **Pencabutan (`Cabut`)** permanen dengan proteksi anti-IDOR ketat (`403`).
   - **Profil & Keamanan Akun (`PATCH /api/user/profile`):** Pembaruan nama lengkap + ganti kata sandi mandiri setelah memverifikasi kata sandi saat ini.
4. **Lupa & Reset Kata Sandi (`/forgot-password` & `/reset-password`):**
   - Token HMAC-SHA256 stateless sekali pakai (kedaluwarsa 30 menit, terikat `versionHash` sehingga hangus otomatis setelah reset), respons anti-enumerasi (`200`), rate limit IP, dan pengiriman email bermerek via Gmail SMTP (`sendPasswordResetEmail`).
5. **Hardening Produksi, Auto-Refresh Sesi & Kebersihan Keamanan (`v4.4.0` – `v4.4.1`):**
   - **Penutupan `BUG-007` Fail-Closed:** Helper `isDemoModeEnabled()` memaksa konfirmasi demo mandiri (`POST /api/orders/[id]/confirm`) ditolak `403` saat `PRODUCTION_HARDENED="true"`, `DEMO_MODE="false"`, payment gateway live aktif, atau di produksi tanpa `DEMO_MODE="true"`.
   - **Auto-Provision Seed Terkunci:** `getSeededAccountMatch()` otomatis nonaktif di `NODE_ENV="production"` maupun saat `PRODUCTION_HARDENED="true"`.
   - **Auto-Refresh Sesi (`POST /api/auth/refresh`):** Mekanisme perpanjangan token akses otomatis menggunakan cookie `jt_refresh` pada `/dashboard` dan `/admin` agar pengguna tidak ter-logout setiap 1 jam.
   - **SEO, Error Boundary & Audit Kebocoran Rahasia:** Ditambahkan [`robots.ts`](../src/app/robots.ts), [`sitemap.ts`](../src/app/sitemap.ts), [`not-found.tsx`](../src/app/not-found.tsx), dan [`error.tsx`](../src/app/error.tsx), serta pembersihan menyeluruh email pribadi/kredensial demo dari kode publik & bundle klien (`SECRET_HITS: 0`, `CLIENT_DOC_PWD_HITS: 0`).
   - **Hasil Verifikasi Lokal `v4.4.1`:** `npx tsc --noEmit` lolos, `npx eslint` lolos, `npm run build` (`42/42` rute) lolos, QA suite utama **`23/23 PASS`**, verifikasi fitur v4.4.0 **`6/6 PASS`**, dan matriks fail-closed **`7/7 PASS`**.

---

## 15. Rencana Integrasi Upstream `api.tokotokenai.com` & Go-Live Checklist (`v4.4.2`)

Bagian ini mendokumentasikan rencana teknis untuk menyambungkan **Master API Key** dari upstream **`https://api.tokotokenai.com`** (*Models Hub*) berdasarkan hasil inspeksi dokumentasi resmi `/docs/en/guides/` sebelum menjalankan 1x deploy final ke Netlify Production.

### 15.1 Arsitektur Isolasi 2 Kunci (*Reseller Middleware*)
```text
[ Pelanggan (Cursor / Claude Code / Gemini CLI / SDK) ]
        │ Bearer jt-live-xxxx (Kunci Pelanggan)
        ▼
[ Gateway Juragan Token (juragan-token-web.netlify.app) ]
  • Validasi SHA-256 + IP Whitelist + Saldo IDR (Supabase)
  • Rate Limit & Concurrency Control (max 5 stream/key)
        │ Authorization: Bearer sk-xxxx (UPSTREAM_ENGINE_KEY, rahasia di server)
        ▼
[ Upstream Engine: https://api.tokotokenai.com ]
  • Pool saldo kulakan terpusat di Personal -> Wallet (USD, 500.000 quota = $1)
```

### 15.2 Spesifikasi Integrasi & Konfigurasi Master Key (`api.tokotokenai.com`)
Berdasarkan dokumentasi resmi `api.tokotokenai.com`:
1. **Lokasi Pembuatan API Key:** Menu **`General → API Keys → New`** *(catatan: `/profile` hanya untuk ganti kata sandi & notifikasi)*.
2. **Konfigurasi Master Key Server yang Direkomendasikan:**
   - **Name:** `juragan-token-prod-master`
   - **Supplier Routing:** `Fast & Stable (Enterprise)` *(prioritas keandalan produksi)* atau `Cost Effective (Value)` *(efisiensi modal)*
   - **Expiration Time:** `Never` *(mencegah token server kedaluwarsa mendadak)*
   - **Quota Settings:** `Unlimited quota = ON` *(karena kuota kunci upstream tetap memotong Wallet utama, sementara batas saldo IDR tiap pelanggan dikontrol ketat di Supabase Juragan Token)*
   - **Model Limits & IP Whitelist:** **Kosongkan keduanya** *(akses penuh seluruh model & kompatibel dengan IP dinamis serverless Netlify)*
3. **Format Endpoint & Header Resmi Upstream:**
   - Autentikasi standar: `Authorization: Bearer <UPSTREAM_ENGINE_KEY>`
   - **OpenAI Compatible:** `POST https://api.tokotokenai.com/v1/chat/completions` *(sudah cocok)*
   - **OpenAI Responses API (Codex CLI):** `POST https://api.tokotokenai.com/v1/responses` *(sudah cocok — ditambahkan pada `v4.6.3`)*
   - **Anthropic Messages & Token Counting (Claude Code CLI):** `POST https://api.tokotokenai.com/v1/messages` dan `POST https://api.tokotokenai.com/v1/messages/count_tokens` *(diteruskan dengan header `anthropic-beta` & query `?beta=true`, ditambah failover opsional `ANTHROPIC_BACKUP_BASE_URL` / `ANTHROPIC_BACKUP_API_KEY` pada `v4.6.3`)*
   - **Gemini Native:** `POST https://api.tokotokenai.com/v1beta/models/{model}:{action}` *(di root domain tanpa awalan `/v1` ganda)*

### 15.3 Status Pekerjaan Kode Lokal (`v4.4.2`) Sebelum Deploy Produksi

| ID | Prioritas | File Target | Pekerjaan & Detail Teknis | Status Implementasi |
| :---: | :---: | :--- | :--- | :---: |
| **T-01** | **Wajib (Bug Fix)** | `src/app/api/v1beta/models/[...slug]/route.ts`, `src/lib/gateway.ts` | Menambahkan helper `getUpstreamEngineOrigin()` yang melakukan *strip* akhiran `/v1` / `/v1beta` pada `UPSTREAM_ENGINE_URL` sehingga endpoint Gemini Native membentuk `https://api.tokotokenai.com/v1beta/models/...` (bebas bug `/v1/v1beta` ganda). | **SELESAI (`v4.4.2`)** |
| **T-02** | **Disarankan (Compatibility)** | `src/lib/gateway.ts`, `src/app/api/v1/messages/route.ts`, `src/app/api/v1beta/models/[...slug]/route.ts` | Menambahkan `DEFAULT_UPSTREAM_MODEL_ALIASES` + `resolveUpstreamModelAlias()` (dapat disesuaikan runtime lewat `UPSTREAM_MODEL_ALIAS_JSON` atau dinonaktifkan via `UPSTREAM_DISABLE_MODEL_ALIASES="true"`), diterapkan pada jalur OpenAI, Anthropic `/v1/messages`, dan Gemini Native `/v1beta`, serta memperbaiki pemisahan `GATEWAY_BASE_URL` pelanggan vs `UPSTREAM_ENGINE_URL` supplier di `receipt-email.ts` & `catalog.ts`. | **SELESAI (`v4.4.2`)** |
| **T-03** | **Opsional (Fase Lanjutan)** | `src/app/admin/`, `src/lib/keys.ts` | Integrasi pengecekan saldo Wallet USD upstream dari Reseller/Management API `api.tokotokenai.com` ke ringkasan `/admin` + migrasi rate limiter in-memory ke Upstash Redis untuk skala trafik tinggi. | **Ditunda ke Fase v4.5** |

### 15.4 Checklist Final 1x Deploy Bersih ke Netlify Production
1. [x] Environment Variables keamanan Netlify sudah disetel: `PRODUCTION_HARDENED="true"`, `DEMO_MODE="false"`, `NEXT_PUBLIC_DEMO_MODE="false"`, `NEXT_PUBLIC_APP_URL="https://juragan-token-web.netlify.app"`.
2. [x] Perbaikan kode lokal **T-01** & **T-02** selesai dan terverifikasi (`tsc`, `eslint`, `npm run build`, serta QA suite lulus 100%).
3. [x] Buat Master API Key (`sk-...`) di `api.tokotokenai.com` (`General → API Keys → New`), pastikan saldo `Wallet` terisi, lalu simpan sebagai `UPSTREAM_ENGINE_KEY` di Netlify Environment Variables *(serta ubah `GATEWAY_BASE_URL` menjadi `https://juragan-token-web.netlify.app/v1`)*.
4. [ ] Pastikan kata sandi akun Admin di Supabase Authentication sudah diganti dari kata sandi pengembangan *(tindakan operasional pemilik akun)*.
5. [x] Eksekusi deploy bersih ke Netlify Production via arsip Git (`git archive`), lalu uji `/api/supabase/status`, `/robots.txt`, `/forgot-password`, dan inferensi nyata multi-protokol (`19/19 PASS` pada `v4.4.5`).

---

## 16. Pembaruan v4.4.3 — Zero-Friction `Show Full Key` Workbench (`/dashboard` & `/docs`) + Codex CLI & Gemini CLI

Untuk memastikan pengguna baru maupun developer langsung bisa *copy-paste* konfigurasi tanpa perlu mencari atau mengganti `<YOUR_API_KEY>` secara manual:

1. **Komponen `KeyQuickStartWorkbench` di `/dashboard` ([`src/components/portal/KeyQuickStartWorkbench.tsx`](../src/components/portal/KeyQuickStartWorkbench.tsx)):**
   - Diterapkan pada kartu **One-Time Reveal Pesanan Baru** maupun **Kartu Hasil Rotasi API Key**.
   - **Tampilan Aman Default + Toggle `Show full key`:** Secara default kunci disamarkan (`jt-live-••••••••xxxx`) agar aman saat *screen-share*. Begitu tombol **`Show full key`** ditekan, kunci utuh tampil **dan seluruh contoh kode di bawahnya otomatis terisi API Key asli** (tinggal 1 klik Copy & Paste).
   - **3 Kartu Protokol & Multi-Tab CLI/SDK:** Pilihan protokol **OpenAI (`/v1`)**, **Anthropic (`/v1/messages`)**, dan **Gemini (`/v1beta`)** lengkap dengan tab **Codex CLI**, **Claude Code CLI**, **Gemini CLI**, **cURL**, **Python**, **TypeScript**, dan **JavaScript**, plus pengalih OS (**PowerShell / CMD / macOS · Linux**) menghasilkan perintah 1 blok siap tempel.
2. **Upgrade Workbench `/docs` ([`src/app/docs/DocsClient.tsx`](../src/app/docs/DocsClient.tsx)):**
   - Menambahkan tab **`Codex CLI`** dan **`Gemini CLI`** secara penuh untuk Windows PowerShell, Windows CMD, macOS, dan Linux.
   - Menambahkan **API Key Auto-Fill Bar** (tersimpan sementara di `sessionStorage` browser lokal saja, **tidak pernah dikirim ke server**), tombol **`Show full key`**, dan pintasan 1-klik **`Pakai Key Sesi Ini`** bila kunci baru saja disalin dari `/dashboard`. Saat aktif, seluruh snippet kode & `ConfigCard` (Cursor/Cline/Chatbox) langsung menyuntikkan `jt-live-...` siap pakai.

---

## 17. Pembaruan `v4.4.4` – `v4.5.1` — Gateway Resilience, Timeout Hardening, Branding Unification, Admin CSV & Hybrid Email OTP

1. **Perbaikan Resilience & Pemetaan Model Gateway (`v4.4.4`, commit `c791c9a`):**
   - **Menutup `BUG-008` (`/v1beta/models/[...slug]`):** Jalur Gemini Native (`Gemini CLI` / Google GenAI SDK) kini memakai kandidat model tangguh Google AI Studio (`gemini-flash-lite-latest`, `gemini-flash-latest`, `gemini-pro-latest` via `getGeminiDirectCandidates()`) serta failover otomatis ke Central Engine saat model preview mengalami `503 UNAVAILABLE`. Terverifikasi **HTTP `200`** live (`"GEMINI_NATIVE_OK"`, `costIdr=15`).
   - **Perbaikan `BUG-009` Alias & Pool Resolver (`src/lib/gateway.ts`):** Menghapus *over-aliasing* pada model yang memang tersedia secara native di `api.tokotokenai.com/api/pricing` (`claude-sonnet-5-5`, `claude-opus-5-5`, `gemini-3.8-flash`) dan menambahkan helper `getClaudeFallbackModels()`.
2. **Penguatan Batas Waktu (*Timeout Budget*) & Sanitasi Error (`v4.4.5`, commit `1f2ae22`):**
   - **Anggaran Waktu Ketat (`20 detik` total / `7,5 detik` per percobaan via `AbortController`):** Diterapkan di `/api/v1/messages/route.ts` dan `/api/v1beta/models/[...slug]/route.ts` bersama pembatasan fallback Claude maksimal `3` model (dan `0` fallback Claude untuk model non-Claude seperti `gpt-5.5`) agar fungsi serverless Netlify tidak pernah terkena batas *timeout* AWS Lambda `30 detik` (`HTTP 502`).
   - **Sanitasi Error Upstream (`sanitizeUpstreamErrorMessage()`):** Membersihkan `(request id: ...)` internal dan memetakan pesan teknis/bahasa asing dari supplier (`insufficient_user_quota`, `Supply pool unavailable`, `system cpu overloaded`) menjadi pesan bahasa Indonesia yang aman bagi pengguna.
   - **Hasil Uji Live Production (`v4.4.5`):** **19/19 PASS (`fail: 0`)** (`API-POS-02` Gemini `200`, `API-POS-03` `gpt-6.2-astra` `200`, `API-POS-04A` `/v1/messages` `gpt-5.5` `200`, `API-POS-04B` `/v1/messages` `claude-sonnet-5-5` degradasi aman `503` dalam `16,27s`, `API-POS-05` Gemini Native `200`, dan metering Supabase presisi). *Catatan eksternal:* ketersediaan model seri Claude tetap bergantung pada saldo pre-otorisasi & pool aktif pada akun master `UPSTREAM_ENGINE_KEY` di `api.tokotokenai.com`.
3. **Penyeragaman Branding Hukum, Kebersihan `/status` & Ekspor CSV Admin (`v4.5.0`, lokal pra-deploy):**
   - **Penyeragaman Entitas Resmi ke PT Rejeki Digital Cemerlang:** Mengganti seluruh sisa string `PT JURAGAN TOKEN INDONESIA` / `Juragan Token Indonesia` di [`PaymentModal.tsx`](../src/components/modals/PaymentModal.tsx), [`catalog.ts`](../src/data/catalog.ts), [`StatusClient.tsx`](../src/app/status/StatusClient.tsx), [`receipt-email.ts`](../src/lib/receipt-email.ts), dan endpoint status/diagnostic email.
   - **Pembersihan Host Gateway di `/status`:** Memperbarui kartu status agar menampilkan Base URL pelanggan (`NEXT_PUBLIC_APP_URL/v1`, bukan host supplier `api.tokotokenai.com`), termasuk protokol `/v1/messages` dan `/v1beta`.
   - **Ekspor CSV Lengkap di Admin Console ([`AdminDashboardClient.tsx`](../src/app/admin/AdminDashboardClient.tsx)):** Menambahkan tombol **`Unduh CSV`** untuk tabel **API Key Terintegrasi** dan **Akun Gmail Terdaftar** (melengkapi ekspor CSV **Pesanan** & **Audit Log** serta **Toggle Role User/Admin**) dengan proteksi **CSV Formula Injection** di `downloadCsv()`.
4. **Verifikasi Autentikasi Hibrida: Google OAuth PKCE + 6-Digit Email OTP Pendaftaran (`v4.5.1`, lokal pra-deploy):**
   - **OTP Pendaftaran Stateless via Gmail SMTP ([`src/app/api/auth/signup/otp/route.ts`](../src/app/api/auth/signup/otp/route.ts), [`src/lib/auth.ts`](../src/lib/auth.ts)):** Pendaftaran manual di `/signup` menggunakan alur 2 langkah dengan kode OTP 6 digit HMAC-SHA256 (`sotp1.<payload>.<sig>`, masa berlaku 10 menit, *cooldown* 45 detik, anti-brute-force 6 percobaan, tanpa mengekspos OTP ke klien di mode produksi) dan email bermerek [`sendSignupOtpEmail()`](../src/lib/receipt-email.ts).
   - **Kesiapan Google OAuth 1-Klik:** Jalur Direct Google OAuth mendukung alur `response_type=id_token` + `response_mode=form_post` cukup dengan `GOOGLE_OAUTH_CLIENT_ID` (tanpa butuh `GOOGLE_OAUTH_CLIENT_SECRET`) maupun alur `response_type=code` bila `GOOGLE_OAUTH_CLIENT_SECRET` diisi—keduanya menukarkan `id_token` ke Supabase (`grant_type=id_token`) secara server-to-server agar layar pilih akun Google tidak menampilkan domain `*.supabase.co`, dengan fallback otomatis ke Supabase PKCE jika konfigurasi direct tidak aktif.

---

## 18. Pembaruan `v4.6.0` — Standar Animasi Loading (`Skeleton Screen`, `Route Progress Bar` & `Transaction Micro-Spinner`)

Untuk menggantikan teks memuat statis dan memberikan umpan balik visual kelas fintech pada setiap navigasi halaman, proses autentikasi, maupun aksi transaksi finansial:

1. **Skeleton Screen Presisi (`src/components/ui/LoadingPrimitives.tsx` + 8 File `loading.tsx` App Router):**
   - Animasi *light shimmer* GPU-composited (`#e2e8f0` $\rightarrow$ `rgba(255,255,255,0.65)` $\rightarrow$ `#e2e8f0`, `1.35s`) mencerminkan layout asli 1:1 untuk mencegah *Cumulative Layout Shift* (`CLS < 0.05`) di desktop `1440px` maupun mobile `390px`:
     | Rute | Komponen Skeleton | Titik Aktif |
     | :--- | :--- | :--- |
     | `/login`, `/signup`, `/forgot-password`, `/reset-password` | `AuthPageSkeleton` | `loading.tsx`, `Suspense` fallback, & *redirect transition* pasca-login |
     | `/dashboard` | `DashboardPageSkeleton` | `loading.tsx`, `Suspense` fallback, & initial fetch portal pengguna |
     | `/admin` | `AdminPageSkeleton` | `loading.tsx`, `Suspense` fallback, & initial fetch panel admin |
     | `/docs` | `DocsPageSkeleton` | `loading.tsx` saat transisi halaman dokumentasi |
     | `/status` | `StatusPageSkeleton` | `loading.tsx` & `StatusClient` initial telemetry fetch |
2. **Global Top Route Progress Bar (`NavigationProgressBar.tsx`):**
   - Bilah progres tipis `2.5px` (`#1d63dc` $\rightarrow$ `#38bdf8`) terpasang di `RootLayout`, otomatis aktif saat pengguna mengklik tautan navigasi internal antar halaman serta selesai halus begitu rute baru terhidrasi, ditambah transisi konten `.jt-page-enter` (`180ms`).
3. **Micro-Spinner Terpadu pada Tombol Transaksi & Autentikasi (`<MicroSpinner />`):**
   - Spinner ringan `14px`–`16px` yang mewarisi warna teks tombol (`currentColor`) dipasangkan bersama status `disabled` dan `aria-busy="true"` untuk mencegah *double-submit*:
     - **Autentikasi:** `Sign In`, `Sign In / Sign Up dengan Google`, `Kirim Kode OTP`, `Verifikasi OTP & Buat Akun`, `Kirim Ulang OTP`, `Kirim Tautan Reset`, `Simpan Kata Sandi Baru`.
     - **Portal Pelanggan (`/dashboard` & `PaymentModal`):** `Kirim Pesanan ke Admin`, `Kirim Bukti ke Admin`, `Konfirmasi Rotate / Revoke Key`, `Simpan Profil`, `Ubah Kata Sandi`, `Sudah Disimpan`, `Keluar`, dan tombol bayar/verifikasi `PaymentModal`.
     - **Admin Console (`/admin`):** `Setujui` (Ringkasan, Tabel Pesanan, Slide-Over Drawer), `Simpan Bukti & Catatan`, `Buat Pesanan Manual`, `Terbitkan Key`, `Simpan Saldo`, `Simpan IP Whitelist`, `Jadikan Admin / User`, `Keluar`.
4. **Kepatuhan Aksesibilitas:** Seluruh *skeleton* membawa `role="status"` + `aria-live="polite"`, dan seluruh animasi *shimmer* maupun *slide* otomatis nonaktif di `@media (prefers-reduced-motion: reduce)`.
5. **Hasil Verifikasi Lokal Final `v4.6.0` – `v4.6.2` (7 Desember 2026):**
   - `tsc --noEmit` (`0` error), `eslint` seluruh file modifikasi/baru (`0` error/warning), dan `npm run build` (`44/44` rute App Router) lulus penuh.
   - `scripts/security-audit.cjs` (`0` secret bocor pada HTML awal & client JS chunks) dan `scripts/test-errors.cjs` (**`13/13` PASS**) terverifikasi terhadap server lokal tersambung Supabase.
   - Inspeksi visual Chrome Desktop (`1440×900`) & Mobile (`390×844`) pada `/`, `/login`, `/signup`, `/docs`, `/status` lulus (**`10/10` PASS**, `0` console error, `0` horizontal overflow), teks catatan hijau OTP di tombol Google telah dibersihkan, dan Direct Google OAuth (`id_token + form_post`) menampilkan **`Lanjutkan ke Juragan Token`** tanpa link `*.supabase.co`.
6. **Kanal Pembayaran Terpusat DANA + QRIS & Kode Unik 3 Digit (`src/lib/payment-channels.ts`, `/api/payment/channels`):**
   - Menghapus rekening placeholder hardcoded dari UI `/dashboard`; seluruh kanal pembayaran aktif dibaca dari Environment Variables (`PAYMENT_ACCOUNT_MODE`, `PAYMENT_BENEFICIARY_NAME`, `PAYMENT_QRIS_IMAGE_URL`, `PAYMENT_DANA_NUMBER`, serta opsi `PAYMENT_GOPAY_NUMBER`/`SHOPEEPAY`/`OVO`/`BANK_*`) sehingga migrasi dari akun uji coba (`DANA + QRIS 081226983990 a.n WAHYU ARGO`, lengkap dengan generator VA BCA/Mandiri/BRI/BNI + modal zoom/unduh gambar QRIS asli) ke rekening resmi **PT Rejeki Digital Cemerlang** cukup mengubah env var tanpa ubah kode.
   - Pesanan manual yang diajukan tanpa lampiran bukti awal otomatis memperoleh kode unik 3 digit (`101–999`).
7. **Hardening Privasi Supplier, Kurs Live USD/IDR, Redesign Menu Profil Navbar & Favicon Resmi (`v4.6.1` – `v4.6.2`):**
   - **Sanitasi Status & CSP Publik (`v4.6.1`–`v4.6.2`):** Menghapus seluruh eksposur host supplier dari `GET /api/supabase/status` publik, header HTTP `Content-Security-Policy` (`next.config.ts`), fallback `/api/models/sync`, serta komponen UI klien.
   - **Sinkronisasi Kurs USD/IDR Real-Time (`src/lib/exchange-rate.ts`):** Menyamakan kurs katalog (`/api/models/sync` dengan `await connection()`) dan pemotongan saldo di ketiga protokol gateway (`/v1/chat/completions`, `/v1/messages`, `/v1beta/models/*`) menggunakan kurs spot live 15 menit + header `x-juragan-usd-rate`.
   - **Profile Pill Navbar & UPSERT Profil (`UserDashboardClient.tsx`, `admin-service.ts`):** Memindahkan pengaturan profil ke pill kanan atas navbar (`[Avatar + Nama ▾]`), menghapus tombol Keluar ganda, menghadirkan kartu dropdown 2-kolom & modal `Pengaturan Akun`, serta memperbaiki penyimpanan nama profil via UPSERT `POST /rest/v1/profiles?on_conflict=id`.
   - **Favicon & Logo Resmi `JT+`:** Menghapus `icon.svg` template lama dan menghasilkan favicon transparan multi-ukuran (`favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `icon-192.png`, `apple-touch-icon.png`) serta penyeragaman `BrandMark` & header halaman sekunder.

---

## 19. Struktur Folder Proyek (`v4.6.5`)

```text
juragan-token-web/
├── .env.example                                  # Template variabel environment produksi & lokal
├── AGENTS.md                                     # Aturan kerja agen & referensi Next.js 16
├── DESIGN.md                                     # Panduan tipografi, warna & gaya desain UI
├── eslint.config.mjs                             # Konfigurasi ESLint
├── netlify.toml                                  # Konfigurasi build & plugin Netlify Next.js
├── next.config.ts                                # Rewrite /v1, /v1beta & header keamanan (CSP, HSTS)
├── package.json                                  # Dependensi Next.js 16.4.6, React 19, TypeScript
├── tsconfig.json                                 # Konfigurasi path alias (@/* -> src/*)
│
├── docs/                                         # Dokumentasi produk & rekayasa
│   ├── PRD_JURAGAN_TOKEN.md                      # Dokumen Spesifikasi Produk utama (Living PRD)
│   ├── ARCHITECTURE.md                           # Ringkasan arsitektur gateway & database
│   ├── DEV_HANDOVER.md                           # Panduan serah terima tim developer & kredensial
│   ├── DOKUMENTASI_PERUBAHAN_DAN_PANDUAN_E2E.md  # Catatan rilis historis & skenario uji E2E
│   └── audits/                                   # Catatan audit keamanan & kualitas terdahulu
│
├── public/
│   ├── favicon.ico, favicon-16x16.png, favicon-32x32.png # Favicon resmi Juragan Token (JT+)
│   ├── icon-192.png, apple-touch-icon.png        # Ikon aplikasi & Apple Touch resmi
│   ├── assets/
│   │   ├── AI-Logo/                              # Ikon resmi 10+ provider LLM
│   │   ├── email/                                # Aset visual template email transaksional
│   │   └── payment-logos/                        # Logo bank, e-wallet & QRIS
│   └── images/                                   # Logo utama, badge mark & gambar QRIS DANA/bukti
│
├── scripts/
│   ├── security-audit.cjs                        # Audit kebocoran secret di HTML & client JS chunks
│   ├── test-errors.cjs                           # Suite pengujian negatif & keamanan endpoint (13 kasus)
│   └── make-badge.cjs                            # Utilitas pembentuk aset badge lokal
│
├── src/
│   ├── proxy.ts                                  # Optimistic guard cookie sesi pada /dashboard & /admin
│   ├── data/                                     # Katalog 50+ model AI, paket kredit IDR & tarif
│   ├── types/                                    # Definisi tipe TypeScript katalog & model
│   ├── lib/                                      # Logika inti server: auth, gateway, orders, keys, email SMTP, Supabase RPC
│   │   ├── auth.ts                               # Supabase JWT/JWKS, local-dev fallback, OTP HMAC, Direct OAuth
│   │   ├── exchange-rate.ts                      # Fetcher kurs live USD/IDR real-time (cache 15 menit & spread)
│   │   ├── gateway.ts                            # Routing OpenAI/Anthropic/Gemini, alias model, billing live & error shield
│   │   ├── live-pricing.ts                       # Single Source of Truth harga live upstream, Sentinel Guard & RETAIL_MARKUP
│   │   ├── keys.ts                               # Hashing SHA-256, rate-limiter, concurrency lock & IP whitelist
│   │   ├── orders.ts                             # Siklus order, idempotency & pembuatan API Key atomik
│   │   ├── admin-service.ts                      # Layanan dashboard admin, audit log & validasi bukti SS
│   │   ├── payment-channels.ts                   # Konfigurasi kanal bayar manual terpusat (QRIS, DANA & VA)
│   │   ├── payment-gateway.ts                    # Abstraksi gateway pembayaran & signature webhook
│   │   ├── receipt-email.ts                      # Template email HTML bukti transaksi, OTP & reset password
│   │   ├── supabase-server.ts                    # Verifikasi JWT JWKS & klien @supabase/server
│   │   ├── supabase-sync.ts                      # Integrasi REST/RPC atomik Supabase & fallback store lokal
│   │   ├── site-config.ts & store.ts             # Konfigurasi fitur UI & state fallback lokal JSON
│   │
│   ├── components/                               # Komponen UI modular
│   │   ├── auth/                                 # AuthCard, ForgotPasswordCard, ResetPasswordCard
│   │   ├── landing/                              # Komponen beranda (HeroOrbit, GatewayFlow, Showcase, WhyChooseUs, PreFooterCta)
│   │   ├── modals/                               # PaymentModal, ModelDetailModal, TokenBalanceModal, CurrencyRateModal
│   │   ├── portal/                               # InvoiceDocument, KeyQuickStartWorkbench, ProofUploadDropzone
│   │   ├── sections/                             # SavingsCalculator, SetupGuides
│   │   └── ui/                                   # LoadingPrimitives (Skeleton & MicroSpinner), NavigationProgressBar, LogoutConfirmModal, Icon, ProviderLogo
│   │
│   └── app/                                      # Next.js 16 App Router (Halaman, Loading Boundaries & API)
│       ├── layout.tsx, globals.css               # Root layout, NavigationProgressBar & keyframe animasi global
│       ├── page.tsx, landing.css, portal.css     # Landing page 8-blok & stylesheet portal
│       ├── error.tsx, not-found.tsx              # Error boundary & halaman 404
│       ├── robots.ts, sitemap.ts                 # SEO robots.txt & sitemap.xml dinamis
│       ├── login/, signup/                       # Autentikasi & OTP 6 digit (+ loading.tsx)
│       ├── forgot-password/, reset-password/     # Pemulihan kata sandi (+ loading.tsx)
│       ├── dashboard/, admin/                    # Portal Pelanggan & Konsol Admin (+ loading.tsx)
│       ├── docs/, status/                        # Workbench Integrasi & Telemetri Sistem (+ loading.tsx)
│       ├── privacy/, terms/                      # Dokumen hukum PT Rejeki Digital Cemerlang
│       ├── components/                           # Shim re-export kompatibilitas ke @/components/*
│       └── api/                                  # Route Handlers REST & Gateway AI
│           ├── auth/{callback,forgot-password,google,login,logout,me,refresh,reset-password,signup,signup/otp}/
│           ├── admin/{keys,keys/[hash],orders,orders/[id],overview,users}/
│           ├── user/{dashboard,keys,profile}/
│           ├── orders/{route.ts,[id]/route.ts,[id]/confirm/route.ts}
│           ├── payment/channels/                 # Daftar kanal pembayaran manual aktif berbasis env
│           ├── keys/check/, models/sync/, supabase/status/, test-email/, webhooks/payment/
│           ├── v1/{chat/completions,responses,messages,messages/count_tokens,models}/
│           └── v1beta/models/[...slug]/
│
└── supabase/                                     # Skema PostgreSQL, RLS & Stored Procedure Atomik
    ├── setup_all.sql                             # Bundel SQL lengkap siap tempel di Supabase SQL Editor
    ├── seed.sql                                  # Data awal opsional pengujian
    └── migrations/                               # 8 berkas migrasi inkremental (20261102 – 20261202)

workers/                                          # Proxy inferensi edge bebas timeout (Cloudflare Workers)
└── ai-gateway/
    ├── wrangler.jsonc                            # Konfigurasi Worker, bindings & observability traces
    ├── README.md                                 # Panduan instalasi secrets & uji healthcheck Worker
    └── src/index.mjs                             # Streaming SSE pass-through <2ms CPU & billing Supabase RPC
```

---

## 20. Pembaruan `v4.6.3` — Dukungan Penuh OpenAI Codex CLI (`/v1/responses`), Kompatibilitas Protokol Claude Code CLI, Failover Backup Anthropic & Pemolesan Portal Lokal

Pembaruan ini mencakup peningkatan protokol gateway untuk agen terminal modern (*Codex CLI* & *Claude Code CLI*) serta paket pemolesan antarmuka/alur portal lokal:

1. **Endpoint OpenAI Responses API Penuh untuk Codex CLI (`src/app/api/v1/responses/route.ts` + rewrite `/responses`):**
   - Mendukung langsung spesifikasi `wire_api = "responses"` pada OpenAI Codex CLI (`codex-cli 0.163.0+`), termasuk parameter `input`, `instructions`, `reasoning`, `tools`, `tool_choice`, `previous_response_id`, `max_output_tokens`, serta streaming SSE `response.output_text.delta` / `response.completed` pass-through tanpa memutus koneksi di tengah generasi.
   - Menggunakan helper `estimateResponsesInputTokens()` dan `resolveResponsesUpstreamModel()` agar model bertipe eksklusif `openai-response` seperti `gpt-6.1-sol` diarahkan tepat ke upstream serta dipotong saldo IDR secara real-time berdasarkan kurs USD/IDR aktif (`x-juragan-usd-rate`).

2. **Kompatibilitas Penuh Claude Code CLI (`/v1/messages/count_tokens` + Upgrade `/v1/messages` + Jalur Failover Cadangan):**
   - **Endpoint Gratis Pra-Request [`POST /api/v1/messages/count_tokens`](../src/app/api/v1/messages/count_tokens/route.ts) (+ rewrite `/messages/count_tokens`):** Meneruskan permintaan penghitungan token ke upstream primer atau backup dengan fallback estimasi lokal (`estimateAnthropicRequestTokens()`) sehingga fitur *context window tracking* & *compaction* pada Claude Code CLI selalu mengembalikan HTTP `200` tanpa memotong saldo IDR.
   - **Upgrade [`POST /api/v1/messages`](../src/app/api/v1/messages/route.ts):** Meneruskan header `anthropic-beta` & query string `?beta=true`, memperbesar kapasitas riwayat percakapan agen hingga **600 pesan** & `max_tokens` hingga **64.000**, menaikkan anggaran *timeout* TTFB percobaan utama menjadi **`20–24 detik`** (total anggaran **`25 detik`**), menerapkan *line-buffered SSE parser* dengan pembebanan token prompt cache akurat (`calculateAnthropicBilledInputTokens()` untuk `cache_creation_input_tokens` `1,25×` dan `cache_read_input_tokens` `0,10×`), serta menambahkan alias otomatis model helper internal Claude Code (`claude-3-5-haiku-*`, `claude-sonnet-4-5-*`, `claude-3-7-sonnet-*`, `claude-opus-4-*`) di [`src/lib/gateway.ts`](../src/lib/gateway.ts).
   - **Failover Backup Provider Anthropic Opsional (`getAnthropicBackupConfig()`):** Mendukung variabel env `ANTHROPIC_BACKUP_BASE_URL`, `ANTHROPIC_BACKUP_API_KEY`, dan `ANTHROPIC_BACKUP_MODEL` di `.env.example` sehingga apabila pool `claude-*` upstream utama mengembalikan `503`/`504`/`429`, gateway secara transparan mengalihkan request ke provider cadangan (terlacak lewat header `x-juragan-upstream-route: anthropic-backup`).

3. **Pembaruan Panduan CLI, `/docs`, `/status` & Pemolesan Portal Lokal Pra-Commit:**
   - Memperbarui [`KeyQuickStartWorkbench.tsx`](../src/components/portal/KeyQuickStartWorkbench.tsx), [`DocsClient.tsx`](../src/app/docs/DocsClient.tsx), [`SetupGuides.tsx`](../src/components/sections/SetupGuides.tsx), dan [`StatusClient.tsx`](../src/app/status/StatusClient.tsx) agar snippet **Claude Code CLI** menyertakan `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_SMALL_FAST_MODEL="claude-haiku-4-5"`, dan `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1"` dengan sintaks aman Windows PowerShell/CMD (tanpa `< >`), sekaligus mendokumentasikan `/v1/responses` dan `/v1/messages/count_tokens`.
   - Mencakup pemolesan portal lokal sebelumnya dalam pohon kerja yang sama: validasi & one-time reveal penerbitan key Admin ([`AdminDashboardClient.tsx`](../src/app/admin/AdminDashboardClient.tsx), perbaikan FK `keys_order_id_fkey` di [`supabase-sync.ts`](../src/lib/supabase-sync.ts) dan guard RPC `deductKeyBalance` di [`gateway.ts`](../src/lib/gateway.ts)), modal konfirmasi keluar ([`LogoutConfirmModal.tsx`](../src/components/ui/LogoutConfirmModal.tsx)), tombol uji koneksi gateway 1-klik, serta perbaikan kontras tombol reveal & konsistensi UI/UX `DESIGN.md` pada [`portal.css`](../src/app/portal.css).
4. **Hasil Verifikasi Pra-Deploy Lokal `v4.6.3` (8 Desember 2026):**
   - `tsc --noEmit` (`0` error), `eslint` (`0` error pada seluruh berkas modifikasi), `npm run build` (**`45/45`** halaman statis + rute dinamis `ƒ /api/v1/responses` & `ƒ /api/v1/messages/count_tokens` sukses).
   - `scripts/security-audit.cjs` (**`0`** secret bocor pada HTML awal & `12` client JS chunks) dan `scripts/test-errors.cjs` (**`13/13 PASS`**), beserta smoke test rute produksi lokal (`OPTIONS /v1/responses` `204`, `POST /v1/responses` & `/responses` `401`, `POST /v1/messages/count_tokens` & `/messages/count_tokens` `401`, `POST /v1/messages` `401`, halaman utama `200`).
5. **Roadmap `v5.0` (Enterprise B2B Auth Scale-Up):**
   - Untuk fase `v4.6.x` Go-Live, dipertahankan arsitektur **Supabase Auth + HTTPS REST** yang sudah teruji & optimal untuk batas koneksi Netlify Free serverless tanpa *cold start* TCP pool PostgreSQL.
   - Pada fase `v5.0` (saat klien PT membutuhkan multi-user per organisasi, 2FA/Passkey, dan manajemen sesi per perangkat), direncanakan evaluasi adopsi **Better Auth (`better-auth/better-auth`)** melalui Supabase Supavisor Transaction Pooler (`:6543`) khusus untuk lapisan Identitas/Organisasi/Sesi, sambil tetap mempertahankan 100% mesin API Key (`jt-live-...`), kurs USD/IDR, dan billing IDR atomik Juragan Token.

---

## 21. Pembaruan `v4.6.4` — Sinkronisasi Harga Live UI↔Billing (`RETAIL_MARKUP = 1.25`), Benchmark Kompetitor & Error Shield `403→503`

Audit transaksi sesi Claude Code nyata (`713.297` token mentah / 24 giliran) serta pembandingan seluruh `60` model di [`src/data/catalog.ts`](../src/data/catalog.ts) terhadap `/api/pricing` upstream menghasilkan pembenahan strategis berikut:

1. ***Single Source of Truth* Harga Live & Margin Ritel ([`src/lib/live-pricing.ts`](../src/lib/live-pricing.ts)):**
   - Menyatukan sumber rasio harga antara UI (`/api/models/sync`) dan pemotongan saldo (`calculateUsageCost()` di [`src/lib/gateway.ts`](../src/lib/gateway.ts)) lewat cache in-memory 15 menit terhadap `/api/pricing` upstream.
   - **Sentinel Guard (`isValidUpstreamRatio()`):** Otomatis menolak rasio placeholder/disabled dari NewAPI (`ratio >= 25 && completionRatio <= 1`, seperti `37.5 / 1` pada model non-aktif `kimi-k3.1-pro` dan `seed-*`) agar tidak memotong saldo pelanggan secara keliru.
   - **Margin Ritel Dinamis (`getRetailMarkup()`, env `RETAIL_MARKUP="1.25"`):** Menggantikan ketidaksinkronan rasio lama (yang sebelumnya menagih `+75%` lebih mahal pada `claude-opus-5-5` dan rugi hingga `-72%` pada `deepseek-v4.1-flash`) menjadi margin seragam **`+25%`** di atas modal kulakan live (dapat diubah kapan saja antara `1.0`–`3.0` lewat env var tanpa ubah kode), sekaligus menambah **`claude-opus-4-6`** dan **`claude-haiku-4-5`** ke katalog.

2. **Tabel Referensi Resmi Estimasi Token per Rp 100.000 (`RETAIL_MARKUP = 1.25`, Kurs Acuan Rp 18.410/USD):**

   $$\text{Biaya (IDR)} = \left(\frac{T_{\text{in}}}{1.000.000} \times P_{\text{in}} + \frac{T_{\text{out}}}{1.000.000} \times P_{\text{out}}\right) \times \text{Kurs USD/IDR} \times \text{RETAIL\_MARKUP}$$

   | Model | Kategori | Input / 1M Token (Ritel +25%) | Output / 1M Token (Ritel +25%) | **Rp 100rb Dapat Token** *(Campur 80% In : 20% Out)* | Estimasi Token Mentah di Claude Code *(efek Prompt Cache)* |
   | :--- | :---: | :---: | :---: | :---: | :---: |
   | **DeepSeek V4.1 Flash** | Hemat | Rp 6.581 | Rp 26.305 | **~9,50 juta token** | — *(chat & skrip cepat)* |
   | **GPT-5 Mini** | Hemat | Rp 5.753 | Rp 46.025 | **~7,24 juta token** | — *(automasi & JSON)* |
   | **Gemini 3.8 Flash** | Hemat | Rp 11.506 | Rp 69.038 | **~4,35 juta token** | — *(Gemini CLI)* |
   | **Claude Haiku 4.5** | Hemat | Rp 23.013 | Rp 115.063 | **~2,41 juta token** | **~6–8 juta token** |
   | **Claude Sonnet 5.5** | Seimbang | Rp 46.025 | Rp 230.125 | **~1,21 juta token** | **~3–4 juta token** |
   | **GPT-6.1 Sol** | Seimbang | Rp 46.025 | Rp 230.125 | **~1,21 juta token** | — *(Codex CLI)* |
   | **Claude Sonnet 4.6** | Seimbang | Rp 69.038 | Rp 345.188 | **~0,81 juta token** | **~2–3 juta token** |
   | **Claude Opus 5.5** | Premium | Rp 92.050 | Rp 460.250 | **~0,60 juta token** | **~1,8–2,3 juta token** |
   | **Claude Opus 4.6** | Premium | Rp 115.063 | Rp 575.313 | **~0,48 juta token** | **~1,4–1,8 juta token** |
   | **GPT-6.2 Astra** | Premium | Rp 184.100 | Rp 920.500 | **~0,30 juta token** | — *(Codex CLI)* |

   - **Posisi Kompetitif vs Pasar Indonesia:** Dengan `RETAIL_MARKUP = 1.25`, tarif `Claude Sonnet 5.5` (Rp 46.025/1M in) lebih hemat **~17%** dibanding **TokenKu.ai (Hypernet)** (~Rp 55.500) & **SumoPod** (Rp 54.792), sementara `Claude Opus 5.5` (Rp 92.050/1M in) tetap kompetitif dengan saldo **permanen tanpa kedaluwarsa 30 hari** (keunggulan pembeda utama terhadap model kuota hangus seperti Classai.id).

3. **Error Shield `403→503` & Penyeimbangan Fallback Claude (`messages/route.ts`, `responses/route.ts`, `chat/completions/route.ts`):**
   - Menambahkan **`normalizeUpstreamErrorStatus()`** di [`src/lib/gateway.ts`](../src/lib/gateway.ts) agar status `401`/`403` yang datang dari server upstream (batas *pre-authorization* Wallet USD atau grup channel upstream) dipetakan menjadi **`HTTP 503` (`overloaded_error` / `upstream_pool_limited`)**, bukan meneruskan `403` mentah yang memicu pesan menyesatkan **`Please run /login`** di Claude Code CLI.
   - Mengoptimalkan prioritas `getClaudeFallbackModels()` (`sonnet` langsung mencoba **`claude-sonnet-4-6`** bila `claude-sonnet-5-5` penuh, `haiku` mendahulukan **`claude-haiku-4-5`**) serta menyeimbangkan *timeout* per kandidat (`13s` kandidat ke-1 $\rightarrow$ `10s` kandidat ke-2 dalam budget `25s`) agar subagent Claude Code selalu sempat melakukan failover.
4. **Hardening QA Pra-Redeploy (`chat/completions`, `v1beta`, `/docs`, & `ModelDetailModal`):**
   - **`/api/v1/chat/completions`:** Menambahkan timeout header awal `25s` (`AbortController`), menagih & mencatat log dengan `requestedModel` agar konsisten dengan pre-check saldo, serta membersihkan sisa URL supplier pada pesan fallback error `502`.
   - **`/api/v1beta/models/[...slug]`:** Membuat aksi `:countTokens` gratis tanpa memotong saldo IDR, mengganti URL top-up lawas menjadi `getPublicPortalUrl()`, menerapkan `normalizeUpstreamErrorStatus()` (`401`/`403` $\rightarrow$ `503`), serta mengurai `usageMetadata` secara akurat dari stream SSE Gemini alih-alih menghitung karakter JSON mentah.
   - **`/docs#model-tarif` & `ModelDetailModal`:** Menyinkronkan tabel tarif `/docs` langsung ke `/api/models/sync`, menampilkan kolom `Tarif input / 1k` + `Tarif output / 1k` beserta kurs live, melengkapi atribut `id`/`name` pada input, serta memperbarui instruksi `ANTHROPIC_AUTH_TOKEN` (Claude Code) & `wire_api = "responses"` (Codex CLI) di `ModelDetailModal`.

---

## 22. Pembaruan `v4.6.5` — Dedicated Cloudflare Workers Streaming AI Gateway & Retry HTTP `529`

### 22.1 Akar Masalah Sesi Panjang (`Connection lost mid-response` & `529 Overloaded`)
1. **Batas Keras Serverless Netlify Free (`~26–30 detik`):** Fungsi Netlify (`___netlify-server-handler`) memutus koneksi HTTP secara paksa melewati ~26–30 detik eksekusi. Saat model flagship seperti **Claude Opus 5.5** menjalankan *extended thinking* atau analisis repositori multi-file dalam 1 giliran panjang, stream SSE terputus (`Connection lost mid-response`), walaupun request singkat (`7–11 detik`) berjalan mulus.
2. **Error HTTP `529` Upstream:** Ketika pool Anthropic upstream mengembalikan kode resmi `529 Overloaded`, daftar `isRetryable` di [`src/app/api/v1/messages/route.ts`](../src/app/api/v1/messages/route.ts) sebelumnya belum memasukkan `529` sehingga failover otomatis ke kandidat lain / backup belum terpicu.

### 22.2 Arsitektur Solusi Permanen (`workers/ai-gateway/`)
Menempatkan proxy khusus streaming AI pada **Cloudflare Workers** (`juragan-token-gateway`), terpisah dari aplikasi web & portal Next.js di Netlify namun tetap membaca dan memotong saldo **database Supabase yang sama**:

- **URL Worker Live:** `https://juragan-token-gateway.juragantoken-gw.workers.dev`
- **Tanpa Batas Durasi Streaming (Unlimited Wall-Clock):** Koneksi SSE untuk `/v1/messages`, `/v1/responses`, `/v1/chat/completions`, dan `/v1beta/models/*` tetap terbuka selama upstream mengirim byte tanpa diputus pada detik ke-26.
- **Pass-Through `< 2ms` CPU (`createLowCpuMeteredStream`):** Menggunakan `TransformStream` yang langsung meneruskan byte stream ke klien tanpa mem-parse JSON per chunk, menyimpan hanya ring buffer `head 4 KB` + `tail 8 KB` untuk membaca `usage` saat stream selesai via `ctx.waitUntil(deductAndLogUsage(...))` (aman untuk batas `10ms CPU / 100.000 req/hari` Cloudflare Free Plan).
- **Kesesuaian Tarif & Keamanan 1:1:** Menggunakan SHA-256 Web Crypto + lookup `public.keys` + Enterprise IP Whitelist + Live USD/IDR + Live Upstream Pricing + *Sentinel Guard* + `RETAIL_MARKUP = 1.25` + Error Shield `401/403 → 503` + retry **`529`**.

### 22.3 Langkah Aktivasi Cloudflare Worker Gateway
1. **Pasang 2 Secret Wajib di Cloudflare Dashboard:**
   - Buka **Cloudflare Dashboard → Workers & Pages → `juragan-token-gateway` → Settings → Variables and Secrets → Add Secret**:
     - `SUPABASE_SECRET_KEY` *(salin nilainya dari Netlify Env / Supabase Dashboard proyek `nzcblpzianzbgbwglhxc`)*
     - `UPSTREAM_ENGINE_KEY` *(salin nilainya dari Netlify Env Master Key `sk-...`)*
   - *(Opsional)* Tambahkan `GEMINI_API_KEY` atau `ANTHROPIC_BACKUP_BASE_URL` / `ANTHROPIC_BACKUP_API_KEY` / `ANTHROPIC_BACKUP_MODEL` bila memakai fallback eksternal.
2. **Verifikasi Kesiapan Endpoint `/health`:**
   ```powershell
   node -e "fetch('https://juragan-token-gateway.juragantoken-gw.workers.dev/health').then(r=>r.text()).then(console.log)"
   ```
   Pastikan `"supabase": true` dan `"upstream": true`. *(Catatan Windows 10: gunakan Node.js `fetch()` saat verifikasi manual ke `*.workers.dev` karena `curl.exe` Schannel bawaan Windows 10 dapat menolak TLS `*.workers.dev`, sedangkan Node.js, Claude Code CLI, dan Codex CLI berjalan normal).*
3. **Arahkan Klien CLI ke Gateway Worker (Tanpa Batas 26 Detik):**
   - **Claude Code CLI (`~/.claude/settings.json`):** Ganti `ANTHROPIC_BASE_URL` menjadi `"https://juragan-token-gateway.juragantoken-gw.workers.dev"` (dengan `ANTHROPIC_SMALL_FAST_MODEL` menggunakan `"claude-opus-5-5"` atau model Anthropic aktif agar *classifier* internal berjalan).
   - **OpenAI Codex CLI (`~/.codex/config.toml`):** Ganti `base_url` menjadi `"https://juragan-token-gateway.juragantoken-gw.workers.dev/v1"` (`wire_api = "responses"`).

### 22.4 Strategi Infrastruktur \$0/Bulan (Bootstrap) & Resilience Hardening (Paket A)

Untuk target operasional **biaya tetap infrastruktur \$0/bulan** sebelum skala penuh, arsitektur Juragan Token mempertahankan stack gratis (**Netlify Free** untuk Web/Portal + **Supabase Free** untuk DB/Auth + **Cloudflare Workers Free** `100.000` req/hari untuk Streaming Gateway + **Gmail SMTP**), sementara saldo Master Key upstream dikelola memakai pola **Prepaid Working Capital** (uang deposit user diputar menjadi stok token upstream dengan margin `+25%`). Upgrade opsional (**Cloudflare Workers Paid \$5/bln**, **Custom Domain `api.juragantoken.id`**, dan secret **`ANTHROPIC_BACKUP_API_KEY`**) ditunda hingga trafik berbayar / kontrak SLA Enterprise membutuhkannya.

Agar Cloudflare Workers Free Plan (`10ms` CPU cap) mampu melayani sesi panjang Claude Code multi-user & subagent paralel secara stabil, [`workers/ai-gateway/src/index.mjs`](../workers/ai-gateway/src/index.mjs) telah diperkuat dengan **Paket A Resilience Hardening**:

1. **Direct Alias & Cross-Family Fallback (`Sonnet`/`Haiku` $\rightarrow$ `claude-opus-5`):** Mengarahkan `claude-opus-5-5` langsung ke channel aktif `claude-opus-5` (menghapus hop gagal `503`), serta menjadikan `400 (model not available)` bersifat *retryable* dan menempatkan `claude-opus-5` sebagai fallback terakhir bagi `claude-sonnet-*`, `claude-haiku-*`, dan `claude-fable-*` sehingga subagent/classifier tetap jalan saat pool Sonnet/Haiku upstream sedang kosong.
2. **Adaptive `max_tokens` Retry pada `403` Pre-Hold:** Jika upstream menolak dengan `403` (*pre-authorization quota* NewAPI), `handleMessages` otomatis mencoba ulang bertahap (`16384` $\rightarrow$ `8192` $\rightarrow$ `4096` dengan backoff `350ms`) sembari menyesuaikan/menghapus `thinking.budget_tokens` via `buildAdjustedAnthropicBody()` dan menandai respons dengan header `x-juragan-adaptive-max-tokens`.
3. **Zero-Copy Ring-Buffer Stream & Keep-Alive `ping` 20 Detik:** Mengganti decoding/concat per-chunk dengan ring-buffer `Uint8Array` (`headChunks` `4 KB` + `tailChunks` `12 KB`, decode sekali di `flush()`) dan membaca token estimasi dari panjang raw payload (`rawText.length / 4`) tanpa re-`JSON.stringify`, menjaga CPU Worker di kisaran `< 5ms`, disertai heartbeat resmi `event: ping` setiap `20 detik` saat stream diam agar *extended thinking* `> 1–30 menit` tidak terputus idle timeout.
4. **Cached `/v1/messages/count_tokens`:** Menyimpan cache 1 jam (`countTokensUnsupportedUntil`) ketika upstream mengembalikan `501`/`404`/`405`, sehingga panggilan `/count_tokens` berikutnya dilayani lokal dalam `< 5ms` (`x-juragan-token-count-source: local-estimate-cached`).
5. **Cache-Aware `minIdr` Pre-Check:** Menghitung pre-check saldo awal `/v1/messages` dengan faktor *prompt caching* (`0.25x` estimasi input, tetap menjaga *floor* minimum model) agar sesi panjang tidak ditolak `402` terlalu dini.

**Mode Permission Claude Code yang Disarankan:**
- **Manual Permission (`default`):** `claude --model claude-opus-5-5 --permission-mode default` (konfirmasi per tool, tanpa panggilan classifier tambahan).
- **Otomatis Full Access (`bypassPermissions`):** `claude --model claude-opus-5-5 --permission-mode bypassPermissions` (eksekusi otonom penuh tanpa hambatan auto-classifier LLM di setiap aksi).
- **Auto Mode (`auto`):** Memanfaatkan fallback `Sonnet`/`Haiku` $\rightarrow$ `claude-opus-5` dan `/count_tokens` instan agar subagent dan *safety classifier* tetap berjalan lancar.

*(Catatan: Gateway internal Next.js di [`src/app/api/v1/messages/route.ts`](../src/app/api/v1/messages/route.ts) tetap dipertahankan sebagai cadangan standar dan telah diperbarui agar mendukung retry otomatis saat menerima status HTTP `529`.)*




