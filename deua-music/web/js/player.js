// Pemutar: satu elemen <audio>, antrean (putar selanjutnya, hapus), acak, ulang, dan Media Session.
import { catatRiwayat } from './db.js';
import { resolusiUrl } from './sumber.js';

const audio = new Audio();
audio.preload = 'auto';

// antrean: daftar lagu; i: indeks lagu yang sedang dimuat. Lagu bertanda antri:true ditambahkan lewat "Putar selanjutnya".
const S = { antrean: [], i: -1, acak: false, ulang: 'tidak', main: false, galat: '' };  // ulang: tidak | semua | satu
const pendengar = [];
let sudahDicatat = '', nomorMuat = 0;

function kabari() { pendengar.forEach(f => { try { f(); } catch (e) {} }); }
export function dengar(f) { pendengar.push(f); }
export function keadaan() {
  return { antrean: S.antrean, i: S.i, lagu: S.antrean[S.i] || null, acak: S.acak, ulang: S.ulang, main: S.main, galat: S.galat, waktu: audio.currentTime || 0, durasi: durasiAktif() };
}
function durasiAktif() {
  const l = S.antrean[S.i];
  return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (l ? l.durasi : 0);
}

function pasangMetadata(l) {
  if (!('mediaSession' in navigator) || !l) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: l.judul, artist: l.artis, album: 'Deua Music',
      artwork: l.cover ? [{ src: l.cover, sizes: '300x300' }] : []
    });
  } catch (e) {}
}

function gagalMuat(pesan) {
  S.main = false; S.galat = pesan; kabari();
  setTimeout(() => { if (S.galat) { const k = indeksBerikut(1, true); if (k >= 0 && k !== S.i) muat(k); } }, 1200);
}

async function muat(i) {
  const l = S.antrean[i];
  if (!l) return;
  S.i = i; S.galat = ''; sudahDicatat = '';
  const ini = ++nomorMuat;
  pasangMetadata(l);
  kabari();
  let url = l.url;
  if (!url) {   // lagu dari database: alamat audio dicari dulu
    audio.pause();
    try { url = await resolusiUrl(l); } catch (e) { if (ini === nomorMuat) gagalMuat('Lagu ini tidak tersedia lagi. Mencoba lagu berikutnya…'); return; }
    if (ini !== nomorMuat) return;   // pengguna sudah pindah lagu
    l.url = url;
  }
  audio.src = url;
  audio.play().then(() => {}, e => { if (ini === nomorMuat && e && e.name !== 'AbortError') { S.main = false; S.galat = 'Tidak bisa memutar lagu ini.'; kabari(); } });
}

export function putar(daftar, indeks) {
  S.antrean = daftar.map(t => t.antri ? Object.assign({}, t, { antri: false }) : t);
  muat(Math.max(0, Math.min(indeks, S.antrean.length - 1)));
}

export function jeda() { audio.pause(); }
export function lanjut() { if (S.i >= 0) audio.play().catch(() => {}); }
export function ganti() { if (audio.paused) lanjut(); else jeda(); }

function indeksBerikut(arah, otomatis) {
  const n = S.antrean.length;
  if (!n) return -1;
  if (otomatis && S.ulang === 'satu') return S.i;
  if (arah === 1 && S.antrean[S.i + 1] && S.antrean[S.i + 1].antri) return S.i + 1;   // "Putar selanjutnya" selalu didahulukan
  if (S.acak && n > 1) { let k; do { k = Math.floor(Math.random() * n); } while (k === S.i); return k; }
  let k = S.i + arah;
  if (k >= n) return (S.ulang === 'semua' || !otomatis) ? 0 : -1;
  if (k < 0) return n - 1;
  return k;
}

export function berikut() { const k = indeksBerikut(1, false); if (k >= 0) muat(k); }
export function sebelum() {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  const k = indeksBerikut(-1, false); if (k >= 0) muat(k);
}
export function loncat(detik) { if (isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(audio.duration, detik)); }
export function ubahAcak() { S.acak = !S.acak; kabari(); }
export function ubahUlang() { S.ulang = S.ulang === 'tidak' ? 'semua' : (S.ulang === 'semua' ? 'satu' : 'tidak'); kabari(); }

// ---------------- Antrean ----------------
// Kalau belum ada lagu yang diputar, lagu langsung diputar. Hasil: 'mulai' | 'masuk'
export function putarSelanjutnya(t) {
  if (S.i < 0 || !S.antrean.length) { putar([t], 0); return 'mulai'; }
  let k = S.i + 1;
  while (S.antrean[k] && S.antrean[k].antri) k++;   // setelah lagu "selanjutnya" yang sudah menunggu, urutan masuk dihormati
  S.antrean.splice(k, 0, Object.assign({}, t, { antri: true }));
  kabari();
  return 'masuk';
}

export function tambahAntrean(t) {
  if (S.i < 0 || !S.antrean.length) { putar([t], 0); return 'mulai'; }
  S.antrean.push(Object.assign({}, t, { antri: false }));
  kabari();
  return 'masuk';
}

// Menghapus tidak menyentuh <audio>, jadi lagu yang sedang berbunyi tidak terputus.
export function hapusAntrean(idx) {
  if (idx < 0 || idx >= S.antrean.length || idx === S.i) return;
  S.antrean.splice(idx, 1);
  if (idx < S.i) S.i--;
  kabari();
}

export function bersihkanBerikut() {
  if (S.i < 0) return;
  S.antrean.length = S.i + 1;
  kabari();
}

export function lompatKe(idx) { if (idx >= 0 && idx < S.antrean.length) muat(idx); }

audio.addEventListener('play', () => { S.main = true; kabari(); });
audio.addEventListener('pause', () => { S.main = false; kabari(); });
audio.addEventListener('timeupdate', kabari);
audio.addEventListener('loadedmetadata', kabari);
audio.addEventListener('playing', () => {
  const l = S.antrean[S.i];
  if (l && sudahDicatat !== l.kunci) { sudahDicatat = l.kunci; catatRiwayat(l, false); }
});
audio.addEventListener('ended', () => {
  const k = indeksBerikut(1, true);
  if (k >= 0) muat(k); else { S.main = false; kabari(); }
});
audio.addEventListener('error', () => {
  if (!audio.src) return;
  gagalMuat('Lagu ini gagal dimuat. Mencoba lagu berikutnya…');
});

if ('mediaSession' in navigator) {
  const a = (n, f) => { try { navigator.mediaSession.setActionHandler(n, f); } catch (e) {} };
  a('play', lanjut); a('pause', jeda); a('nexttrack', berikut); a('previoustrack', sebelum);
  a('seekto', d => { if (d && typeof d.seekTime === 'number') loncat(d.seekTime); });
}
