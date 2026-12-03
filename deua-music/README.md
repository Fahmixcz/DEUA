# Deua Music

Aplikasi musik (PWA) tanpa iklan untuk kelas DEUA. Login memakai akun Deua, musik dari Audius dan Jamendo (Tahap 1).

```
deua-music/
├─ web/                      PWA statis (tanpa build) → di-hosting di mana saja
│  ├─ index.html, styles.css, sw.js, manifest.webmanifest, icons/
│  └─ js/ config.js · auth.js · db.js · sumber.js · player.js · app.js
└─ supabase/
   ├─ migrations/0001_fondasi.sql     tabel + aturan keamanan (RLS)
   ├─ functions/deua-login/index.ts   tukar token Deua → token Supabase
   └─ config.toml
```

## Cara kerja login

1. Aplikasi Deua membuka `https://ALAMAT-MUSIK/#t=TOKEN_SESI_DEUA` (token di bagian `#`, tidak dikirim ke server).
2. Deua Music menghapus token dari alamat, lalu memanggil fungsi `deua-login`.
3. `deua-login` bertanya ke Apps Script (`Code.gs` → `musikVerifikasi_`) siapa pemilik token, mencatat pengguna di tabel `pengguna`, lalu menerbitkan token Supabase 12 jam.
4. Semua akses database memakai token itu; RLS memastikan tiap orang hanya melihat suka/riwayat/playlist miliknya.

## Pemasangan (sekali saja)

### 1. Apps Script (Deua utama)
- Ganti `Code.gs` dengan versi terbaru (ada fungsi `musikVerifikasi_`), lalu deploy ulang di deployment yang sama.
- Project Settings → Script Properties → tambah `MUSIK_RAHASIA` = teks acak panjang (≥ 32 karakter). Simpan teks ini.

### 2. Supabase
1. Buat proyek di supabase.com (paket gratis).
2. SQL Editor → tempel isi `supabase/migrations/0001_fondasi.sql` → Run.
3. Install Supabase CLI, lalu di folder `deua-music`:
   ```
   supabase login
   supabase link --project-ref KODE_PROYEK
   supabase secrets set DEUA_URL="https://script.google.com/macros/s/XXXX/exec" DEUA_RAHASIA="(teks MUSIK_RAHASIA)" MUSIK_JWT_SECRET="(JWT Secret proyek)"
   supabase functions deploy deua-login --no-verify-jwt
   ```
   JWT Secret ada di Project Settings → API (bagian JWT Settings / legacy JWT secret).

### 3. Jamendo
Daftar di devportal.jamendo.com, buat aplikasi, salin **Client ID**. Audius tidak perlu kunci untuk memutar/mencari (cukup `app_name`).

### 4. Isi `web/js/config.js`
`SUPABASE_URL`, `SUPABASE_KEY` (anon/publishable key), `JAMENDO_CLIENT_ID`, `DEUA_URL` (alamat web app Deua).

### 5. Hosting
Unggah isi folder `web/` ke hosting statis berHTTPS (GitHub Pages, Netlify, Cloudflare Pages, atau Supabase Storage publik). PWA butuh HTTPS.

### 6. Tombol di aplikasi Deua
Buka Deua Music lewat: `window.open('https://ALAMAT-MUSIK/#t=' + encodeURIComponent(TOKEN_SESI))`.
(Tombol ini belum dipasang di `Index.html`; ditambahkan di langkah berikutnya.)

## Catatan lisensi
Musik hanya dari Audius, Jamendo (Creative Commons), dan nanti file Deua milik sendiri/teman kelas/berlisensi bebas. Spotify dan YouTube Music hanya dipakai sebagai sumber daftar lagu (Tahap 3), bukan sumber audio.
