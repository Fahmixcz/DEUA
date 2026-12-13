# Tutorial cPanel DEUA, per bagian

Isi folder `cpanel/`: `index.php` (satu file untuk semua halaman, logo tertanam), `.htaccess` (alamat bersih), `login/index.php` dan `menfess/index.php` (file kecil pengarah). Butuh PHP 7.4 atau lebih baru dan `mod_rewrite` (hampir semua cPanel sudah ada).

> Urutan aman: kerjakan **Apps Script dulu** (lihat `PANDUAN.md`, bagian A), baru cPanel. Situs cPanel hanya membungkus Apps Script, jadi kalau Apps Script belum benar, situs akan kosong.

---

## Bagian 1. Unggah file (File Manager)
1. Masuk cPanel, buka **File Manager**, masuk ke `public_html` (atau folder domain `deua.my.id`).
2. Cadangkan dulu: pilih `index.php` lama, **Compress** atau **Copy** ke `index.php.bak`.
3. Klik **Upload**, unggah `index.php` dan `.htaccess` dari folder `cpanel/` paket.
   - Jika `.htaccess` tidak terlihat: **Settings** (pojok kanan atas File Manager), centang **Show Hidden Files (dotfiles)**.
4. Buat/timpa folder `login` dan `menfess`, isi masing-masing dengan `index.php` dari paket.
5. Izin file (klik kanan, **Change Permissions**): `index.php` = 644, folder = 755. Jangan 777.

Cek: buka `https://deua.my.id/` dan situs tampil dengan layar pemuatan berlogo DEUA.

## Bagian 2. Menghubungkan ke Apps Script (`index.php`)
Di baris awal `index.php` ada dua pengaturan:
- `DEUA_EXEC`: alamat Web App Apps Script berakhiran `/exec`. Ganti hanya kalau kamu membuat **deployment baru** (URL berubah). Kalau kamu selalu memakai *Kelola deployment, ikon pensil, Versi baru*, URL tetap sama dan tidak perlu diubah.
- `DEUA_SITUS`: alamat situs utama, saat ini `https://www.deua.my.id`. Ganti kalau domain berubah (dipakai untuk kartu pratinjau link dan sitemap).

Edit lewat File Manager: klik kanan `index.php`, **Edit**, ubah, **Save Changes**.

## Bagian 3. Alamat bersih (`.htaccess`)
Dengan `.htaccess`, halaman bisa dibuka sebagai `deua.my.id/tugas`, `deua.my.id/kas`, dan seterusnya. Tanpa file ini tetap jalan lewat `deua.my.id/?page=tugas`.
- File ini juga menyediakan `/favicon.ico`, `/robots.txt`, `/sitemap.xml`, dan mengunci file `.maintenance` dari akses luar.
- Jika situs jadi **500 Internal Server Error** setelah mengunggah: hapus `.htaccess` dulu (situs tetap jalan dengan `?page=`), lalu lihat Bagian 11.
- Jika sudah ada `.htaccess` lain (misalnya WordPress), **gabungkan**: tempel isi baru di atas isi lama, jangan menimpa.

## Bagian 4. Folder `login/` dan `menfess/`
Dua folder ini menjaga link lama (yang sudah telanjur dibagikan) tetap hidup: `deua.my.id/login/` dan `deua.my.id/menfess/`. Isinya hanya mengarahkan ke `index.php` induk. Tidak perlu diubah. Kalau mau menambah folder lain, cukup pakai alamat bersih Bagian 3.

## Bagian 5. Domain, www, dan SSL
1. **Domains**, pastikan `deua.my.id` dan `www.deua.my.id` mengarah ke folder yang sama.
2. **SSL/TLS Status** (atau AutoSSL), jalankan **Run AutoSSL** sampai gembok hijau di kedua alamat.
3. Pilih satu alamat utama (disarankan `www`) dan arahkan yang lain ke sana lewat **Domains, Redirects** (tipe *Permanent 301*). `DEUA_SITUS` harus sama dengan alamat utama itu.
4. Situs hanya boleh dibuka lewat `https`. Kalau ada peringatan "tidak aman", SSL belum aktif.

## Bagian 6. Cache data publik dan izin tulis
Situs mengambil angka ringkas (jumlah siswa, menfess, kenangan) dari Apps Script dan menyimpannya 5 menit (`DEUA_CACHE_DETIK`) di folder sementara server (`deua-cache`) dengan izin 0600. Ini mencegah situs lambat dan melindungi kuota Apps Script.
- Tidak ada yang perlu dibuat manual. Kalau cache tidak bisa ditulis, situs tetap jalan, hanya angka pratinjau memakai teks umum.
- Memaksa data segar: tunggu 5 menit, atau hapus folder `deua-cache` di folder temp server lewat Terminal/File Manager (opsional).
- Hanya 4 data yang boleh tersimpan: siswa, menfess, kenangan, diperbarui. Data lain dibuang otomatis (whitelist).

## Bagian 7. Mode pemeliharaan
Untuk menutup situs sementara (misalnya saat deploy besar):
1. File Manager, di folder yang sama dengan `index.php`, buat file baru bernama **`.maintenance`**.
2. Isi dengan satu kalimat pesan untuk pengunjung (boleh kosong).
3. Pengunjung melihat halaman "sedang pemeliharaan" (kode 503, mesin pencari paham ini sementara). Logo dan ikon tetap tampil.
4. Selesai: **hapus** file `.maintenance`.

## Bagian 8. Pratinjau link saat dibagikan (WhatsApp, Telegram, Instagram, Discord)
Setiap halaman publik punya kartu pratinjau berlogo: beranda, `login`, `menfess`, `identitas`, `tim`, `favorit`, `kenangan`, `ringkasan`.
**Halaman privat** (tugas, kas, absensi, dan lainnya) sengaja memakai kartu umum "Portal DEUA" dan `noindex`, supaya isinya tidak bocor saat link dibagikan ke luar kelas.
- Menguji: kirim link ke diri sendiri di WhatsApp, atau pakai Facebook Sharing Debugger.
- Pratinjau lama masih muncul? WhatsApp menyimpan cache. Tambahkan `?v=2` di akhir link (contoh `deua.my.id/menfess?v=2`) lalu bagikan lagi.
- Gambar kartu dilayani dari `index.php` (`/?asset=og-menfess.jpg`), tidak perlu mengunggah gambar.

## Bagian 9. `robots.txt`, `sitemap.xml`, dan Google
- `deua.my.id/robots.txt` dan `deua.my.id/sitemap.xml` dibuat otomatis (butuh `.htaccess`). Sitemap hanya berisi halaman publik.
- Opsional: daftarkan domain di Google Search Console, lalu kirim `https://www.deua.my.id/sitemap.xml`.
- Halaman `deua.my.id/ringkasan` menampilkan 3 angka publik (siswa, menfess, kenangan). Tidak ada nama atau isi pesan.

## Bagian 10. Keamanan (wajib baca karena link dibagikan ke luar kelas)
- `DataSiswa.gs` (NISN dan sandi) **tidak pernah** diunggah ke cPanel, GitHub, atau dibagikan. Ia hanya ada di proyek Apps Script.
- Situs tidak mau dipasang di iframe situs lain (`frame-ancestors 'self'`). Jangan ubah `DEUA_BOLEH_DIBINGKAI` ke `true` kecuali paham akibatnya.
- Error PHP disembunyikan dari pengunjung (`display_errors` mati).
- Aktifkan **cPanel, Security, Two-Factor Authentication**, dan pakai sandi cPanel yang kuat.
- Jangan menaruh file cadangan (`.zip`, `.bak`, `.sql`) di `public_html`. Hapus setelah selesai.
- Sandi siswa yang pernah ikut terkirim di paket lama? Minta ganti sandi lewat Apps Script.

## Bagian 11. Masalah umum
| Gejala | Penyebab biasa | Solusi |
|---|---|---|
| Layar putih / kosong | `DEUA_EXEC` salah atau deployment Apps Script belum "Anyone" | Cek URL `/exec` terbuka sendiri di browser; deploy ulang dengan akses *Anyone* |
| 500 Internal Server Error | `.htaccess` bentrok | Ganti nama `.htaccess` jadi `.htaccess.off`, muat ulang, lalu gabungkan manual |
| `deua.my.id/tugas` jadi 404 bawaan server | `.htaccess` belum aktif | Pastikan terunggah (dotfile) dan `mod_rewrite` aktif; sementara pakai `/?page=tugas` |
| Pratinjau link lama / salah | Cache WhatsApp | Tambah `?v=nomor` di link |
| Splash "Muat ulang" muncul | Apps Script lambat bangun (cold start) | Tunggu 10 detik atau tekan Muat ulang; pasang trigger `segarkanCacheApi` (lihat `PANDUAN.md`) |
| Tampilan portal tidak berubah setelah update | Deploy Apps Script bukan versi baru | Deploy, Kelola deployment, pensil, **Versi baru**, Deploy |
| Halaman tampil 503 | File `.maintenance` masih ada | Hapus file itu |

## Bagian 12. Alur pembaruan rutin
1. Salin file `.gs` dan `Index.html` yang berubah ke proyek Apps Script.
2. Deploy, Kelola deployment, pensil, **Versi baru**.
3. Kalau `index.php` ikut berubah: unggah menimpa, lalu hard refresh (Ctrl+F5).
4. Uji: beranda, `/menfess`, satu halaman privat (harus meminta masuk), `/ringkasan`.
