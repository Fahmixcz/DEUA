<?php
/**
 * Endpoint Musik DEUA (POST JSON: {token, aksi, ...}).
 * Aksi: cari, tren, link, tambah, daftar, suara, hapus.
 * Tidak ada unduhan/konversi: lagu hanya diputar lewat pemutar resmi YouTube / SoundCloud / Spotify di browser.
 * API Key YouTube hanya dibaca di sini (config.php) dan tidak pernah dikirim ke browser.
 */
declare(strict_types=1);
require __DIR__ . '/lib.php';

$b = mulai();
$u = masuk($b);
$aksi = (string)($b['aksi'] ?? '');
$c = cfg();
$lim = $c['batas'];

// ---------- util ----------
function durasiDetik(string $iso): int {
  if (!preg_match('/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/', $iso, $m)) return 0;
  return ((int)($m[1] ?? 0)) * 86400 + ((int)($m[2] ?? 0)) * 3600 + ((int)($m[3] ?? 0)) * 60 + (int)($m[4] ?? 0);
}

function sampulAman(string $u): string {
  $p = parse_url($u);
  if (!$p || ($p['scheme'] ?? '') !== 'https') return '';
  $host = strtolower($p['host'] ?? '');
  foreach (['i.ytimg.com', 'img.youtube.com', 'i1.sndcdn.com', 'i.scdn.co', 'mosaic.scdn.co', 'image-cdn-ak.spotifycdn.com', 'image-cdn-fa.spotifycdn.com'] as $ok) {
    if ($host === $ok) return mb_substr($u, 0, 300);
  }
  if (preg_match('/^i\d*\.sndcdn\.com$/', $host)) return mb_substr($u, 0, 300);
  if (preg_match('/^(cdn|cdnt|e-cdns)-images\.dzcdn\.net$/', $host)) return mb_substr($u, 0, 300);
  return '';
}

/** Kenali link -> ['sumber','kode'] atau null. */
function kenaliLink(string $url): ?array {
  $url = trim($url);
  if (!preg_match('#^https?://#i', $url)) $url = 'https://' . $url;
  $p = parse_url($url);
  if (!$p || empty($p['host'])) return null;
  $host = strtolower(preg_replace('/^(www\.|m\.|music\.)/', '', $p['host']));
  $path = $p['path'] ?? '';
  parse_str($p['query'] ?? '', $q);
  if ($host === 'youtu.be' && preg_match('#^/([A-Za-z0-9_-]{11})#', $path, $m)) return ['youtube', $m[1]];
  if ($host === 'youtube.com') {
    if (($path === '/watch') && isset($q['v']) && preg_match('/^[A-Za-z0-9_-]{11}$/', (string)$q['v'])) return ['youtube', (string)$q['v']];
    if (preg_match('#^/(shorts|embed|live)/([A-Za-z0-9_-]{11})#', $path, $m)) return ['youtube', $m[2]];
  }
  if ($host === 'soundcloud.com' && preg_match('#^/([A-Za-z0-9_-]+)/(?!sets/|likes|reposts|followers|following|tracks$)([A-Za-z0-9_-]+)/?$#', $path, $m)) {
    return ['soundcloud', 'https://soundcloud.com/' . $m[1] . '/' . $m[2]];
  }
  if ($host === 'deezer.com' && preg_match('#/track/(\d{1,12})#', $path, $m)) return ['deezer', $m[1]];
  if ($host === 'open.spotify.com') {
    $path = preg_replace('#^/intl-[a-z]{2,5}/#', '/', $path);
    if (preg_match('#^/(track|album|playlist|episode)/([A-Za-z0-9]{22})#', $path, $m)) return ['spotify', $m[1] . '/' . $m[2]];
  }
  return null;
}

/** Ambil judul/artis/sampul lewat oEmbed publik (tanpa kunci, tidak memakai kuota YouTube API). */
function barisDeezer(array $t, array $label = []): ?array {
  if (empty($t['id']) || empty($t['title'])) return null;
  return ['sumber' => 'deezer', 'kode' => (string)(int)$t['id'], 'judul' => potong((string)$t['title'], 160), 'artis' => potong((string)($t['artist']['name'] ?? ''), 120),
          'sampul' => sampulAman((string)($t['album']['cover_medium'] ?? '')), 'detik' => (int)($t['duration'] ?? 0), 'label' => $label];
}

/** Pencarian & tangga lagu Deezer: API publik tanpa akun/kunci. Diputar lewat widget resmi Deezer. */
function cariDeezer(string $q): array {
  $r = http_get('https://api.deezer.com/search?limit=20&q=' . rawurlencode($q));
  if (!$r || ($r['kode'] ?? 0) !== 200 || !isset($r['json']['data'])) throw new RuntimeException('DEEZER');
  $out = [];
  foreach ($r['json']['data'] as $t) { if (($t['type'] ?? '') === 'track' && ($x = barisDeezer($t))) $out[] = $x; }
  return $out;
}

function laguTerkini(): array {
  $c = cfg();
  $id = (int)($c['deezer_playlist_hits'] ?? 0);
  if (!$id) {   // cari playlist tangga lagu Indonesia milik Deezer; kalau tidak ada, pakai tangga global
    $r = http_get('https://api.deezer.com/search/playlist?limit=10&q=' . rawurlencode('Top Indonesia'));
    foreach (($r['json']['data'] ?? []) as $pl) {
      if ((int)($pl['nb_tracks'] ?? 0) >= 20 && stripos((string)($pl['user']['name'] ?? ''), 'deezer') !== false) { $id = (int)$pl['id']; break; }
    }
  }
  $url = $id ? "https://api.deezer.com/playlist/$id/tracks?limit=30" : 'https://api.deezer.com/chart/0/tracks?limit=30';
  $r = http_get($url);
  if ((!$r || !isset($r['json']['data'])) && $id) $r = http_get('https://api.deezer.com/chart/0/tracks?limit=30');
  if (!$r || !isset($r['json']['data'])) throw new RuntimeException('DEEZER');
  $out = [];
  foreach ($r['json']['data'] as $t) { if ($x = barisDeezer($t, ['Hits'])) $out[] = $x; }
  return $out;
}

function metadata(string $sumber, string $kode): ?array {
  if ($sumber === 'deezer') {
    $r = http_get('https://api.deezer.com/track/' . (int)$kode);
    $x = ($r && ($r['kode'] ?? 0) === 200 && !isset($r['json']['error'])) ? barisDeezer($r['json']) : null;
    return $x ? ['judul' => $x['judul'], 'artis' => $x['artis'], 'sampul' => $x['sampul'], 'detik' => $x['detik']] : null;
  }
  if ($sumber === 'youtube') {
    $r = http_get('https://www.youtube.com/oembed?format=json&url=' . rawurlencode('https://www.youtube.com/watch?v=' . $kode));
    $j = $r['json'] ?? null;
    if (!$j || ($r['kode'] ?? 0) !== 200) return null;   // 401/404: tidak bisa disematkan / tidak ada
    return ['judul' => potong((string)($j['title'] ?? ''), 160), 'artis' => potong(preg_replace('/ - Topic$/', '', (string)($j['author_name'] ?? '')), 120),
            'sampul' => sampulAman('https://i.ytimg.com/vi/' . $kode . '/mqdefault.jpg'), 'detik' => 0];
  }
  if ($sumber === 'soundcloud') {
    $r = http_get('https://soundcloud.com/oembed?format=json&url=' . rawurlencode($kode));
    $j = $r['json'] ?? null;
    if (!$j || ($r['kode'] ?? 0) !== 200) return null;
    return ['judul' => potong((string)($j['title'] ?? ''), 160), 'artis' => potong((string)($j['author_name'] ?? ''), 120),
            'sampul' => sampulAman((string)($j['thumbnail_url'] ?? '')), 'detik' => 0];
  }
  if ($sumber === 'spotify') {
    $r = http_get('https://open.spotify.com/oembed?url=' . rawurlencode('https://open.spotify.com/' . $kode));
    $j = $r['json'] ?? null;
    if (!$j || ($r['kode'] ?? 0) !== 200) return null;
    return ['judul' => potong((string)($j['title'] ?? ''), 160), 'artis' => 'Spotify',
            'sampul' => sampulAman((string)($j['thumbnail_url'] ?? '')), 'detik' => 0];
  }
  return null;
}

function nilaiHasil(array $v): array {
  $judul = mb_strtolower($v['judul']); $kanal = mb_strtolower($v['kanal']);
  $skor = 0.0; $label = [];
  if (preg_match('/ - topic$/', $kanal)) { $skor += 3; $label[] = 'Topic'; }
  if (strpos($kanal, 'vevo') !== false) { $skor += 2.5; $label[] = 'VEVO'; }
  if (strpos($judul, 'official') !== false || strpos($kanal, 'official') !== false) { $skor += 1.5; if (!in_array('Resmi', $label, true)) $label[] = 'Resmi'; }
  $buruk = ['cover' => 'Cover', 'remix' => 'Remix', 'sped up' => 'Sped up', 'speed up' => 'Sped up', 'slowed' => 'Slowed', 'nightcore' => 'Nightcore',
            'karaoke' => 'Karaoke', 'instrumental' => 'Instrumental', 'reverb' => 'Reverb', '8d' => '8D', 'tiktok' => 'TikTok', 'bass boosted' => 'Bass boost'];
  foreach ($buruk as $kata => $nm) {
    if (preg_match('/(^|[^a-z0-9])' . preg_quote($kata, '/') . '($|[^a-z0-9])/u', $judul)) { $skor -= 3; $label[] = $nm; }
  }
  $skor += min(3.0, log10(max(1, $v['tonton'])) / 2.5);
  return [$skor, array_values(array_unique($label))];
}

function cariYoutube(string $q): array {
  $c = cfg();
  $s = http_get('https://www.googleapis.com/youtube/v3/search?' . http_build_query([
    'part' => 'snippet', 'type' => 'video', 'videoCategoryId' => '10', 'videoEmbeddable' => 'true', 'videoSyndicated' => 'true',
    'maxResults' => 20, 'safeSearch' => 'moderate', 'regionCode' => 'ID', 'q' => $q, 'key' => $c['youtube_key'],
  ]));
  if (!$s || $s['kode'] !== 200 || !isset($s['json']['items'])) {
    $alasan = $s['json']['error']['errors'][0]['reason'] ?? '';
    if ($alasan === 'quotaExceeded' || $alasan === 'dailyLimitExceeded') throw new RuntimeException('KUOTA');
    throw new RuntimeException('API');   // jangan sertakan URL (berisi kunci)
  }
  $ids = [];
  foreach ($s['json']['items'] as $it) { if (!empty($it['id']['videoId'])) $ids[] = $it['id']['videoId']; }
  if (!$ids) return [];
  $v = http_get('https://www.googleapis.com/youtube/v3/videos?' . http_build_query([
    'part' => 'snippet,contentDetails,status,statistics', 'id' => implode(',', $ids), 'maxResults' => 20, 'key' => $c['youtube_key'],
  ]));
  if (!$v || $v['kode'] !== 200 || !isset($v['json']['items'])) throw new RuntimeException('API');
  $hasil = [];
  foreach ($v['json']['items'] as $it) {
    if (empty($it['status']['embeddable']) || ($it['status']['privacyStatus'] ?? '') !== 'public') continue;
    $dt = durasiDetik((string)($it['contentDetails']['duration'] ?? ''));
    if ($dt < 45 || $dt > 900) continue;          // buang Shorts pendek dan kompilasi/mix panjang
    $x = ['kode' => (string)$it['id'], 'judul' => potong((string)$it['snippet']['title'], 160),
          'kanal' => potong((string)$it['snippet']['channelTitle'], 120), 'tonton' => (int)($it['statistics']['viewCount'] ?? 0), 'detik' => $dt];
    [$skor, $label] = nilaiHasil($x);
    $hasil[] = ['sumber' => 'youtube', 'kode' => $x['kode'], 'judul' => $x['judul'], 'artis' => preg_replace('/ - Topic$/', '', $x['kanal']),
                'sampul' => sampulAman('https://i.ytimg.com/vi/' . $x['kode'] . '/mqdefault.jpg'), 'detik' => $dt, 'label' => $label, 'skor' => round($skor, 2)];
  }
  usort($hasil, fn($a, $b2) => $b2['skor'] <=> $a['skor']);
  return array_slice($hasil, 0, 10);
}

// ---------- aksi ----------
if ($aksi === 'cari') {
  $q = potong((string)($b['q'] ?? ''), 80);
  if (mb_strlen($q) < 2) keluar(['ok' => false, 'pesan' => 'Tulis minimal 2 huruf.'], 400);
  if (!laju('cari_u' . $u['absen'], (int)$lim['cari_per_menit'], 60)) keluar(['ok' => false, 'pesan' => 'Terlalu sering mencari. Tunggu sebentar lalu coba lagi.', 'tunggu' => 60], 429);
  $norm = mb_strtolower(preg_replace('/\s+/u', ' ', $q));
  $kh = sha1($norm);
  $sel = db()->prepare('SELECT hasil FROM musik_cache WHERE kueri_hash = ? AND dibuat > ?');
  $sel->execute([$kh, time() - (int)$c['cache_cari_detik']]);
  if ($row = $sel->fetch()) keluar(['ok' => true, 'hasil' => json_decode($row['hasil'], true), 'cache' => true]);

  $pakaiYt = !empty($c['youtube_key']) && strpos((string)$c['youtube_key'], 'GANTI') !== 0;
  if (!$pakaiYt) {
    try { $hasil = cariDeezer($q); } catch (RuntimeException $e) { keluar(['ok' => false, 'pesan' => 'Pencarian sedang bermasalah. Coba lagi nanti atau tempel link.'], 502); }
    db()->prepare('REPLACE INTO musik_cache (kueri_hash, kueri, hasil, dibuat) VALUES (?, ?, ?, ?)')
      ->execute([$kh, mb_substr($norm, 0, 120), json_encode($hasil, JSON_UNESCAPED_UNICODE), time()]);
    keluar(['ok' => true, 'hasil' => $hasil, 'cache' => false]);
  }
  // Pengaman kuota harian: berhenti memanggil YouTube kalau sudah melewati batas buatan kita
  if (hitungan('yt_api_hari', 86400) >= (int)$lim['cari_api_per_hari'] || hitungan('yt_kuota_habis', 86400) > 0) {
    keluar(['ok' => false, 'pesan' => 'Kuota pencarian hari ini sudah habis. Coba lagi besok, atau tempel link lagunya.', 'kuota' => true], 429);
  }
  laju('yt_api_hari', 1000000, 86400);
  try {
    $hasil = cariYoutube($q);
  } catch (RuntimeException $e) {
    if ($e->getMessage() === 'KUOTA') { laju('yt_kuota_habis', 1000000, 86400); keluar(['ok' => false, 'pesan' => 'Kuota pencarian hari ini sudah habis. Coba lagi besok, atau tempel link lagunya.', 'kuota' => true], 429); }
    keluar(['ok' => false, 'pesan' => 'Pencarian sedang bermasalah. Coba lagi nanti atau tempel link.'], 502);
  }
  db()->prepare('REPLACE INTO musik_cache (kueri_hash, kueri, hasil, dibuat) VALUES (?, ?, ?, ?)')
    ->execute([$kh, mb_substr($norm, 0, 120), json_encode($hasil, JSON_UNESCAPED_UNICODE), time()]);
  keluar(['ok' => true, 'hasil' => $hasil, 'cache' => false]);
}

if ($aksi === 'tren') {
  $kh = sha1('::tren');
  $sel = db()->prepare('SELECT hasil FROM musik_cache WHERE kueri_hash = ? AND dibuat > ?');
  $sel->execute([$kh, time() - 6 * 3600]);
  if ($row = $sel->fetch()) keluar(['ok' => true, 'hasil' => json_decode($row['hasil'], true), 'cache' => true]);
  try { $hasil = laguTerkini(); } catch (RuntimeException $e) { keluar(['ok' => false, 'pesan' => 'Tangga lagu belum bisa dimuat. Coba lagi nanti.'], 502); }
  db()->prepare('REPLACE INTO musik_cache (kueri_hash, kueri, hasil, dibuat) VALUES (?, ?, ?, ?)')
    ->execute([$kh, '::tren', json_encode($hasil, JSON_UNESCAPED_UNICODE), time()]);
  keluar(['ok' => true, 'hasil' => $hasil, 'cache' => false]);
}

if ($aksi === 'link') {
  if (!laju('link_u' . $u['absen'], (int)$lim['link_per_menit'], 60)) keluar(['ok' => false, 'pesan' => 'Terlalu sering. Tunggu sebentar.'], 429);
  $k = kenaliLink((string)($b['url'] ?? ''));
  if (!$k) keluar(['ok' => false, 'pesan' => 'Link tidak dikenali. Gunakan link YouTube, SoundCloud (soundcloud.com/artis/lagu), atau Spotify (track/album/playlist).'], 400);
  $m = metadata($k[0], $k[1]);
  if (!$m) keluar(['ok' => false, 'pesan' => 'Lagu tidak ditemukan atau pemiliknya melarang diputar di situs lain.'], 404);
  keluar(['ok' => true, 'lagu' => ['sumber' => $k[0], 'kode' => $k[1]] + $m]);
}

if ($aksi === 'tambah') {
  if (!laju('tambah_u' . $u['absen'], (int)$lim['tambah_per_menit'], 60)) keluar(['ok' => false, 'pesan' => 'Terlalu sering menambah. Tunggu sebentar.'], 429);
  $sumber = (string)($b['sumber'] ?? ''); $kode = (string)($b['kode'] ?? '');
  // Selalu ambil ulang metadata di server: judul/sampul dari klien tidak dipercaya.
  $k = null;
  if ($sumber === 'youtube' && preg_match('/^[A-Za-z0-9_-]{11}$/', $kode)) $k = ['youtube', $kode];
  elseif ($sumber === 'soundcloud') { $k = kenaliLink($kode); if ($k && $k[0] !== 'soundcloud') $k = null; }
  elseif ($sumber === 'deezer' && preg_match('/^\d{1,12}$/', $kode)) $k = ['deezer', $kode];
  elseif ($sumber === 'spotify' && preg_match('#^(track|album|playlist|episode)/[A-Za-z0-9]{22}$#', $kode)) $k = ['spotify', $kode];
  if (!$k) keluar(['ok' => false, 'pesan' => 'Data lagu tidak valid.'], 400);
  $total = (int)db()->query('SELECT COUNT(*) FROM musik_lagu')->fetchColumn();
  if ($total >= (int)$lim['maks_lagu']) keluar(['ok' => false, 'pesan' => 'Playlist kelas penuh. Minta pengurus menghapus lagu lama.'], 409);
  $m = metadata($k[0], $k[1]);
  if (!$m) keluar(['ok' => false, 'pesan' => 'Lagu tidak bisa diputar di situs lain.'], 404);
  $detik = ($k[0] === 'youtube') ? max(0, min(65535, (int)($b['detik'] ?? 0))) : (($k[0] === 'deezer') ? min(65535, (int)($m['detik'] ?? 0)) : 0);
  $ins = db()->prepare('INSERT IGNORE INTO musik_lagu (sumber, kode, judul, artis, sampul, detik, oleh, dibuat) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  $ins->execute([$k[0], $k[1], $m['judul'], $m['artis'], $m['sampul'], $detik, $u['absen'], time()]);
  $baru = $ins->rowCount() > 0;
  keluar(['ok' => true, 'baru' => $baru, 'pesan' => $baru ? 'Ditambahkan ke playlist kelas.' : 'Lagu itu sudah ada di playlist.']);
}

if ($aksi === 'daftar') {
  $s = db()->prepare('SELECT l.id, l.sumber, l.kode, l.judul, l.artis, l.sampul, l.detik, l.oleh, l.dibuat,
      (SELECT COUNT(*) FROM musik_suara v WHERE v.lagu_id = l.id) AS suara,
      (SELECT COUNT(*) FROM musik_suara v WHERE v.lagu_id = l.id AND v.absen = ?) AS sayaPilih
    FROM musik_lagu l ORDER BY suara DESC, l.id DESC LIMIT 300');
  $s->execute([$u['absen']]);
  $nama = [];
  foreach (daftarSiswa() as $x) $nama[$x['absen']] = $x['nama'];
  $out = [];
  foreach ($s->fetchAll() as $r) {
    $out[] = ['id' => (int)$r['id'], 'sumber' => $r['sumber'], 'kode' => $r['kode'], 'judul' => $r['judul'], 'artis' => $r['artis'], 'sampul' => $r['sampul'],
              'detik' => (int)$r['detik'], 'suara' => (int)$r['suara'], 'saya' => (bool)$r['sayaPilih'], 'olehNama' => $nama[(int)$r['oleh']] ?? 'Teman',
              'milikku' => (int)$r['oleh'] === $u['absen'], 'dibuat' => (int)$r['dibuat']];
  }
  keluar(['ok' => true, 'lagu' => $out, 'kelola' => $u['kelola']]);
}

if ($aksi === 'suara') {
  $id = (int)($b['id'] ?? 0);
  if ($id < 1) keluar(['ok' => false, 'pesan' => 'Lagu tidak valid.'], 400);
  if (!laju('suara_u' . $u['absen'], 30, 60)) keluar(['ok' => false, 'pesan' => 'Terlalu cepat.'], 429);
  $ada = db()->prepare('SELECT 1 FROM musik_lagu WHERE id = ?'); $ada->execute([$id]);
  if (!$ada->fetchColumn()) keluar(['ok' => false, 'pesan' => 'Lagu sudah dihapus.'], 404);
  $hapus = db()->prepare('DELETE FROM musik_suara WHERE lagu_id = ? AND absen = ?');
  $hapus->execute([$id, $u['absen']]);
  $saya = false;
  if ($hapus->rowCount() === 0) { db()->prepare('INSERT IGNORE INTO musik_suara (lagu_id, absen) VALUES (?, ?)')->execute([$id, $u['absen']]); $saya = true; }
  $n = db()->prepare('SELECT COUNT(*) FROM musik_suara WHERE lagu_id = ?'); $n->execute([$id]);
  keluar(['ok' => true, 'saya' => $saya, 'suara' => (int)$n->fetchColumn()]);
}

if ($aksi === 'hapus') {
  $id = (int)($b['id'] ?? 0);
  $s = db()->prepare('SELECT oleh FROM musik_lagu WHERE id = ?'); $s->execute([$id]);
  $oleh = $s->fetchColumn();
  if ($oleh === false) keluar(['ok' => true]);
  if ((int)$oleh !== $u['absen'] && !$u['kelola']) keluar(['ok' => false, 'pesan' => 'Hanya penambah lagu atau pengurus yang bisa menghapus.'], 403);
  db()->prepare('DELETE FROM musik_lagu WHERE id = ?')->execute([$id]);
  keluar(['ok' => true]);
}

keluar(['ok' => false, 'pesan' => 'Aksi tidak dikenal.'], 400);
