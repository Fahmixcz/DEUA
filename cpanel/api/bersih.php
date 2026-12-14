<?php
/**
 * Pembersihan berkala. Jalankan dari cron cPanel (bukan dari browser):
 *   0 3 * * *  /usr/local/bin/php /home/NAMA_CPANEL/public_html/api/bersih.php
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require __DIR__ . '/lib.php';
$d = db();
$d->exec('DELETE FROM sesi_cache WHERE kadaluarsa < ' . (time() - 3600));
$d->exec('DELETE FROM musik_cache WHERE dibuat < ' . (time() - 7 * 86400));
$d->exec('DELETE FROM batas WHERE jendela < 1000000000 AND jendela < ' . (intdiv(time(), 60) - 2880));
$d->exec('DELETE FROM batas WHERE jendela >= 1000000000 AND jendela < ' . (intdiv(time(), 60) - 172800));   // jendela per-menit lama
$d->exec('DELETE FROM chat_pesan WHERE dibuat < ' . (time() - 180 * 86400));                              // pesan lebih dari 6 bulan
echo "selesai\n";
