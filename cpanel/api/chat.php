<?php
/**
 * Endpoint Chat DEUA (POST JSON: {token, aksi, ...}), polling pendek ala WhatsApp.
 * Aksi: kamar, tarik, kirim, baca, ketik, hapus.
 * Login diverifikasi ke Apps Script (lib.php: masuk()). Hanya siswa kelas; chat tidak pernah muncul di halaman publik.
 */
declare(strict_types=1);
require __DIR__ . '/lib.php';

$b = mulai();
$u = masuk($b);
$aksi = (string)($b['aksi'] ?? '');
$lim = cfg()['batas'];
$sekarang = time();

const KATA_KASAR = ['anjing','anjir','anjay','anying','babi','bangsat','bgst','kontol','kntl','memek','jembut','ngentot','entot','tolol','goblok','goblog','gblk',
  'idiot','bego','bodoh','koplok','tai','taik','asu','kampret','brengsek','bajingan','keparat','setan','iblis','jancok','jancuk','perek','lonte','pelacur',
  'jablay','sundala','pukimak','pantek','kimak','pepek','bokep','porno','colmek','coli','sange','horny','sinting','fuck','shit','bitch','asshole','bastard','slut','whore'];

function sensor(string $t): string {
  foreach (KATA_KASAR as $k) {
    $pola = '/(?<![\p{L}\p{N}])' . implode('[\s._-]*', array_map(fn($c) => preg_quote($c, '/'), mb_str_split($k))) . '(?![\p{L}\p{N}])/iu';
    $t = preg_replace_callback($pola, fn($m) => str_repeat('*', mb_strlen($m[0])), $t) ?? $t;
  }
  return $t;
}

/** Kamar yang boleh diakses: 'kelas' atau 'p_<absen lawan>'. Mengembalikan ['id','jenis','lawan']. */
function kamar(string $kode, int $saya): array {
  if ($kode === 'kelas') {
    $id = (int)db()->query("SELECT id FROM chat_kamar WHERE kunci = 'kelas'")->fetchColumn();
    if (!$id) keluar(['ok' => false, 'pesan' => 'Kamar belum siap. Jalankan schema.sql.'], 500);
    return ['id' => $id, 'jenis' => 'kelas', 'lawan' => 0];
  }
  if (!preg_match('/^p_(\d{1,3})$/', $kode, $m)) keluar(['ok' => false, 'pesan' => 'Kamar tidak valid.'], 400);
  $lawan = (int)$m[1];
  if ($lawan === $saya || $lawan < 1) keluar(['ok' => false, 'pesan' => 'Kamar tidak valid.'], 400);
  $ada = false;
  foreach (daftarSiswa() as $s) { if ($s['absen'] === $lawan) { $ada = true; break; } }
  if (!$ada) keluar(['ok' => false, 'pesan' => 'Teman tidak ditemukan.'], 404);
  $kunci = 'p_' . min($saya, $lawan) . '_' . max($saya, $lawan);
  db()->prepare("INSERT IGNORE INTO chat_kamar (kunci, jenis) VALUES (?, 'pribadi')")->execute([$kunci]);
  $q = db()->prepare('SELECT id FROM chat_kamar WHERE kunci = ?'); $q->execute([$kunci]);
  return ['id' => (int)$q->fetchColumn(), 'jenis' => 'pribadi', 'lawan' => $lawan];
}

function bentukPesan(array $r): array {
  return ['id' => (int)$r['id'], 'dari' => (int)$r['pengirim'], 'isi' => $r['dihapus'] ? '' : $r['isi'], 'dihapus' => (bool)$r['dihapus'],
          'balas' => $r['balas_ke'] !== null ? (int)$r['balas_ke'] : null, 'waktu' => (int)$r['dibuat']];
}

// presensi: setiap permintaan menandai siswa ini sedang aktif
db()->prepare('INSERT INTO chat_status (absen, terlihat) VALUES (?, ?) ON DUPLICATE KEY UPDATE terlihat = VALUES(terlihat)')->execute([$u['absen'], $sekarang]);

if ($aksi === 'kamar') {
  $siswa = daftarSiswa();
  $nama = [];
  foreach ($siswa as $s) $nama[$s['absen']] = $s['nama'];
  // belum dibaca & pesan terakhir untuk kamar kelas dan semua kamar pribadi milik saya
  $s = db()->prepare("SELECT k.id, k.kunci, k.jenis,
      (SELECT COUNT(*) FROM chat_pesan p WHERE p.kamar_id = k.id AND p.pengirim <> :a1 AND p.dihapus = 0
         AND p.id > COALESCE((SELECT terakhir FROM chat_baca b WHERE b.kamar_id = k.id AND b.absen = :a2), 0)) AS belum,
      (SELECT MAX(id) FROM chat_pesan p WHERE p.kamar_id = k.id) AS terakhirId
    FROM chat_kamar k
    WHERE k.jenis = 'kelas' OR k.kunci LIKE :l1 OR k.kunci LIKE :l2");
  $s->execute([':a1' => $u['absen'], ':a2' => $u['absen'], ':l1' => 'p\_' . $u['absen'] . '\_%', ':l2' => 'p\_%\_' . $u['absen']]);
  $daftar = [];
  foreach ($s->fetchAll() as $r) {
    $lawan = 0; $kode = 'kelas'; $judul = 'Kelas DEUA';
    if ($r['jenis'] === 'pribadi') {
      [, $x, $y] = explode('_', $r['kunci']);
      $lawan = ((int)$x === $u['absen']) ? (int)$y : (int)$x;
      $kode = 'p_' . $lawan; $judul = $nama[$lawan] ?? 'Teman';
    }
    $akhir = null;
    if ($r['terakhirId']) {
      $q = db()->prepare('SELECT id, pengirim, isi, dibuat, dihapus, balas_ke FROM chat_pesan WHERE id = ?'); $q->execute([(int)$r['terakhirId']]);
      if ($p = $q->fetch()) $akhir = ['isi' => $p['dihapus'] ? 'Pesan ini dihapus' : mb_substr($p['isi'], 0, 80), 'dari' => (int)$p['pengirim'], 'waktu' => (int)$p['dibuat']];
    }
    $daftar[] = ['kamar' => $kode, 'judul' => $judul, 'jenis' => $r['jenis'], 'lawan' => $lawan, 'belum' => min(99, (int)$r['belum']), 'terakhir' => $akhir];
  }
  usort($daftar, fn($a, $b2) => ($b2['terakhir']['waktu'] ?? 0) <=> ($a['terakhir']['waktu'] ?? 0));
  $online = db()->prepare('SELECT absen FROM chat_status WHERE terlihat > ?'); $online->execute([$sekarang - 45]);
  keluar(['ok' => true, 'saya' => $u['absen'], 'kamar' => $daftar, 'siswa' => $siswa, 'online' => array_map('intval', $online->fetchAll(PDO::FETCH_COLUMN))]);
}

if ($aksi === 'tarik') {
  $k = kamar((string)($b['kamar'] ?? ''), $u['absen']);
  $setelah = max(0, (int)($b['setelah'] ?? 0));
  if ($setelah === 0) {
    $s = db()->prepare('SELECT * FROM (SELECT id, pengirim, isi, balas_ke, dibuat, dihapus FROM chat_pesan WHERE kamar_id = ? ORDER BY id DESC LIMIT 50) t ORDER BY id ASC');
    $s->execute([$k['id']]);
  } else {
    $s = db()->prepare('SELECT id, pengirim, isi, balas_ke, dibuat, dihapus FROM chat_pesan WHERE kamar_id = ? AND id > ? ORDER BY id ASC LIMIT 100');
    $s->execute([$k['id'], $setelah]);
  }
  $pesan = array_map('bentukPesan', $s->fetchAll());
  // pesan yang berubah (dihapus) sejak tarikan terakhir: kirim ulang id dihapus dari 50 terakhir
  $hapus = [];
  if ($setelah > 0) {
    $h = db()->prepare('SELECT id FROM chat_pesan WHERE kamar_id = ? AND dihapus = 1 AND id <= ? AND id > ?');
    $h->execute([$k['id'], $setelah, $setelah - 60]);
    $hapus = array_map('intval', $h->fetchAll(PDO::FETCH_COLUMN));
  }
  // yang mengetik
  $t = db()->prepare('SELECT absen FROM chat_status WHERE ketik_kamar = ? AND ketik_hingga > ? AND absen <> ?');
  $t->execute([$k['id'], $sekarang, $u['absen']]);
  $mengetik = array_map('intval', $t->fetchAll(PDO::FETCH_COLUMN));
  // status baca lawan (hanya chat pribadi) + online
  $dibaca = 0; $online = false;
  if ($k['jenis'] === 'pribadi') {
    $q = db()->prepare('SELECT terakhir FROM chat_baca WHERE kamar_id = ? AND absen = ?'); $q->execute([$k['id'], $k['lawan']]);
    $dibaca = (int)$q->fetchColumn();
    $o = db()->prepare('SELECT 1 FROM chat_status WHERE absen = ? AND terlihat > ?'); $o->execute([$k['lawan'], $sekarang - 45]);
    $online = (bool)$o->fetchColumn();
  } else {
    $o = db()->prepare('SELECT COUNT(*) FROM chat_status WHERE terlihat > ?'); $o->execute([$sekarang - 45]);
    $online = (int)$o->fetchColumn();
  }
  // ringkas belum dibaca di kamar lain (untuk lencana)
  $jeda = ($pesan || $mengetik) ? 1800 : 3500;
  keluar(['ok' => true, 'pesan' => $pesan, 'dihapus' => $hapus, 'mengetik' => $mengetik, 'dibaca' => $dibaca, 'online' => $online, 'jeda' => $jeda]);
}

if ($aksi === 'kirim') {
  if (!laju('chat_u' . $u['absen'], (int)$lim['chat_kirim_per_menit'], 60)) keluar(['ok' => false, 'pesan' => 'Pelan-pelan ya, kamu mengirim terlalu cepat.'], 429);
  $k = kamar((string)($b['kamar'] ?? ''), $u['absen']);
  $isi = potong((string)($b['isi'] ?? ''), 1000);
  if ($isi === '') keluar(['ok' => false, 'pesan' => 'Pesan kosong.'], 400);
  $isi = sensor($isi);
  $balas = isset($b['balas']) ? (int)$b['balas'] : null;
  if ($balas) {
    $c = db()->prepare('SELECT 1 FROM chat_pesan WHERE id = ? AND kamar_id = ?'); $c->execute([$balas, $k['id']]);
    if (!$c->fetchColumn()) $balas = null;
  } else { $balas = null; }
  db()->prepare('INSERT INTO chat_pesan (kamar_id, pengirim, isi, balas_ke, dibuat) VALUES (?, ?, ?, ?, ?)')->execute([$k['id'], $u['absen'], $isi, $balas, $sekarang]);
  $id = (int)db()->lastInsertId();
  db()->prepare('INSERT INTO chat_baca (kamar_id, absen, terakhir) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE terakhir = GREATEST(terakhir, VALUES(terakhir))')->execute([$k['id'], $u['absen'], $id]);
  db()->prepare('UPDATE chat_status SET ketik_hingga = 0 WHERE absen = ?')->execute([$u['absen']]);
  keluar(['ok' => true, 'pesan' => ['id' => $id, 'dari' => $u['absen'], 'isi' => $isi, 'dihapus' => false, 'balas' => $balas, 'waktu' => $sekarang]]);
}

if ($aksi === 'baca') {
  $k = kamar((string)($b['kamar'] ?? ''), $u['absen']);
  $sampai = max(0, (int)($b['sampai'] ?? 0));
  db()->prepare('INSERT INTO chat_baca (kamar_id, absen, terakhir) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE terakhir = GREATEST(terakhir, VALUES(terakhir))')->execute([$k['id'], $u['absen'], $sampai]);
  keluar(['ok' => true]);
}

if ($aksi === 'ketik') {
  if (!laju('ketik_u' . $u['absen'], 40, 60)) keluar(['ok' => true]);
  $k = kamar((string)($b['kamar'] ?? ''), $u['absen']);
  db()->prepare('UPDATE chat_status SET ketik_kamar = ?, ketik_hingga = ? WHERE absen = ?')->execute([$k['id'], $sekarang + 5, $u['absen']]);
  keluar(['ok' => true]);
}

if ($aksi === 'hapus') {
  $id = (int)($b['id'] ?? 0);
  $s = db()->prepare('SELECT pengirim FROM chat_pesan WHERE id = ?'); $s->execute([$id]);
  $pengirim = $s->fetchColumn();
  if ($pengirim === false) keluar(['ok' => true]);
  if ((int)$pengirim !== $u['absen']) {
    // Pengurus hanya boleh memoderasi kamar kelas, tidak chat pribadi orang lain.
    $kk = db()->prepare('SELECT k.jenis FROM chat_pesan p JOIN chat_kamar k ON k.id = p.kamar_id WHERE p.id = ?'); $kk->execute([$id]);
    if (!$u['kelola'] || $kk->fetchColumn() !== 'kelas') keluar(['ok' => false, 'pesan' => 'Kamu hanya bisa menghapus pesanmu sendiri.'], 403);
  }
  db()->prepare("UPDATE chat_pesan SET dihapus = 1, isi = '' WHERE id = ?")->execute([$id]);
  keluar(['ok' => true]);
}

keluar(['ok' => false, 'pesan' => 'Aksi tidak dikenal.'], 400);
