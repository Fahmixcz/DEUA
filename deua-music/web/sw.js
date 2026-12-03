// Service worker: hanya menyimpan "cangkang" aplikasi agar cepat terbuka.
// Audio, API musik, dan Supabase tidak pernah disimpan.
const VERSI = 'dm-1';
const CANGKANG = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/auth.js', 'js/db.js', 'js/player.js', 'js/sumber.js', 'js/config.js', 'icons/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSI).then(c => c.addAll(CANGKANG)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSI).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // jaringan dulu supaya pembaruan langsung terlihat; cache hanya cadangan saat luring
  e.respondWith(fetch(e.request).then(r => {
    const salin = r.clone(); caches.open(VERSI).then(c => c.put(e.request, salin)).catch(() => {}); return r;
  }).catch(() => caches.match(e.request)));
});
