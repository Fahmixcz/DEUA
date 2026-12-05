# Deua Music

Aplikasi musik (PWA) tanpa iklan untuk kelas DEUA. Login memakai token bertanda tangan dari aplikasi Deua, musik dari Audius dan Jamendo (Tahap 1).

```
deua-music/
├─ web/                      PWA statis (tanpa build) → di-hosting di mana saja
│  ├─ index.html, styles.css, sw.js, manifest.webmanifest, icons/
│  └─ js/ config.js · auth.js · db.js · sumber.js · player.js · app.js
└─ supabase/
   ├─ migrations/0001_fondasi.sql     tabel + aturan keamanan (RLS)
   ├─ migrations/0002_perpustakaan.sql batas, urutan otomatis, indeks (Tahap 2)
   ├─ functions/deua-login/           index.ts (fungsi) + token.ts (periksa/buat token)
   └─ config.toml
└─ contoh-aplikasi-deua/             contoh membuat URL bertoken di aplikasi Deua
```

## Cara kerja login (token bertanda tangan)

1. Tombol **Deua Music** di aplikasi Deua membuat token JWT (HS256) berumur 2 menit berisi `user_id` dan `nama`, ditandatangani dengan rahasia `MUSIK_RAHASIA`, lalu membuka `https://ALAMAT-MUSIK/#token=...` (di bagian `#`, jadi tidak ikut terkirim ke server hosting).
2. Deua Music menghapus token dari alamat, lalu mengirimnya ke fungsi `deua-login`.
3. `deua-login` memeriksa sendiri tanda tangan, masa berlaku (maks. 10 menit), audiens `deua-music`, dan format `user_id`; tanpa memanggil server luar.
4. Profil dibuat atau dimuat di tabel `pengguna` berdasarkan `user_id`, lalu fungsi menerbitkan token Supabase 12 jam. RLS memastikan tiap orang hanya melihat suka/riwayat/playlist miliknya.

Isi token dari aplikasi Deua:

| klaim | isi |
|---|---|
| `aud` | `deua-music` |
| `iat`, `exp` | waktu buat dan kedaluwarsa (detik), selisih maksimal 600 |
| `user_id` | id unik pengguna di aplikasi Deua (huruf, angka, `. _ @ : -`, maks. 64) |
| `nama` | nama tampilan (maks. 80 karakter) |

> **Peringatan keamanan.** Siapa pun yang memegang `MUSIK_RAHASIA` bisa membuat token atas nama pengguna mana pun.
> Kalau rahasia ini ditanam di dalam aplikasi yang dipasang di HP/PC siswa, rahasia itu bisa diambil dengan membongkar aplikasi.
> Untuk kelas kecil yang saling kenal risikonya mungkin dapat diterima, tetapi cara yang aman adalah membuat token di server aplikasi Deua
> (setelah server memastikan siapa penggunanya) dan hanya mengirim token jadi ke aplikasi. Fungsi `deua-login` tidak perlu diubah untuk itu.
> Jika rahasia bocor: ganti `MUSIK_RAHASIA` di Supabase dan di aplikasi Deua.

## Pemasangan (sekali saja)

### 1. Buat rahasia
Buat teks acak panjang (minimal 32 karakter), misalnya `openssl rand -base64 48`. Ini `MUSIK_RAHASIA`.

### 2. Supabase
1. Buat proyek di supabase.com (paket gratis).
2. SQL Editor → tempel isi `supabase/migrations/0001_fondasi.sql` → Run.
   Lalu tempel dan jalankan juga `supabase/migrations/0002_perpustakaan.sql` (Tahap 2; aman diulang).
   (Kalau versi lama sudah pernah dijalankan: `alter table public.pengguna drop column absen_deua; alter table public.pengguna add column deua_user_id text unique;` lalu isi/ganti datanya, atau hapus tabel dan jalankan ulang karena masih kosong.)
3. Install Supabase CLI, lalu di folder `deua-music`:
   ```
   supabase login
   supabase link --project-ref KODE_PROYEK
   supabase secrets set MUSIK_RAHASIA="(rahasia dari langkah 1)" MUSIK_JWT_SECRET="(JWT Secret proyek)"
   supabase functions deploy deua-login --no-verify-jwt
   ```
   JWT Secret ada di Project Settings → API (bagian JWT Settings / legacy JWT secret).

### 3. Jamendo
Daftar di devportal.jamendo.com, buat aplikasi, salin **Client ID**. Audius tidak perlu kunci untuk memutar/mencari (cukup `app_name`).

### 4. Isi `web/js/config.js`
`SUPABASE_URL`, `SUPABASE_KEY` (anon/publishable key), `JAMENDO_CLIENT_ID`. `DEUA_URL` boleh kosong (hanya untuk tombol cadangan di layar masuk).

### 5. Hosting
Unggah isi folder `web/` ke hosting statis berHTTPS (GitHub Pages, Netlify, Cloudflare Pages, dll.). PWA butuh HTTPS.

### 6. Tombol di aplikasi Deua utama
Contoh lengkap (JavaScript) ada di `contoh-aplikasi-deua/buatUrlDeuaMusic.mjs`. Intinya:

```js
const url = await buatUrlDeuaMusic({ id: akun.id, nama: akun.nama }, MUSIK_RAHASIA, 'https://musik.contoh.id/');
window.open(url, '_blank');
```

Untuk aplikasi Android (Kotlin), pola yang sama (belum diuji, sesuaikan ke kode aplikasi):

```kotlin
import android.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject

fun urlDeuaMusic(userId: String, nama: String, rahasia: String, urlMusik: String): String {
    fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    val now = System.currentTimeMillis() / 1000
    val header = b64("""{"alg":"HS256","typ":"JWT"}""".toByteArray())
    val payload = b64(JSONObject().put("aud", "deua-music").put("iat", now).put("exp", now + 120)
        .put("user_id", userId).put("nama", nama).toString().toByteArray())
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(rahasia.toByteArray(), "HmacSHA256")) }
    val sig = b64(mac.doFinal("$header.$payload".toByteArray()))
    return urlMusik + "#token=" + java.net.URLEncoder.encode("$header.$payload.$sig", "UTF-8")
}
```

## Fitur Tahap 2

- **Playlist:** buat (judul + deskripsi), ubah, hapus; tambah lagu dari menu titik tiga di daftar lagu atau tombol `+` di pemutar penuh; hapus lagu dari playlist lewat menu lagu di dalam playlist. Batas 50 playlist per akun dan 500 lagu per playlist (ditegakkan database).
- **Perpustakaan:** tab Playlist, Disukai, dan Riwayat (60 lagu unik terakhir; database menyimpan 200 putaran terakhir per pengguna).
- **Antrean:** tombol Antrean di pemutar penuh membuka panel berisi lagu yang sedang diputar, "Diputar selanjutnya" (lagu yang kamu sisipkan), dan "Berikutnya". Ketuk lagu untuk melompat, ketuk X untuk menghapus tanpa memutus lagu yang berbunyi, "Kosongkan" untuk membersihkan sisa antrean. Menu lagu punya "Putar selanjutnya" dan "Tambah ke antrean".
- Aturan RLS dari 0001 sudah cukup; `0002` hanya menambah batas, urutan otomatis, dan indeks.
- Jamendo: alamat audio lagu dari playlist/Disukai/Riwayat diambil ulang dari API Jamendo saat diputar (tidak disimpan di database).

## Fitur Tahap 3: Impor playlist (Spotify, YouTube Music, CSV, teks)

Perpustakaan → tab Playlist → **Impor**. Lagu dicocokkan ke katalog Deua, Audius, dan Jamendo dengan urutan: kode ISRC, kemiripan judul + artis, lalu durasi. Hasil dibagi tiga: **Cocok otomatis**, **Mungkin cocok** (kamu pilih kandidat; default dilewati), **Tidak ditemukan**. Satu tombol menyimpan semuanya menjadi playlist baru.

### Pasang
1. Jalankan `supabase/migrations/0003_impor.sql` di SQL Editor.
2. Deploy fungsi: `supabase functions deploy deua-impor --no-verify-jwt` (fungsi `deua-login` ikut dideploy ulang karena berbagi `_shared/token.ts`).
3. Pasang kunci API (Supabase → Edge Functions → Secrets, atau CLI):

```
supabase secrets set YOUTUBE_API_KEY=...  JAMENDO_CLIENT_ID=...
supabase secrets set SPOTIFY_CLIENT_ID=...  SPOTIFY_CLIENT_SECRET=...      # opsional, lihat catatan Spotify
supabase secrets set AUDIUS_APP_NAME=DeuaMusic                              # opsional
```

`MUSIK_JWT_SECRET` sudah ada dari Tahap 1 (dipakai juga untuk memeriksa token pengguna).

| Variabel | Dari mana |
|---|---|
| `YOUTUBE_API_KEY` | Google Cloud Console → buat proyek → *APIs & Services* → aktifkan **YouTube Data API v3** → *Credentials* → *Create API key*. Batasi key ke API tersebut. Kuota gratis 10.000 unit/hari; impor satu playlist 100 lagu memakai sekitar 4 unit. |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | developer.spotify.com/dashboard → *Create app* → salin Client ID dan Client secret. |
| `JAMENDO_CLIENT_ID` | Sama dengan yang dipakai di `web/js/config.js`. |

### Catatan penting
- **Spotify membatasi akses.** Sejak perubahan API Spotify, daftar isi playlist lewat kunci aplikasi biasa umumnya ditolak (hanya playlist milik pemilik app yang terdaftar). Bila begitu, aplikasi menampilkan pesan dan mengarahkan ke tab **CSV**: ekspor playlist lewat exportify.net lalu unggah filenya (kolom judul, artis, durasi, ISRC terbaca otomatis). Tab **Tempel** juga bisa dipakai ("Artis - Judul" per baris).
- **YouTube tidak menyediakan ISRC**, jadi pencocokan hanya lewat judul + artis + durasi; hasilnya lebih sering masuk "Mungkin cocok".
- Mix otomatis YouTube (RD/UL/LM/WL) tidak didukung. Playlist maksimal 500 lagu; batas 10 impor per jam per pengguna.
- Fungsi memeriksa token pengguna sendiri, jadi `verify_jwt = false` (sudah ada di `config.toml`).

## Fitur Tahap 4: Audio Deua & kenyamanan pemutar

### Pasang
1. Jalankan `supabase/migrations/0004_unggah_audio.sql` di SQL Editor. Ini membuat bucket publik `audio` (maks 15 MB/file) dan `sampul` (maks 1 MB), aturan keamanan (hanya pemilik folder `<id pengguna>/` yang boleh menulis/menghapus), kolom `pengunggah_id` + `lisensi_dikonfirmasi`, dan batas 20 unggahan per akun.
2. Ganti isi folder `web/` dengan versi terbaru. Tidak ada variabel baru.

### Unggah lagu
Perpustakaan → tab **Unggahan** → **Unggah lagu**. Form meminta file audio, judul, artis, sampul (opsional, otomatis dipotong persegi dan dikecilkan ke 600 px), status hak cipta (karya sendiri / karya teman kelas / Creative Commons), dan **centang pernyataan**. Tombol baru aktif setelah semuanya terisi; pernyataan itu juga diperiksa oleh database (`lagu_unggah_deua`), jadi tidak bisa dilewati lewat API. Lagu langsung muncul di pencarian (chip **Deua**), bisa dimasukkan ke playlist, dan pemiliknya bisa menghapusnya (file ikut terhapus).

Catatan: file di bucket bersifat publik bagi yang tahu alamatnya (nama acak). Hapus lagu bila ada keluhan hak cipta. Penyimpanan gratis Supabase 1 GB; 20 lagu x 15 MB maksimal 300 MB per akun.

### Pemutar
- **Latar adaptif:** pemutar penuh mengambil warna dominan sampul (gradien lembut + sampul buram). Bila server gambar tidak mengizinkan pembacaan piksel (CORS), warna diturunkan dari judul + artis, jadi tetap berwarna dan stabil per lagu.
- **Preload:** lagu berikutnya dimuat di elemen audio cadangan sehingga pindah lagu hampir tanpa jeda. Ini bukan gapless murni (ada celah milidetik, dan lagu dengan jeda bawaan di rekamannya tetap berjeda).
- **Layar kunci / notifikasi:** Media Session menampilkan judul, artis, sampul, tombol putar/jeda/sebelum/berikut, dan bilah posisi.
- **Timer Tidur:** tombol Timer di pemutar penuh (5-60 menit atau setelah lagu ini selesai); volume mengecil pelan sekitar 4 detik lalu musik berhenti.

## Fitur Tahap 5: Berbagi playlist & mode offline

### Pasang
1. Jalankan `supabase/migrations/0005_berbagi_playlist.sql` di SQL Editor (setelah 0001-0004). Aturan RLS dasar untuk membaca playlist `publik = true` sudah ada sejak 0001; migrasi ini menambah dua fungsi: `info_playlist_publik` (nama pembuat tanpa membuka tabel `pengguna`) dan `salin_playlist` (salin ke akun sendiri dalam satu langkah, batas 50 playlist / 500 lagu tetap berlaku).
2. Ganti folder `web/` dengan versi terbaru.

### Berbagi
Halaman playlist → ikon **Bagikan**: playlist otomatis menjadi publik dan tautan `https://alamat-web/#playlist=ID` disalin. Orang lain yang sudah login melihat pratinjau (pembuat, daftar lagu, Putar Semua, **Simpan ke Koleksi Saya**). "Jadikan pribadi lagi" ada di lembar Bagikan. Pembuat tetap satu-satunya yang bisa mengubah playlist.

Bila penerima belum masuk, tautan disimpan sementara (24 jam) dan terbuka otomatis setelah ia masuk lewat Deua. Agar mulus, aplikasi Deua bisa membuka `https://alamat-web/#token=<token>&playlist=ID`; tanpa itu pengguna cukup membuka tautan lagi setelah masuk.

### Offline
- **Cangkang aplikasi:** `sw.js` membuka HTML/CSS/JS langsung dari cache (lalu memperbarui di latar belakang), jadi aplikasi terbuka tanpa sinyal. Perubahan file baru terlihat pada pembukaan **berikutnya**; naikkan `VERSI` di `sw.js` setiap rilis. Jika menambah berkas JS, daftarkan juga di `CANGKANG`.
- **Simpan offline:** menu titik tiga lagu → *Simpan offline*, atau ikon unduh di halaman playlist (dengan kemajuan dan tombol batal). Audio + sampul disimpan di IndexedDB, hanya sumber **Deua** dan **Jamendo** (Audius hanya streaming). Maksimal 150 lagu / 40 MB per lagu. Lagu tersimpan ditandai ikon centang dan diutamakan saat diputar (juga hemat kuota saat online).
- **Perpustakaan → tab Offline:** daftar lagu tersimpan, ukuran total, dan hapus satu/semua. Saat offline, aplikasi langsung membuka tab ini dan menampilkan banner. Jika sesi login sudah habis (12 jam) tetapi masih offline, aplikasi tetap bisa memutar lagu tersimpan.

Catatan: unduhan lewat peramban butuh server audio yang mengizinkan CORS. Supabase Storage mengizinkan; untuk Jamendo hal ini belum bisa saya pastikan, dan bila ditolak aplikasi menampilkan pesan "tidak mengizinkan unduhan". Data IndexedDB bisa dihapus peramban saat penyimpanan perangkat penuh (aplikasi meminta mode "persisten", tapi tidak dijamin).

## Tema visual "Obsidian" (Tahap 6)

Seluruh tampilan memakai tema gelap atmosferik: latar `#09090B`, kartu kaca `rgba(255,255,255,.04)` dengan garis tipis, font Plus Jakarta Sans (dimuat dari Google Fonts; bila gagal/offline otomatis memakai Inter atau font sistem). Hanya `web/styles.css` dan `index.html` yang berubah secara visual; `id`, `data-*`, dan logika JS tidak diubah.

- **Cahaya ambien:** warna dominan sampul lagu yang diputar menyalakan cahaya di latar seluruh aplikasi, pemutar penuh, dan kepala halaman playlist (variabel CSS `--w1`/`--w2`/`--amb1`/`--amb2`).
- **Navigasi kaca + mini-player kapsul:** `backdrop-filter: blur(20px)`; mini-player melayang tepat di atas navigasi.
- **Daftar lagu:** jarak lega, thumbnail membulat, sorotan saat disentuh, dan ikon equalizer animasi pada lagu aktif (bergerak hanya saat musik berbunyi; dimatikan bila pengguna memilih "kurangi gerakan").
- **Detail playlist:** sampul besar di tengah dengan bayangan lembut, tombol Putar (kapsul putih) dan Acak sejajar, lalu ikon bagikan/unduh/edit/hapus dalam satu baris.

Jika ingin tanpa permintaan ke Google Fonts, hapus tiga baris `<link>` font di `index.html` atau simpan fontnya sendiri di folder `web/`.

## Catatan lisensi
Musik hanya dari Audius, Jamendo (Creative Commons), dan nanti file Deua milik sendiri/teman kelas/berlisensi bebas. Spotify dan YouTube Music hanya dipakai sebagai sumber daftar lagu (Tahap 3), bukan sumber audio.

## Skema database (migrasi 0001–0007)

Jalankan berurutan di Supabase (SQL Editor, atau lewat connector Supabase):

| File | Isi |
|---|---|
| 0001_fondasi | pengguna, katalog, playlist, suka, riwayat + RLS |
| 0002_perpustakaan | batas playlist/lagu, urutan otomatis, indeks |
| 0003_impor | impor_job, impor_baris (impor Spotify/YouTube/CSV/teks) |
| 0004_unggah_audio | bucket `audio`/`sampul`, kebijakan unggah, batas 20 lagu |
| 0005_berbagi_playlist | RPC `info_playlist_publik`, `salin_playlist` |
| 0006_lirik | kolom `lagu.lirik_lrc` (format LRC, maks 20.000 karakter); pengunggah boleh mengubahnya |
| 0007_perketat | `search_path` tetap pada `batasi_unggahan` |

Catatan: 0006 baru menyiapkan kolom. Tampilan lirik sinkron di pemutar belum dibuat.

## Lirik sinkron (Tahap 7)

Tombol **Lirik** di pemutar penuh mengganti sampul dengan lirik yang menyala dan menggulir otomatis mengikuti lagu; ketuk baris mana pun untuk melompat ke detik itu.

- Sumber lirik, berurutan: kolom `lagu.lirik_lrc` (diisi pengunggah) → cache lokal di perangkat → [LRCLIB](https://lrclib.net) (gratis, tanpa kunci; `GET /api/get`, lalu `/api/search` bila kosong). Hasil dan status "tidak ada" (3 hari) disimpan di `localStorage` (maks 120 lagu); galat jaringan tidak disimpan.
- Format LRC (`[mm:ss.xx] baris`) tampil menyala; teks biasa tampil statis dengan label "tidak tersinkron".
- Form **Unggah lagu** punya kolom lirik opsional (tempel teks atau pilih file `.lrc`/`.txt`, maks 20.000 karakter).
- Kode: `web/js/lirik.js` (parser, klien LRCLIB, cache) dan bagian "lirik" di `web/js/app.js`.
- Belum ada layar untuk mengubah lirik lagu yang sudah diunggah (kebijakan database 0006 sudah mengizinkannya).
