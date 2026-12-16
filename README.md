# 🍡 Master Tahu Bulat SaaS — Micro-ERP & POS QRIS Dinamis

Aplikasi **Web-based Micro-ERP & POS (Point of Sale)** yang dirancang khusus untuk operasional gerobak kuliner cepat saji (**Master Tahu Bulat**). Aplikasi ini menggunakan **Bahasa Indonesia sehari-hari**, tampilan mobile-first berkontras tinggi dengan tombol besar ramah sentuhan, serta zero-friction setup menggunakan SQLite lokal.

---

## 🎯 Masalah Bisnis yang Diselesaikan

1. **Kecurangan QRIS Statis (Bayar Rp1.000 untuk Tagihan Rp10.000):**
   Kasir lapangan sering kewalahan memeriksa layar HP pembeli satu per satu saat antrean ramai. Dengan **Dynamic QRIS**, setiap transaksi mengunci nominal tagihan secara unik di server, diverifikasi otomatis lewat webhook (`paid_amount === expected_amount`), dan langsung memunculkan **layar hijau penuh + suara TTS** saat LUNAS atau **layar merah + sirine peringatan** jika ada percobaan bayar kurang.
2. **Kebocoran Stok Bahan Baku di Gerobak:**
   Melalui **Inventory & Simple BOM (Bill of Materials)**, setiap porsi terjual akan memotong stok `Tahu Mentah`, `Minyak Goreng`, `Bumbu Tabur`, `Kantong Kemasan`, dan `Sotong Mentah` secara otomatis **HANYA** ketika transaksi benar-benar berstatus `PAID` (lunas).
3. **Kurangnya Transparansi Omzet & Rekonsiliasi Pemilik:**
   **Dashboard Owner** menampilkan omzet harian (QRIS vs Tunai), jumlah porsi terjual, perbandingan stok vs omzet, serta **Log Anomali & Kecurangan** lengkap dengan waktu, selisih nominal, dan lokasi gerobak (`Gerobak 01 - Alun-alun`, dll.).

---

## 🧩 Modul Utama Aplikasi

| Modul | Rute | Fungsi Utama |
| --- | --- | --- |
| **1. POS Kasir Lapangan** | `/` | Tombol 1-tap porsi (Rp5rb, Rp10rb, Rp15rb, Rp20rb + Sotong/Bumbu), tombol besar **BAYAR QRIS** & **BAYAR TUNAI**, Dynamic QRIS modal, konfirmasi layar penuh (Hijau/Merah), dan **Konfirmasi Suara TTS (`id-ID`)**. |
| **2. Webhook & Dev Simulator** | `/api/webhooks/qris` | Endpoint verifikasi server-side (kompatibel payload **Midtrans** & **Xendit**) dengan validasi ketat `paid_amount === expected_amount` + panel Sandbox Simulator bawaan di dalam modal QRIS. |
| **3. ERP Inventori & BOM** | `/inventory` | Kartu sisa stok sistem vs stok awal harian, badge peringatan stok menipis, input tambah stok / stok opname fisik, resep BOM per menu, dan log mutasi stok. |
| **4. Dashboard Owner & Log Anomali** | `/dashboard` | KPI Omzet Hari Ini (QRIS vs Tunai), Total Porsi Terjual, Transaksi Berhasil, Jumlah Anomali & Kerugian Dicegah, Log Anomali detail, serta tabel riwayat transaksi dengan filter status. |

---

## 🛠️ Stack Teknologi

- **Framework:** Next.js (App Router) + TypeScript
- **Styling:** Tailwind CSS (Mobile-first, High-Contrast UI, Large Touch Targets)
- **Database & ORM:** SQLite + Prisma ORM *(siap dipindah ke PostgreSQL untuk production)*
- **Dynamic QR Renderer:** `qrcode.react` (EMVCo MPM format + CRC16 checksum)
- **Audio & TTS Engine:** Native Browser Web Speech API (`window.speechSynthesis`, `lang: 'id-ID'`) + Web Audio API
- **Icons:** Lucide React

---

## 🚀 Panduan Instalasi & Menjalankan di Komputer Lokal (Untuk Tim)

Pastikan komputer Anda sudah terpasang **Node.js (v18+ / LTS)** dan **Git**.

### 1. Clone Repositori
```bash
git clone https://github.com/septioghanny/master-tahu-bulat-saas.git
cd master-tahu-bulat-saas
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Siapkan File Environment (`.env`)
Salin file contoh `.env.example` menjadi `.env`:
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```
*(Tidak perlu install PostgreSQL/MySQL — secara default aplikasi langsung memakai SQLite lokal `DATABASE_URL="file:./dev.db"`).*

### 4. Jalankan Migrasi Database & Seeding Data Awal
```bash
npx prisma generate
npx prisma migrate dev --name init
npm run db:seed
```
Perintah di atas otomatis membuat database `prisma/dev.db` dan mengisi:
- 5 bahan baku awal (`Tahu Mentah`, `Minyak Goreng`, `Bumbu Tabur`, `Kantong Kemasan`, `Sotong Mentah`)
- 6 menu Master Tahu Bulat beserta resep BOM masing-masing
- 5 transaksi historis contoh hari ini (termasuk 1 contoh kasus kecurangan bayar Rp1.000)

### 5. Jalankan Aplikasi
```bash
npm run dev
```
Buka browser dan kunjungi: **http://localhost:3000**

---

## 🧪 Panduan Menguji Simulator Dynamic QRIS & Konfirmasi Suara (TTS)

1. **Aktifkan Izin Suara Browser:**
   Di pojok kanan atas header, klik tombol **"Tes Suara Speaker"**. Anda akan mendengar bunyi chime dan suara Bahasa Indonesia: *"Speaker aktif. Siap menerima pembayaran QRIS Master Tahu Bulat."*
2. **Buat Pesanan di Layar Kasir (`/`):**
   - Pilih lokasi gerobak (misalnya `Gerobak 01 - Alun-alun`).
   - Ketuk tombol **"Porsi Rp10.000 (20 pcs Tahu Bulat)"** lalu klik tombol besar **"BAYAR QRIS"**.
   - Modal Dynamic QRIS akan muncul dengan status berkedip **MENUNGGU PEMBAYARAN QRIS...** dan kode QR terkunci sebesar Rp10.000.
3. **Uji 3 Skenario dari Panel Sandbox Simulator (di bagian bawah modal QRIS):**
   - **Tombol A — Simulasi Pelanggan Bayar Pas (Lunas Rp10.000):**
     - Server memverifikasi `paid_amount === expected_amount`, mengubah status jadi `PAID`, dan memotong stok BOM secara otomatis.
     - Seluruh layar berubah **HIJAU TERANG** bertuliskan **`LUNAS - Rp10.000`** selama 4 detik lalu reset otomatis.
     - Speaker otomatis mengucapkan: *"Pembayaran QRIS berhasil, sepuluh ribu rupiah. Terima kasih."*
   - **Tombol B — Simulasi Kecurangan (Bayar Rp1.000):**
     - Server mendeteksi `1000 < 10000`, menandai transaksi `ANOMALY_UNDERPAID`, **tidak memotong stok**, dan mencatat kejadian ke `AnomalyLog`.
     - Seluruh layar berubah **MERAH MENYALA** dengan sirine & peringatan suara: *"PERINGATAN! Nominal pembayaran tidak sesuai!"*.
   - **Tombol C — Simulasi Batal / Timeout:**
     - Transaksi ditandai `CANCELLED` dan dicatat pada log anomali tanpa memotong stok.
4. **Cek Hasilnya di Modul Lain:**
   - Buka **`/inventory`** untuk melihat sisa stok `Tahu Mentah`, `Minyak Goreng`, `Bumbu Tabur`, dan `Kantong Kemasan` yang otomatis berkurang sesuai BOM transaksi LUNAS.
   - Buka **`/dashboard`** untuk melihat KPI Omzet Hari Ini, filter transaksi, dan catatan merah kecurangan pada **Log Anomali**.

---

## 🔌 Integrasi Production Payment Gateway (Midtrans / Xendit)

Endpoint `POST /api/webhooks/qris` sudah mendukung format payload standar:
- **Midtrans:** `{ "order_id": "MTB-...", "gross_amount": "10000", "transaction_status": "settlement" }`
- **Xendit:** `{ "external_id": "MTB-...", "amount": 10000, "status": "SUCCEEDED" }`

Untuk mengaktifkan mode production nanti, lengkapi kunci API Midtrans atau Xendit pada file `.env` (lihat referensi lengkap di [`.env.example`](.env.example)).
