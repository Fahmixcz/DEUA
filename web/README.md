# Web DEUA (Google Apps Script)

| File | Isi |
| --- | --- |
| `Code.gs` | Server utama (login, data kelas, galeri, dll.) |
| `DataSiswa.gs` | **Tidak ada di repo** (data pribadi). Lihat `DataSiswa.contoh.txt` |
| `Sosial.gs`, `Presentasi.gs`, `Meeting.gs`, `Wayground.gs`, `DeuaMusik.gs` | Fitur Teman, Presentasi, Rapat, Wayground, Deua Music |
| `Api.gs`, `Pemeliharaan.gs` | API ringkasan publik (hanya jumlah) untuk situs cPanel + trigger cache/cadangan/pangkas log. Pasang trigger: jalankan `pasangSemuaTrigger` sekali |
| `Index.html` | Tampilan web + jembatan ke aplikasi + pilihan hapus latar foto |

## Memasang di Apps Script
1. Buka proyek Apps Script portal, lalu salin isi semua `.gs` dan `Index.html` ke file bernama sama. Tambahkan juga `DataSiswa.gs` (wajib; tanpa itu `Code.gs` gagal membaca `DEFAULT_SISWA`).
2. **Deploy → Kelola deployment → ikon pensil pada deployment yang dipakai → Versi: Versi baru → Deploy.**
   Memakai deployment yang sama menjaga URL `/exec` tetap sama, jadi aplikasi tidak perlu diubah.
   (Jangan pilih "Deployment baru": URL-nya berbeda dan `TARGET_URL` di `WebPortalConfig.kt` harus diganti.)
3. Tutup lalu buka lagi aplikasi.

## Jembatan aplikasi (`Index.html`)
Aplikasi menyuntikkan `window.DeuaNative` ke semua frame. Blok `<script id="deuaAppBridge">` di bagian atas `Index.html`
mendeteksinya; di browser biasa blok itu tidak melakukan apa-apa. `window.DEUA_APP` berisi `{ aktif, versi, kode }`,
dan `<html>` mendapat kelas `deua-app` saat berjalan di aplikasi.

## Mode rapat & foto
- Halaman memanggil `DeuaNative.sesi(aktif, jenis, judul)` saat Rapat/Presentasi mulai dan selesai.
- Peserta di latar belakang mengirim `bg:1`; server memberi tenggang 90 detik (`MT_LATAR_MS`).
- Hapus latar memakai MediaPipe Selfie Segmenter (diunduh dari jsDelivr/Google saat pertama dipakai).

## Situs cPanel (`/cpanel`)
Satu `index.php` untuk semua halaman (`/kas`, `/tugas`, …), kartu pratinjau per halaman, logo DEUA, mode pemeliharaan.
Halaman privat tidak membocorkan isi (judul umum, `noindex`). Langkah pasang lengkap: `cpanel/PANDUAN.md`.
