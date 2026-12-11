<?php
// Menampilkan Web App DEUA (Apps Script) di deua.my.id.
$exec = 'https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec';

$page = $page ?? (isset($_GET['page']) && is_string($_GET['page']) ? $_GET['page'] : '');
$page = in_array($page, ['menfess', 'login'], true) ? $page : '';
$judul = ['menfess' => 'Menfess DEUA', 'login' => 'Masuk Portal DEUA', '' => 'DEUA'][$page];
$src = $exec . '?' . http_build_query(array_filter(['via' => 'web', 'page' => $page]));

header('Content-Type: text/html; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= htmlspecialchars($judul) ?></title>
<meta property="og:title" content="<?= htmlspecialchars($judul) ?>">
<meta property="og:description" content="<?= $page === 'menfess' ? 'Kirim menfess ke kelas DEUA.' : 'Portal kelas DEUA.' ?>">
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #0f172a; }
  iframe { display: block; width: 100%; height: 100vh; height: 100dvh; border: 0; }
</style>
</head>
<body>
<iframe src="<?= htmlspecialchars($src) ?>" title="<?= htmlspecialchars($judul) ?>"
  allow="clipboard-write; web-share; camera; microphone; display-capture; fullscreen; autoplay; encrypted-media; picture-in-picture; geolocation"
  allowfullscreen></iframe>
</body>
</html>
