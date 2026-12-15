<?php
/** Pustaka bersama untuk musik.php dan chat.php. Tidak boleh dibuka langsung (diblokir .htaccess). */
declare(strict_types=1);

function cfg(): array {
  static $c = null;
  if ($c !== null) return $c;
  $kandidat = [dirname(__DIR__, 2) . '/deua-config/config.php', __DIR__ . '/config.php'];
  foreach ($kandidat as $f) { if (is_file($f)) { $c = require $f; return $c; } }
  keluar(['ok' => false, 'pesan' => 'Konfigurasi server belum dipasang.'], 500);
}

function keluar(array $data, int $kode = 200): void {
  http_response_code($kode);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  header('X-Content-Type-Options: nosniff');
  echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

function cors(): void {
  $asal = $_SERVER['HTTP_ORIGIN'] ?? '';
  $ok = false;
  if ($asal !== '') {
    foreach (cfg()['origins'] as $o) {
      if ($o !== '' && $o[0] === '#') { if (preg_match($o, $asal)) { $ok = true; break; } }
      elseif (strcasecmp($o, $asal) === 0) { $ok = true; break; }
    }
  }
  if ($ok) {
    header('Access-Control-Allow-Origin: ' . $asal);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Max-Age: 600');
  }
  if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code($ok ? 204 : 403); exit; }
  if (!$ok && $asal !== '') keluar(['ok' => false, 'pesan' => 'Asal tidak diizinkan.'], 403);
}

function db(): PDO {
  static $p = null;
  if ($p) return $p;
  $d = cfg()['db'];
  try {
    $p = new PDO('mysql:host=' . $d['host'] . ';dbname=' . $d['nama'] . ';charset=utf8mb4', $d['user'], $d['sandi'], [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
      PDO::ATTR_EMULATE_PREPARES => false,
    ]);
  } catch (Throwable $e) {
    keluar(['ok' => false, 'pesan' => 'Database tidak dapat dihubungi.'], 500);
  }
  return $p;
}

/** Awal setiap endpoint: CORS, hanya POST, baca JSON. Mengembalikan isi permintaan. */
function mulai(): array {
  cors();
  if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') keluar(['ok' => false, 'pesan' => 'Gunakan POST.'], 405);
  $mentah = file_get_contents('php://input', false, null, 0, 20000) ?: '';
  $b = json_decode($mentah, true);
  if (!is_array($b)) keluar(['ok' => false, 'pesan' => 'Permintaan tidak valid.'], 400);
  return $b;
}

function http_get(string $url, int $detik = 8): ?array {
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 4,
    CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => $detik, CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_USERAGENT => 'DEUA-Server/1.0', CURLOPT_MAXFILESIZE => 2000000,
  ]);
  $isi = curl_exec($ch);
  $kode = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  curl_close($ch);
  if ($isi === false) return null;
  $j = json_decode((string)$isi, true);
  return ['kode' => $kode, 'json' => is_array($j) ? $j : null];
}

/** Pembatas laju. true = boleh, false = melewati batas. */
function laju(string $kunci, int $maks, int $detik): bool {
  $jendela = intdiv(time(), $detik);
  $s = db()->prepare('INSERT INTO batas (kunci, jendela, n) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1');
  $s->execute([$kunci, $jendela]);
  $q = db()->prepare('SELECT n FROM batas WHERE kunci = ? AND jendela = ?');
  $q->execute([$kunci, $jendela]);
  $n = (int)$q->fetchColumn();
  if (random_int(1, 200) === 1) db()->exec('DELETE FROM batas WHERE jendela < ' . (intdiv(time(), 60) - 2880) . ' AND jendela < 1000000000');
  return $n <= $maks;
}

/** Hitungan harian tanpa menambah (untuk memeriksa kuota). */
function hitungan(string $kunci, int $detik): int {
  $q = db()->prepare('SELECT n FROM batas WHERE kunci = ? AND jendela = ?');
  $q->execute([$kunci, intdiv(time(), $detik)]);
  return (int)$q->fetchColumn();
}

/**
 * Verifikasi token sesi siswa ke Apps Script (hasilnya disimpan 2 menit sebagai sidik SHA-256).
 * Mengembalikan ['absen'=>int,'nama'=>string,'kelola'=>bool].
 */
function masuk(array $b): array {
  $token = (string)($b['token'] ?? '');
  if (strlen($token) < 16 || strlen($token) > 200) keluar(['ok' => false, 'kedaluwarsa' => true, 'pesan' => 'Silakan login lagi.'], 401);
  $h = hash('sha256', $token);
  $q = db()->prepare('SELECT absen, nama, kelola FROM sesi_cache WHERE token_hash = ? AND kadaluarsa > ?');
  $q->execute([$h, time()]);
  if ($r = $q->fetch()) return ['absen' => (int)$r['absen'], 'nama' => $r['nama'], 'kelola' => (bool)$r['kelola']];

  // Lindungi Apps Script: maksimal 30 verifikasi baru per menit untuk seluruh server
  if (!laju('gas_sesi', 30, 60)) keluar(['ok' => false, 'pesan' => 'Server sibuk, coba lagi sebentar.'], 429);
  $c = cfg();
  $res = http_get($c['gas_url'] . '?' . http_build_query(['api' => 1, 'aksi' => 'sesi', 'kunci' => $c['gas_kunci'], 'token' => $token]), 12);
  $d = $res['json']['data'] ?? null;
  if (!$res || empty($res['json']['ok']) || !is_array($d) || empty($d['absen'])) {
    // Bedakan masalah pemasangan (bukan salah pengguna) dari sesi yang memang habis; kode ini tidak membuka rahasia apa pun.
    if (!$res) keluar(['ok' => false, 'kode' => 'GAS_TAK_TERJANGKAU', 'pesan' => 'Server tidak bisa menghubungi Apps Script. Periksa gas_url di config.php (harus URL /exec).'], 502);
    if (!is_array($res['json'])) keluar(['ok' => false, 'kode' => 'GAS_BUKAN_JSON', 'pesan' => 'Apps Script tidak membalas JSON (HTTP ' . ($res['kode'] ?? 0) . '). Pastikan Web App di-deploy: jalankan sebagai Saya, akses Siapa saja, dan gas_url benar.'], 502);
    $kodeGas = (string)($res['json']['error']['kode'] ?? '');
    if ($kodeGas === 'AKSI_TIDAK_ADA') keluar(['ok' => false, 'kode' => 'GAS_LAMA', 'pesan' => 'Api.gs di Apps Script belum versi terbaru. Tempel Api.gs baru lalu Deploy > Kelola deployment > Edit > Versi baru.'], 502);
    if ($kodeGas === 'DITOLAK') keluar(['ok' => false, 'kode' => 'KUNCI_BEDA', 'pesan' => 'gas_kunci di config.php tidak sama dengan CPANEL_KUNCI di Apps Script.'], 502);
    keluar(['ok' => false, 'kode' => 'SESI', 'kedaluwarsa' => true, 'pesan' => 'Sesi tidak valid atau sudah habis. Silakan login lagi.'], 401);
  }
  $absen = (int)$d['absen'];
  $nama = mb_substr((string)$d['nama'], 0, 80);
  $kelola = !empty($d['kelola']) ? 1 : 0;
  db()->prepare('REPLACE INTO sesi_cache (token_hash, absen, nama, kelola, kadaluarsa) VALUES (?, ?, ?, ?, ?)')
    ->execute([$h, $absen, $nama, $kelola, time() + 120]);
  if (random_int(1, 50) === 1) db()->exec('DELETE FROM sesi_cache WHERE kadaluarsa < ' . (time() - 3600));
  return ['absen' => $absen, 'nama' => $nama, 'kelola' => (bool)$kelola];
}

/** Daftar nama siswa (untuk chat pribadi). Disegarkan dari Apps Script tiap 10 menit. */
function daftarSiswa(): array {
  $q = db()->query('SELECT absen, nama, diperbarui FROM siswa_cache ORDER BY absen');
  $baris = $q->fetchAll();
  $segar = $baris && (time() - (int)max(array_column($baris, 'diperbarui'))) < 600;
  if (!$segar && laju('gas_siswa', 6, 60)) {
    $c = cfg();
    $res = http_get($c['gas_url'] . '?' . http_build_query(['api' => 1, 'aksi' => 'siswa', 'kunci' => $c['gas_kunci']]), 12);
    $d = $res['json']['data'] ?? null;
    if (is_array($d) && count($d) > 0) {
      $ins = db()->prepare('REPLACE INTO siswa_cache (absen, nama, diperbarui) VALUES (?, ?, ?)');
      foreach ($d as $s) {
        if (isset($s['absen'], $s['nama']) && (int)$s['absen'] >= 1 && (int)$s['absen'] <= 255) $ins->execute([(int)$s['absen'], mb_substr((string)$s['nama'], 0, 80), time()]);
      }
      $baris = db()->query('SELECT absen, nama FROM siswa_cache ORDER BY absen')->fetchAll();
    }
  }
  return array_map(fn($r) => ['absen' => (int)$r['absen'], 'nama' => $r['nama']], $baris);
}

function potong(string $s, int $maks): string {
  $s = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '');
  return mb_substr($s, 0, $maks);
}
