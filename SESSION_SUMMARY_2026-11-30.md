# Cuanku — Ringkasan Sesi

**Tanggal:** 30 November 2026 (JST)
**Branch:** `main` (lokal)
**Status:** perubahan sudah ter-commit lokal, **belum push dan belum deploy** sesuai keputusan sesi ini. Remote `main` masih di `24398d6`.

## Commit lokal sesi ini

| Commit | Isi |
| --- | --- |
| `cf7460e` | `feat: allow editing investment trades` (kerjaan yang menggantung dari sesi 29 Nov, sudah lulus test/lint/build) |
| `ec4af72` | `chore: add Next.js agent rules file` (`AGENTS.md`, hasil auto-generate `next dev`) |
| `3c506b9` | `feat: add overtime logging with monthly calendar and 21:00 reminder` |

## Fitur Catatan Lembur

Mencatat jam lembur kerja per tanggal, tanpa tarif — murni jam, tidak menyentuh saldo dompet.

### Perilaku

- Menu sidebar baru **Lembur** (ikon jam), di antara Anggaran dan Laporan.
- View bulan: kisi kalender sesuai bulan berjalan. Tiap sel tanggal berisi input **jam : menit**; jam lembur yang tercatat tampil di bawah tanggal sel tersebut.
- Satu catatan per tanggal (upsert): mengetik ulang menimpa, bukan menambah.
- `0j 00m` pada tanggal yang sudah tercatat = hapus catatan tanggal itu.
- Tanggal masa depan tidak bisa diisi.
- Paling bawah view: **total bulan** (mis. `1j 45m`) + jumlah hari tercatat.
- Pengingat: jika hari itu belum ada catatan dan jam Tokyo ≥ 21.00, banner muncul di dashboard ("Catat lembur") plus notifikasi browser/service worker. Toggle pengingat ada di Pengaturan (default aktif).
- Catatan lembur ikut backup/import (skema backup v11) dan ikut "hapus seluruh data".

### Data dan invarian

- `OvertimeEntry { id, date "YYYY-MM-DD" (Tokyo), minutes, createdAt, updatedAt }`.
- Invarian: `id === date` (satu catatan per tanggal), `1 ≤ minutes ≤ 1440`.
- Disimpan di menit bulat (bukan desimal jam) untuk menghindari error floating point.
- Store IndexedDB baru `overtime`; `DATABASE_SCHEMA_VERSION` 10 → 11 (migrasi additive, data lama aman).
- Backup envelope `schemaVersion` 10 → 11; import backup v10 lama tetap valid (overtime diisi kosong, `overtimeReminderEnabled` default `true`).
- Tidak ada perubahan pada dompet, transaksi, anggaran, utang, atau investasi.

### File yang disentuh

- `lib/models.ts` — tipe `OvertimeEntry`, field `Preferences.overtimeReminderEnabled`, envelope v11.
- `lib/validation.ts` — `overtimeSchema`, skema backup v11 + routing versi (v1–v11), normalisasi, cek duplikat tanggal.
- `lib/storage.ts` — store `overtime`, CRUD (`getOvertimeEntries`, `saveOvertimeEntry` dengan validasi zod, `deleteOvertimeEntry`), flag pengingat di `meta`, `replaceAllData`.
- `lib/overtime.ts` (baru) — agregasi bulan, format `Xj Ym`, kondisi pengingat 21.00 JST.
- `app/page.tsx` — menu, view kalender lembur, banner dashboard, kartu Pengaturan, timer + notifikasi pengingat, wiring backup/import/hapus data.
- `public/sw.js` — handler pesan `OVERTIME_REMINDER` → notifikasi service worker.
- `app/globals.css` — style kisi kalender, input jam/menit, banner, responsif.
- Test: `lib/overtime.test.ts` (baru), tambahan di `lib/storage.test.ts` (CRUD + migrasi v10→11) dan `lib/validation.test.ts` (v11 + fallback v10 + duplikat).

### Batasan yang diketahui

- Notifikasi saat aplikasi tertutup: andal di PWA Android; browser desktop tidak mendukung background notification periodik, jadi jika app tertutup pukul 21.00, banner akan muncul saat app dibuka kembali (kondisi "belum catat + lewat 21.00" masih terpenuhi).

## Catatan masalah terbuka (belum dikerjakan)

1. **Panel "Data lokal belum bisa dibuka" di preview pane** — muncul saat upgrade DB v10 → v11 pada partisi yang koneksi lamanya masih terbuka; `getDb()` menolak setelah 8 detik (handler `blocked()`). Rencana: retry open saat blocked alih-alih reject. Perbaikan sementara: tutup semua tab preview lalu buka ulang.
2. **Toast kurs berulang terus-menerus** — akar masalah ditemukan di `app/page.tsx` (effect `fetchRate` ter-trigger ulang tiap `rate` berganti; path gagal membuat objek baru → loop). Fix direncanakan (3 perubahan kecil) namun sesi ini dihentikan sebelum eksekusi.

## Verifikasi

- `npx tsc --noEmit` bersih.
- `npm test`: 77 test lulus (12 file).
- `npm run lint`: bersih.
- `npm run build`: lulus (route `/` static, `/api/exchange-rate` dynamic).
- Uji UI manual di dev server (`localhost:3106`): input kalender lembur, tampil di bawah tanggal, total bulan, dan penghapusan via `0j 00m` berjalan sesuai spek.
