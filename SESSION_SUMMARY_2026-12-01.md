# Cuanku — Ringkasan Sesi 1 Desember 2026

**Tanggal:** 1 Desember 2026
**Branch:** `main` (lokal)
**Status:** semua perubahan sudah ter-commit lokal, **belum push dan belum deploy** ke Vercel sesuai permintaan.

## Commit lokal sesi ini

| Commit | Isi |
|---|---|
| `4451a95` | `fix: move Lembur menu into dropdown + fix mobile overflow` |

## Perubahan yang dikerjakan

### 1. Pindah menu "Lembur" ke dropdown Lainnya
- Tombol **Lembur** dipindahkan dari sidebar utama (`NavButton`) ke dalam dropdown **"Menu Lainnya"**
- Dropdown sekarang berisi: Dompet, Transfer, Berulang, Investasi, Utang & Piutang, Backup, Pengaturan, **Catatan lembur**
- Menu utama di sidebar tetap: Ringkasan, Transaksi, Anggaran, Laporan
- Menambahkan `"overtime"` ke array view aktif untuk menyalakan tombol "Lainnya" saat view lembur terbuka
- Meremajakan urutan `<NavButton>` untuk mencegah hydration mismatch SSR→CSR

### 2. Perbaikan overflow grid kalender Lembur di mobile
- `.overtime-calendar`, `.overtime-grid`, `.overtime-cell` diberi `min-width: 0; width: 100%; overflow-x: hidden` agar kolom tidak mendorong lebar luar viewport
- Grid 7 kolom diganti ke `repeat(7, minmax(0, 1fr))` agar setiap sel bisa mengecil sesuai container
- Label hari (Min–Sab) diberi `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`
- Media query `@media (max-width: 640px)`: padding/calendar/komponen diperkecil, font 8–10px, input `1.6ch`, gap 2px
- Media query baru `@media (max-width: 360px)` untuk layar sangat kecil (320–360px): lebih compact lagi
- Verifikasi: grid scrollWidth ≤ clientWidth di semua viewport 320/360/375/414/640px

### 3. File dokumentasi
- `SESSION_SUMMARY_2026-12-01.md` (baru) — arsip lengkap sesi ini

## Verifikasi

- `npx tsc --noEmit` bersih
- `npm test`: 77 test lulus (12 file)
- `npm run lint`: bersih
- `npm run build`: green
- Dev server: **http://localhost:3106**
- ⏸ belum push / deploy (menunggu eksekusi manual oleh user)
