# Panduan pemasangan DEUA v3 (cPanel + Apps Script)

## Isi paket
Paket ini berisi SEMUA file untuk bagian `appsscript/` dan `cpanel/`. Satu-satunya yang sengaja tidak ada: `DataSiswa.gs` (NISN dan sandi siswa). Jangan pernah diunggah ke GitHub atau dibagikan; di proyek Apps Script kamu file itu tetap ada, jangan dihapus. Format isinya ada di `appsscript/DataSiswa.contoh.txt`.

**appsscript/** (tempel ke proyek Apps Script, nama file sama)
`Index.html` (berubah besar: tampilan PC baru, CSS statis tanpa CDN Tailwind, FAQ dan footer publik), `Code.gs` (berubah kecil), `Api.gs` dan `Pemeliharaan.gs` (baru), `Sosial.gs`, `Presentasi.gs`, `Meeting.gs`, `Wayground.gs`, `DeuaMusik.gs` (sama seperti di repo GitHub).

**cpanel/** (lihat `cpanel/TUTORIAL-CPANEL.md` untuk langkah per bagian)
`index.php`, `.htaccess`, `login/index.php`, `menfess/index.php`.

---|---|---|
| `Index.html` | Apps Script | Ganti file lama. Berisi link langsung ke tiap halaman. |
| `Code.gs` | Apps Script | Ganti file lama. Hanya 2 baris berubah (lihat Catatan). |
| `Api.gs` | Apps Script | **Baru.** API angka yang dibaca index.php. |
| `Pemeliharaan.gs` | Apps Script | **Baru.** Cadangan otomatis, pangkas log, cek kesehatan. |
| `index.php` | cPanel `public_html/` | Ganti file lama. Satu file untuk semua halaman + logo. |
| `.htaccess` | cPanel `public_html/` | Opsional, untuk alamat bersih `deua.my.id/tugas`. |
| `login/index.php`, `menfess/index.php` | cPanel | Tidak berubah. Biarkan yang sudah ada. |

---

## Aturan keamanan (karena link dibagikan ke luar kelas)
- **Preview link halaman anggota selalu generik.** Link seperti `/tugas`, `/kas`, `/info`, `/absensi`, `/struktur` hanya menampilkan "Portal DEUA - Halaman khusus anggota kelas", tanpa isi apa pun, dan diberi `noindex`.
- **Hanya halaman publik yang punya angka hidup:** beranda, menfess, kenangan, struktur kelas, identitas, ringkasan. Angkanya hanya jumlah siswa, menfess, dan kenangan.
- **API (`Api.gs`) tidak membaca sheet Tugas, Info, Kas, Absensi, Log, maupun akun.** Tidak ada nama, isi menfess, sandi, atau NISN yang bisa keluar dari sana. index.php juga membuang field lain yang tidak ada di daftar putih.
- Halaman anggota tetap dilindungi login di Apps Script (cara kerjanya tidak diubah).
- Halaman web tidak boleh dipasang di iframe situs lain, dan pesan halaman-aktif hanya dikirim ke deua.my.id.

---

## A. Apps Script (kerjakan dulu)
1. Buka proyek Apps Script DEUA.
2. **Index.html**: hapus semua isinya, tempel isi `Index.html` baru, simpan (file ±1,5 MB, tunggu sampai tersimpan).
3. **Code.gs**: tempel isi `Code.gs` baru. Kalau Code.gs kamu sudah berbeda dari zip asli, cukup lakukan 2 perubahan di bagian Catatan.
4. Klik **+ → Skrip**, beri nama `Api`, tempel isi `Api.gs`. Ulangi untuk `Pemeliharaan`.
5. **Deploy ulang**: Deploy → Kelola deployment → ikon pensil → Versi: **Versi baru** → Deploy. Alamat `/exec` tetap sama. Pastikan *Execute as: Me*, *Who has access: Anyone*.
6. **Tes API**: buka `<URL /exec>?api=1&aksi=ping`. Harus muncul `{"ok":true,"data":{"pong":true},...}`. Lalu `?api=1&aksi=ringkas` harus berisi hanya: siswa, menfess, kenangan, versiWeb, diperbarui. **Kalau ada nama atau isi lain, hentikan dan jangan lanjut.**
7. **Tugas otomatis** (sekali saja): jalankan `pasangSemuaTrigger`, setujui izin. Isinya: segarkan cache tiap 5 menit, cadangan Spreadsheet tiap Minggu 02:00 (folder Drive "DEUA Cadangan", simpan 8 terbaru), pangkas Log_Aktivitas tiap Minggu 03:00.
8. Jalankan `cekKesehatan` dan lihat Execution log. Bagian `masalah` harus kosong.

## B. cPanel
1. File Manager → `public_html`.
2. Unggah `index.php` (timpa yang lama) dan `.htaccess`. Kalau sudah ada `.htaccess`, jangan ditimpa: salin isi file baru ke bawah file lama.
3. Folder `login/` dan `menfess/` biarkan.
4. PHP 7.4 atau lebih baru (cPanel → MultiPHP Manager), cURL aktif (umumnya bawaan).

## C. Cek hasil
| Buka | Harus terlihat |
|---|---|
| `deua.my.id/` | Layar loading berlogo, lalu portal |
| `deua.my.id/ringkasan` | 3 angka: siswa, menfess, kenangan (tanpa login) |
| `deua.my.id/tugas` | Layar masuk; setelah login langsung ke Tugas, alamat tetap `/tugas` |
| `deua.my.id/xyz` | Halaman 404 berlogo |
| `deua.my.id/sitemap.xml`, `/robots.txt` | Terisi (sitemap hanya memuat halaman publik) |

Uji kebocoran preview: tempel `deua.my.id/tugas` dan `deua.my.id/kas` di chat pribadi. Yang muncul harus kartu generik "Portal DEUA". Platform menyimpan preview lama beberapa hari; paksa segar dengan Facebook Sharing Debugger atau tambah `?v=2` di link.

## Fitur lain
- **Mode pemeliharaan:** buat file `.maintenance` di `public_html` (isi = pesan singkat). Hapus file itu untuk membuka kembali.
- **Anti-iframe:** kalau ada aplikasi/halaman milikmu yang memang memasang deua.my.id di iframe, ubah `DEUA_BOLEH_DIBINGKAI` jadi `true` di bagian atas index.php.
- **Layar lambat:** setelah 10 detik muncul tombol "Muat ulang" dan "Buka langsung".

## Catatan
- Perubahan `Code.gs`: (1) di `doGet`, `const judul = judulHalaman_(page);` menggantikan baris judul lama; (2) `VERSI_KODE` jadi `'4'`.
- Alamat `/exec` ada di bagian atas `index.php` (`DEUA_EXEC`).
- Halaman anggota yang bergantung hak akses (Kas, Absensi, dst.) tetap kembali ke Beranda kalau akunnya tidak berhak.

## Yang masih terlihat publik (bawaan sistem lama, tidak diubah)
Layar masuk membutuhkan daftar nama, jadi orang yang membuka `/login` atau `/menfess` bisa melihat **nama siswa dan jabatan** lewat `getPublicData` di Code.gs. Foto kenangan dan postingan Favorit juga publik. Kalau ini tidak diinginkan, itu perlu perubahan terpisah pada cara login (misalnya mengetik nama, bukan memilih dari daftar).

## Kalau ada masalah
| Gejala | Solusi |
|---|---|
| `?api=1&aksi=ping` menampilkan halaman DEUA biasa | Deployment belum versi baru, atau `Api.gs` belum disimpan |
| `/ringkasan` bilang "belum bisa dimuat" | Cek langkah A6; akses deployment harus *Anyone* |
| `/tugas` 404 dari server | `.htaccess` belum terpasang; pakai `deua.my.id/?page=tugas` |
| Alamat tidak berubah saat pindah menu | `Index.html` baru belum ter-deploy (A2 dan A5) |
