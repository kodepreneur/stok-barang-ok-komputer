# StokKomputer — Aplikasi Inventaris Toko Komputer

Aplikasi manajemen stok toko komputer **mobile-first (PWA)** berbahasa Indonesia yang dibangun dengan **Next.js App Router (TypeScript)**, **Neon Postgres**, **Neon Auth**, **Neon Object Storage**, dan **Neon Functions**, serta siap dideploy ke **Vercel**.

## Fitur Utama (Sesuai PRD v1.0)

- **Autentikasi Terkelola (Single-Tenant, Single-Branch)** melalui **Neon Auth** untuk 1 toko komputer tunggal (1 cabang) dengan penyimpanan relasional terpadu di **Neon Postgres** (serta mode fallback memori lokal untuk pengujian offline).
- **1 Toko Komputer Tunggal (15 Entitas Inventaris)**: Seluruh akun staf/pemilik yang masuk berbagi inventaris toko yang sama (`_CONFIG`, `CATEGORIES`, `UNITS`, `PRODUCTS`, `PRODUCT_SERIALS`, `STOCK_IN`, `STOCK_IN_ITEMS`, `STOCK_OUT`, `STOCK_OUT_ITEMS`, `STOCK_OPNAME`, `STOCK_OPNAME_ITEMS`, `STOCK_ADJUSTMENTS`, `STOCK_MOVEMENTS`, `AUDIT_LOGS`, `BACKUP_LOGS`) dengan jejak audit per pengguna (`created_by` / `actor_email`).
- **Beranda (Dashboard)** dengan filter periode (`Hari ini`, `7 Hari Terakhir`, `Bulan Ini`, `Bulan Lalu`, `Pilih Periode`), grafik masuk vs keluar, peringatan `Stok Menipis` / `Stok Habis`, dan aktivitas terakhir.
- **Data Barang, Kategori & Satuan** dengan pencarian (nama, SKU, barcode, merek, model), pemindai barcode kamera, spesifikasi hardware komputer opsional, serta pelacakan nomor seri (`PRODUCT_SERIALS`).
- **Barang Masuk & Barang Keluar** multi-item, validasi stok negatif, validasi nomor seri, draft lokal otomatis, kunci idempotensi (anti-duplikasi), cetak ringkasan, serta pembatalan via **jurnal reversal**.
- **Stok Opname** dengan snapshot stok sistem, input hitung fisik, kalkulasi selisih otomatis (`Sesuai`, `Kurang`, `Lebih`), dan finalisasi terkunci dengan penyesuaian ledger (`OPNAME_ADJUSTMENT`).
- **Riwayat Stok (Ledger)** dengan paginasi, filter mutasi, dan fitur rekonsiliasi saldo.
- **Backup & Restore** unduhan backup JSON kanonik, ekspor Excel multi-sheet (`.xlsx`), validasi & pratinjau restore, serta backup otomatis sebelum restore (`PRE_RESTORE_BACKUP`).

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`.

## Menjalankan Pengujian

```bash
npm test
npm run lint
npm run build
```

## Deploy ke Vercel + Neon

1. Pastikan layanan Neon (Postgres, Auth, Object Storage, Functions) sudah aktif:
   ```bash
   npx neon@latest deploy
   ```
2. Hubungkan repository ke **Vercel** (atau jalankan `npx vercel`), lalu atur seluruh environment variable dari `.env.example` di **Project Settings → Environment Variables** (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_AUTH_COOKIE_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `NEON_STORAGE_BUCKET`).
3. Tambahkan `SESSION_SECRET` dan `TOKEN_ENCRYPTION_KEY` (masing-masing minimal 32 karakter) untuk produksi jika diperlukan.
4. Atur **Function Region** Vercel ke **Singapore (`sin1`)** agar dekat dengan database dan storage di `ap-southeast-1`, dan daftarkan domain Vercel ke konfigurasi **Neon Auth** (Trusted Origins).
