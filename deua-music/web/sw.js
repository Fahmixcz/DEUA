// Service worker: "cangkang" aplikasi (HTML, CSS, JS, ikon) dibuka seketika dari cache, lalu diperbarui di latar belakang
// (stale-while-revalidate), jadi aplikasi terbuka meski tanpa sinyal. Audio, API musik, dan Supabase TIDAK disimpan di sini:
// audio offline disimpan di IndexedDB oleh js/offline.js.
const VERSI = 'dm-7';
const CANGKANG = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/aksi.js', 'js/app.js', 'js/auth.js', 'js/baris.js', 'js/berbagi.js', 'js/config.js', 'js/db.js', 'js/impor.js', 'js/lirik.js', 'js/offline.js',
  'js/perpus.js', 'js/player.js', 'js/state.js', 'js/sumber.js', 'js/ui.js', 'js/unggah.js', 'js/warna.js'
];

self.addEventListener('install', e => {
  // Satu berkas gagal tidak boleh menggagalkan seluruh pemasangan.
  e.waitUntil(caches.open(VERSI).then(c => Promise.all(CANGKANG.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSI).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSI);
    // Navigasi memakai index.html yang sama (alamat boleh berbeda, mis. dengan #playlist=…)
    const cocok = await cache.match(r.mode === 'navigate' ? 'index.html' : r, { ignoreSearch: true });
    const jaringan = fetch(r).then(res => { if (res && res.ok) cache.put(r.mode === 'navigate' ? 'index.html' : r, res.clone()).catch(() => {}); return res; });
    if (cocok) { jaringan.catch(() => {}); return cocok; }          // tampil seketika; versi baru dipakai pada pembukaan berikutnya
    try { return await jaringan; } catch (err) { return (await cache.match('index.html')) || Response.error(); }
  })());
});
