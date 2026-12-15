# Panduan pemasangan: Musik & Chat DEUA (tahap 1: server)

Isi folder `api/` ini: `musik.php`, `chat.php`, `lib.php`, `bersih.php`, `schema.sql`, `config.sample.php`, `.htaccess`.
Alurnya: **browser → cPanel (api/*.php) → Apps Script** (hanya untuk memeriksa login). Kunci YouTube tidak pernah sampai ke browser.

## 1. API Key YouTube (gratis)
1. Buka https://console.cloud.google.com lalu login dengan akun Google.
2. Pilih menu proyek di atas → **Proyek baru** → nama `deua-musik` → **Buat**.
3. **APIs & Services → Library** → cari **YouTube Data API v3** → **Enable**.
4. **APIs & Services → Credentials → Create credentials → API key**. Salin kuncinya (berawalan `AIza`).
5. Klik kunci itu → **Edit** dan batasi:
   - *API restrictions*: **Restrict key** → pilih hanya **YouTube Data API v3**.
   - *Application restrictions*: **IP addresses** → isi alamat IP server cPanel (di cPanel, panel kanan: **Shared IP Address**).
   Dengan begini, kunci yang bocor pun tidak bisa dipakai dari tempat lain.
6. Kuota gratis: 10.000 unit/hari. Satu pencarian memakai sekitar 101 unit, jadi ±99 pencarian/hari. `config.php` membatasi 80 panggilan/hari ke YouTube (hasil pencarian yang sama diambil dari cache 24 jam, tidak memakai kuota).
7. Tidak perlu kartu kredit. Jangan aktifkan penagihan.

## 2. Database MySQL di cPanel
1. cPanel → **MySQL® Database Wizard** → buat database `deua`, buat pengguna dengan sandi kuat, beri **ALL PRIVILEGES**. Catat nama lengkapnya (mis. `cpuser_deua`).
2. cPanel → **phpMyAdmin** → pilih database tadi → tab **Import** → pilih `schema.sql` → **Go**.
   Tabel yang dibuat: `sesi_cache`, `siswa_cache`, `batas`, `musik_cache`, `musik_lagu`, `musik_suara`, `chat_kamar`, `chat_pesan`, `chat_baca`, `chat_status`.

## 3. Apps Script
1. Ganti isi `Api.gs` dengan versi terbaru dari repo (ada aksi `sesi` dan `siswa` baru).
2. Di editor, pilih fungsi **aturKunciCpanel** → **Jalankan**. Buka **Eksekusi/Log**, salin kunci panjangnya (dipakai di langkah 5), lalu hapus lognya.
3. **Deploy → Kelola deployment → Edit → Versi baru → Deploy** (URL `/exec` tetap sama).
   Tanpa kunci ini, Apps Script menolak semua panggilan dari cPanel.

## 4. Unggah file ke cPanel
1. File Manager → `public_html/api/` → unggah semua file di folder ini **kecuali** `config.sample.php` (boleh juga, tidak berbahaya).
2. Buat folder `/home/NAMA_CPANEL/deua-config/` (di luar `public_html`).
3. Salin `config.sample.php` menjadi `config.php` di folder itu, lalu isi: sandi dan nama database, `gas_url` (URL `/exec`), `gas_kunci`, `youtube_key`.
4. Pastikan PHP 8.0+ (cPanel → **MultiPHP Manager**) dengan ekstensi `curl`, `mbstring`, `pdo_mysql` (aktif di MultiPHP INI Editor / Select PHP Version).
5. Uji dari browser: `https://deua.my.id/api/lib.php` dan `.../config.sample.php` harus menampilkan **403**. Kalau tampil kode PHP atau halaman kosong tanpa 403, periksa `.htaccess`.

## 5. Cron pembersihan
cPanel → **Cron Jobs** → tiap hari pukul 03:00:
`/usr/local/bin/php /home/NAMA_CPANEL/public_html/api/bersih.php`

## 6. Uji cepat (butuh token login siswa)
Login di portal, buka Console browser, lalu:
```js
fetch('https://deua.my.id/api/musik.php', {method:'POST', headers:{'Content-Type':'text/plain'},
  body: JSON.stringify({token: sessionToken, aksi:'daftar'})}).then(r=>r.json()).then(console.log)
```
Hasil `{ok:true, lagu:[]}` berarti rantai cPanel ↔ Apps Script ↔ MySQL sudah jalan. `chat.php` dengan `aksi:'kamar'` harus mengembalikan daftar siswa.

## Keamanan yang sudah dipasang
- Kunci YouTube hanya di `config.php` (di luar `public_html`); error tidak pernah menyertakan URL yang berisi kunci.
- Semua endpoint wajib token sesi yang diperiksa ke Apps Script (disimpan sebagai sidik SHA-256, bukan token asli, 2 menit). Hanya siswa kelas, bukan tamu.
- Batas laju: pencarian 5/menit/siswa; panggilan YouTube 80/hari untuk seluruh kelas (berhenti otomatis kalau kuota Google habis); chat 20 pesan/menit; verifikasi login ke Apps Script 30/menit.
- CORS hanya untuk `deua.my.id`, `script.google.com`, dan `*.googleusercontent.com`.
- Semua query memakai prepared statement. Judul/sampul dari klien tidak dipercaya: server mengambil ulang metadata lewat oEmbed, dan sampul hanya dari domain gambar YouTube/SoundCloud/Spotify.
- Chat tidak pernah dipakai di halaman publik; kata kasar disensor `*` di server.
- Tidak ada unduhan atau konversi audio. Lagu hanya diputar lewat pemutar resmi (YouTube IFrame, SoundCloud Widget, Spotify Embed).

## Catatan yang jujur
- Tahap ini hanya server. Tampilan Musik & Chat di `Index.html` dikerjakan di tahap 2.
- Kode PHP sudah lolos pemeriksaan sintaks dan uji fungsi murni (pengenal link, penilaian hasil, sensor), tetapi belum dijalankan terhadap MySQL dan YouTube sungguhan karena tidak tersedia di lingkungan pengembangan. Uji langkah 6 di atas setelah dipasang.
- Token dikirim ke Apps Script lewat parameter URL (server ke server, HTTPS). Itu sama aman dengan token di aplikasi, tetapi jangan membagikan log eksekusi Apps Script.

---

## Alternatif tanpa Google Cloud (Deezer)

Kunci YouTube **tidak wajib**. Jika `youtube_key` di `config.php` kosong atau masih `GANTI_...`:
- kolom cari memakai API publik **Deezer** (tanpa akun/kunci);
- bagian **Lagu Terkini** menampilkan tangga lagu hits/viral (playlist "Top Indonesia" milik Deezer, cadangan: tangga global), disimpan 6 jam;
- lagu diputar lewat widget resmi Deezer (cuplikan 30 detik; penuh bila pendengar login Deezer);
- link YouTube, SoundCloud, Spotify, dan Deezer tetap bisa ditempel.

Opsional: isi `deezer_playlist_hits` dengan ID playlist Deezer pilihanmu (angka di URL playlist).

**Sudah terlanjur memasang schema lama?** Jalankan di phpMyAdmin (tab SQL):
```sql
ALTER TABLE musik_lagu MODIFY sumber ENUM('youtube','soundcloud','spotify','deezer') NOT NULL;
```
