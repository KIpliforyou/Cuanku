# Cuanku — Ringkasan Sesi

**Tanggal:** 29 November 2026 (JST)
**Branch:** `main`
**Commit fitur:** `cbe1aa9` — `feat: add debt and investment tracking`

## Ringkasan

Sesi ini menyelesaikan tiga perubahan utama: fitur Utang & Piutang, pelacak Investasi manual, serta tampilan catatan kecil pada setiap transaksi.

## Fitur yang ditambahkan

### Utang & Piutang

- Mencatat kewajiban pengguna dan piutang yang harus dibayar orang lain, termasuk pembayaran sebagian, jatuh tempo, serta riwayat.
- Ringkasan JPY dan IDR dipisah; pokok dan pembayaran tidak masuk laporan pemasukan/pengeluaran.
- Perubahan saldo dompet hanya terjadi jika catatan atau pembayaran ditautkan ke dompet tunai bermata uang sama. Saldo awal tidak mengubah dompet.
- Ekspor CSV dan dukungan backup.

### Investasi

- Mendukung saham, reksa dana, ETF, emas, obligasi, kripto, dan jenis aset lain.
- Mencatat transaksi beli, jual, dan dividen; jumlah unit yang dijual tidak boleh melampaui posisi.
- Harga pasar dicatat manual bersama tanggal dan sumber. Tidak ada harga otomatis atau harga pengganti.
- Ringkasan per mata uang berisi modal, nilai pasar berdasarkan harga tercatat, dan untung/rugi belum terealisasi dengan metode biaya rata-rata tertimbang.
- Transaksi hanya mengubah dompet jika ditautkan; pembelian, penjualan, dan dividen tetap terpisah dari laporan pemasukan/pengeluaran.
- Ekspor CSV dan backup.

### Catatan transaksi

Catatan yang diisi pada transaksi kini tampil dengan teks kecil di bawah kategori, dompet, dan tanggal. Tampilan ini dipakai pada daftar transaksi dan aktivitas terbaru. Perilaku sudah diuji dengan catatan contoh di preview.

## Data dan migrasi

- Skema IndexedDB menjadi versi 10, dengan store investasi untuk aset, transaksi, dan riwayat harga.
- Backup menjadi versi 10. Backup versi sebelumnya tetap dinormalisasi saat diimpor; investasi yang belum tersedia pada backup lama dimulai sebagai daftar kosong.
- Saldo JPY dan IDR tetap terpisah dan tidak dijumlahkan tanpa kurs yang valid.

## File utama

- [app/DebtPage.tsx](./app/DebtPage.tsx) — tampilan Utang & Piutang.
- [app/InvestmentPage.tsx](./app/InvestmentPage.tsx) — tampilan dan alur investasi.
- [app/page.tsx](./app/page.tsx) — navigasi, pemuatan data, saldo dompet, dan integrasi backup.
- [app/globals.css](./app/globals.css) — gaya responsif serta tampilan catatan transaksi.
- [lib/debts.ts](./lib/debts.ts) dan [lib/investments.ts](./lib/investments.ts) — perhitungan domain.
- [lib/models.ts](./lib/models.ts), [lib/storage.ts](./lib/storage.ts), dan [lib/validation.ts](./lib/validation.ts) — model, IndexedDB, migrasi, dan validasi backup.
- [lib/csv.ts](./lib/csv.ts) — ekspor CSV.
- Test terkait ada di `lib/debts.test.ts`, `lib/investments.test.ts`, `lib/storage.test.ts`, `lib/validation.test.ts`, dan `lib/csv.test.ts`.
- [PLAN.md](./PLAN.md) — cakupan MVP dan invariant keuangan.

## Verifikasi

Semua pemeriksaan berikut lulus setelah perubahan terakhir:

- `npm run typecheck`
- `npm run lint -- --no-cache`
- `npm test` — 56 test lulus
- `npm run build`

Data QA browser sudah dihapus setelah pengujian.

## Commit dan deployment

- Commit `cbe1aa9` telah didorong ke `origin/main`.
- Commit arsip yang memuat file ini dibuat setelah commit fitur dan didorong ke `origin/main`.
- Deployment Vercel production setelah commit arsip menggunakan alias yang sama.
- URL production: [https://cuanku-livid.vercel.app](https://cuanku-livid.vercel.app)
- Vercel melaporkan deployment protection `vercel_authentication`; akses dapat meminta autentikasi Vercel.
- Preview lokal: [http://127.0.0.1:3106](http://127.0.0.1:3106)

File ringkasan ini dibuat setelah commit fitur `cbe1aa9`, lalu disertakan dalam commit arsip terpisah dan deployment production berikutnya.
