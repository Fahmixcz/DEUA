<?php
/**
 * SALIN file ini menjadi config.php, isi nilainya, lalu SIMPAN DI LUAR public_html:
 *     /home/NAMA_CPANEL/deua-config/config.php        (paling aman)
 * (jika tidak ada, lib.php mencari config.php di folder api/ ini; .htaccess memblokir aksesnya)
 * JANGAN commit config.php ke GitHub. Repo ini publik.
 */
return [
  'db' => [
    'host' => 'localhost',
    'nama' => 'cpuser_deua',
    'user' => 'cpuser_deua',
    'sandi' => 'GANTI_SANDI_DATABASE',
  ],
  // URL Web App Apps Script (yang berakhiran /exec) dan kunci bersama (dibuat oleh aturKunciCpanel() di Apps Script)
  'gas_url'   => 'https://script.google.com/macros/s/GANTI/exec',
  'gas_kunci' => 'GANTI_KUNCI_DARI_APPS_SCRIPT',

  // YouTube Data API v3. Hanya ada di sini (server). Tidak pernah dikirim ke browser.
  // Boleh dikosongkan / dibiarkan 'GANTI...': pencarian otomatis memakai Deezer (tanpa akun Google).
  'youtube_key' => 'GANTI_API_KEY_YOUTUBE',
  'deezer_playlist_hits' => 0,   // opsional: ID playlist Deezer untuk tangga lagu (0 = cari otomatis 'Top Indonesia', cadangan: tangga global)

  // Asal halaman yang boleh memanggil API ini (CORS). Awalan '#' = regex.
  'origins' => [
    'https://deua.my.id',
    'https://script.google.com',
    '#^https://[a-z0-9\-]+\.googleusercontent\.com$#',
  ],

  'batas' => [
    'cari_per_menit'     => 5,    // pencarian musik per siswa per menit
    'cari_api_per_hari'  => 80,   // panggilan ke YouTube per hari (1 pencarian = 101 unit; kuota gratis 10.000)
    'link_per_menit'     => 10,
    'tambah_per_menit'   => 6,
    'chat_kirim_per_menit' => 20,
    'maks_lagu'          => 300,
  ],
  'cache_cari_detik' => 86400,    // hasil pencarian disimpan 24 jam
];
