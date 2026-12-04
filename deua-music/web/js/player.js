// Pemutar: dua elemen <audio> (aktif + cadangan yang sudah memuat lagu berikutnya agar pindah lagu mulus),
// antrean (putar selanjutnya, hapus), acak, ulang, Media Session (layar kunci), dan Timer Tidur.
import { catatRiwayat } from './db.js';
import { resolusiUrl } from './sumber.js';
import { adaOffline, urlLokal } from './offline.js';

// antrean: daftar lagu; i: indeks lagu yang sedang dimuat. Lagu bertanda antri:true ditambahkan lewat "Putar selanjutnya".
const S = { antrean: [], i: -1, acak: false, ulang: 'tidak', main: false, galat: '', tidur: null };  // ulang: tidak | semua | satu
const pendengar = [];
const SENYAP = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let sudahDicatat = '', nomorMuat = 0, nomorSiap = 0, tundaSiap = 0, acakBerikut = -1, terbuka = false;
let siap = null;                      // { kunci, url }: lagu berikutnya yang sudah dimuat di elemen cadangan
let tidurTimer = 0, pudar = 0, terakhirPosisi = 0, gagalBeruntun = 0;

let audio = buatAudio();
let cadangan = buatAudio();

function buatAudio() {
  const el = document.createElement('audio');
  el.preload = 'auto';
  const aktif = () => el === audio;
  el.addEventListener('play', () => { if (aktif()) { S.main = true; statusSesi(); kabari(); } });
  el.addEventListener('pause', () => { if (aktif()) { S.main = false; statusSesi(); kabari(); } });
  el.addEventListener('timeupdate', () => { if (aktif()) { cekTidur(); posisiSesi(); kabari(); } });
  el.addEventListener('loadedmetadata', () => { if (aktif()) { posisiSesi(true); kabari(); } });
  el.addEventListener('playing', () => {
    if (!aktif()) return;
    const l = S.antrean[S.i];
    gagalBeruntun = 0;
    if (l && sudahDicatat !== l.kunci) { sudahDicatat = l.kunci; catatRiwayat(l, false); }
    jadwalSiap();
  });
  el.addEventListener('ended', () => { if (aktif()) selesaiLagu(); });
  el.addEventListener('error', () => { if (aktif() && el.getAttribute('src')) gagalMuat('Lagu ini gagal dimuat. Mencoba lagu berikutnya…'); });
  return el;
}

function kabari() { pendengar.forEach(f => { try { f(); } catch (e) {} }); }
export function dengar(f) { pendengar.push(f); }
export function keadaan() {
  return {
    antrean: S.antrean, i: S.i, lagu: S.antrean[S.i] || null, acak: S.acak, ulang: S.ulang, main: S.main, galat: S.galat,
    waktu: audio.currentTime || 0, durasi: durasiAktif(), siap: siap ? siap.kunci : '',
    tidur: S.tidur ? { lagu: S.tidur.lagu, sisa: S.tidur.lagu ? 0 : Math.max(0, Math.round((S.tidur.akhir - Date.now()) / 1000)) } : null
  };
}
function durasiAktif() {
  const l = S.antrean[S.i];
  return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (l ? l.durasi : 0);
}

// ---------------- Media Session (layar kunci, notifikasi, tombol headset) ----------------
const adaSesi = 'mediaSession' in navigator;
function pasangMetadata(l) {
  if (!adaSesi || !l) return;
  try {
    const ikonApp = new URL('icons/icon-512.png', location.href).href;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: l.judul, artist: l.artis, album: 'Deua Music',
      artwork: l.cover ? [{ src: l.cover, sizes: '96x96' }, { src: l.cover, sizes: '256x256' }, { src: l.cover, sizes: '512x512' }] : [{ src: ikonApp, sizes: '512x512', type: 'image/png' }]
    });
  } catch (e) {}
}
function statusSesi() { if (adaSesi) { try { navigator.mediaSession.playbackState = S.main ? 'playing' : 'paused'; } catch (e) {} } }
function posisiSesi(paksa) {
  if (!adaSesi || !navigator.mediaSession.setPositionState) return;
  const n = Date.now();
  if (!paksa && n - terakhirPosisi < 1000) return;
  terakhirPosisi = n;
  const d = audio.duration, p = audio.currentTime;
  if (!isFinite(d) || d <= 0 || p > d) return;
  try { navigator.mediaSession.setPositionState({ duration: d, position: p, playbackRate: audio.playbackRate || 1 }); } catch (e) {}
}
if (adaSesi) {
  const a = (n, f) => { try { navigator.mediaSession.setActionHandler(n, f); } catch (e) {} };
  a('play', lanjut); a('pause', jeda); a('stop', jeda); a('nexttrack', berikut); a('previoustrack', sebelum);
  a('seekto', d => { if (d && typeof d.seekTime === 'number') loncat(d.seekTime); });
  a('seekbackward', d => loncat((audio.currentTime || 0) - ((d && d.seekOffset) || 10)));
  a('seekforward', d => loncat((audio.currentTime || 0) + ((d && d.seekOffset) || 10)));
}

function gagalMuat(pesan) {
  S.main = false; S.galat = pesan; kabari();
  if (++gagalBeruntun > Math.max(3, S.antrean.length)) return;   // semua lagu gagal (mis. offline): berhenti, jangan berputar terus
  setTimeout(() => { if (S.galat) { const k = indeksBerikut(1, true); if (k >= 0 && k !== S.i) muat(k); } }, 1200);
}

// ---------------- Memuat & preload ----------------
async function muat(i) {
  const l = S.antrean[i];
  if (!l) return;
  S.i = i; S.galat = ''; sudahDicatat = ''; acakBerikut = -1;
  const ini = ++nomorMuat;
  pasangMetadata(l);
  kabari();
  // Lagu ini sudah dimuat di elemen cadangan: tukar peran, tanpa menunggu unduhan.
  if (siap && siap.kunci === l.kunci && !cadangan.error && cadangan.getAttribute('src')) {
    const lama = audio;
    const lokalSiap = siap.lokal;
    audio = cadangan; cadangan = lama; siap = null;
    lama.pause(); lama.removeAttribute('src'); lama.load();
    if (!lokalSiap) l.url = l.url || audio.src;
    audio.volume = 1; audio.currentTime = 0;
    mainkan(ini);
    return;
  }
  let url = l.url;
  const lokal = adaOffline(l.kunci) ? await urlLokal(l.kunci).catch(() => null) : null;   // salinan offline didahulukan
  if (ini !== nomorMuat) return;
  if (lokal) url = lokal;
  else if (navigator.onLine === false) { gagalMuat('Sedang offline dan lagu ini belum disimpan.'); return; }
  else if (!url) {   // lagu dari database: alamat audio dicari dulu
    audio.pause();
    try { url = await resolusiUrl(l); } catch (e) { if (ini === nomorMuat) gagalMuat('Lagu ini tidak tersedia lagi. Mencoba lagu berikutnya…'); return; }
    if (ini !== nomorMuat) return;   // pengguna sudah pindah lagu
    l.url = url;
  }
  audio.volume = 1;
  audio.src = url;
  mainkan(ini);
}

function mainkan(ini) {
  audio.play().then(() => {}, e => { if (ini === nomorMuat && e && e.name !== 'AbortError') { S.main = false; S.galat = 'Tidak bisa memutar lagu ini.'; kabari(); } });
}

// Pada interaksi pertama, "buka kunci" elemen cadangan supaya peramban (terutama iOS) mengizinkannya berbunyi sendiri nanti.
function bukaKunci() {
  if (terbuka) return;
  terbuka = true;
  const c = cadangan;
  try {
    c.muted = true; c.src = SENYAP;
    const p = c.play();
    const beres = () => { c.muted = false; c.pause(); if (c.getAttribute('src') === SENYAP) { c.removeAttribute('src'); c.load(); } };
    if (p && p.then) p.then(beres, beres); else beres();
  } catch (e) {}
}

function jadwalSiap() { clearTimeout(tundaSiap); tundaSiap = setTimeout(siapkanBerikut, 400); }
function batalSiap() {
  nomorSiap++; siap = null;
  if (cadangan.getAttribute('src') && cadangan.getAttribute('src') !== SENYAP) { cadangan.removeAttribute('src'); cadangan.load(); }
}
async function siapkanBerikut() {
  if (S.i < 0) return;
  const k = indeksBerikut(1, true), l = S.antrean[k];
  if (k < 0 || k === S.i || !l) { batalSiap(); return; }
  if (siap && siap.kunci === l.kunci) return;
  const nomor = ++nomorSiap;
  let url = l.url;
  const lokal = adaOffline(l.kunci) ? await urlLokal(l.kunci).catch(() => null) : null;
  if (nomor !== nomorSiap) return;
  if (lokal) url = lokal;
  else if (navigator.onLine === false) return;
  else if (!url) {
    try { url = await resolusiUrl(l); } catch (e) { return; }
    if (nomor !== nomorSiap) return;
    l.url = url;
  }
  siap = null;
  cadangan.muted = false; cadangan.src = url; cadangan.load();
  siap = { kunci: l.kunci, url: url, lokal: !!lokal };
  kabari();
}

export function putar(daftar, indeks) {
  bukaKunci();
  S.antrean = daftar.map(t => t.antri ? Object.assign({}, t, { antri: false }) : t);
  batalSiap();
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
  if (S.acak && n > 1) {
    if (arah !== 1) { let k; do { k = Math.floor(Math.random() * n); } while (k === S.i); return k; }
    if (!(acakBerikut >= 0 && acakBerikut < n && acakBerikut !== S.i)) { let k; do { k = Math.floor(Math.random() * n); } while (k === S.i); acakBerikut = k; }
    return acakBerikut;   // dipilih sekali supaya sama dengan lagu yang sudah dimuat lebih dulu
  }
  let k = S.i + arah;
  if (k >= n) return (S.ulang === 'semua' || !otomatis) ? 0 : -1;
  if (k < 0) return n - 1;
  return k;
}

function selesaiLagu() {
  if (S.tidur && S.tidur.lagu) { batalTidur(); S.main = false; kabari(); return; }   // Timer "akhir lagu"
  const k = indeksBerikut(1, true);
  if (k < 0) { S.main = false; kabari(); return; }
  if (k === S.i) { audio.currentTime = 0; mainkan(nomorMuat); return; }
  muat(k);
}

export function berikut() { const k = indeksBerikut(1, false); if (k >= 0) muat(k); }
export function sebelum() {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  const k = indeksBerikut(-1, false); if (k >= 0) muat(k);
}
export function loncat(detik) { if (isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(audio.duration, detik)); }
export function ubahAcak() { S.acak = !S.acak; acakBerikut = -1; jadwalSiap(); kabari(); }
export function ubahUlang() { S.ulang = S.ulang === 'tidak' ? 'semua' : (S.ulang === 'semua' ? 'satu' : 'tidak'); jadwalSiap(); kabari(); }

// ---------------- Antrean ----------------
// Kalau belum ada lagu yang diputar, lagu langsung diputar. Hasil: 'mulai' | 'masuk'
export function putarSelanjutnya(t) {
  if (S.i < 0 || !S.antrean.length) { putar([t], 0); return 'mulai'; }
  let k = S.i + 1;
  while (S.antrean[k] && S.antrean[k].antri) k++;   // setelah lagu "selanjutnya" yang sudah menunggu, urutan masuk dihormati
  S.antrean.splice(k, 0, Object.assign({}, t, { antri: true }));
  acakBerikut = -1; jadwalSiap(); kabari();
  return 'masuk';
}

export function tambahAntrean(t) {
  if (S.i < 0 || !S.antrean.length) { putar([t], 0); return 'mulai'; }
  S.antrean.push(Object.assign({}, t, { antri: false }));
  acakBerikut = -1; jadwalSiap(); kabari();
  return 'masuk';
}

// Menghapus tidak menyentuh elemen yang sedang berbunyi, jadi lagu yang sedang diputar tidak terputus.
export function hapusAntrean(idx) {
  if (idx < 0 || idx >= S.antrean.length || idx === S.i) return;
  S.antrean.splice(idx, 1);
  if (idx < S.i) S.i--;
  acakBerikut = -1; jadwalSiap(); kabari();
}

export function bersihkanBerikut() {
  if (S.i < 0) return;
  S.antrean.length = S.i + 1;
  acakBerikut = -1; jadwalSiap(); kabari();
}

export function lompatKe(idx) { if (idx >= 0 && idx < S.antrean.length) muat(idx); }

// ---------------- Timer Tidur ----------------
// menit: angka | 'lagu' (berhenti setelah lagu ini selesai) | null (matikan)
export function setTidur(menit) {
  batalTidur();
  if (menit === 'lagu') S.tidur = { lagu: true, akhir: 0 };
  else if (typeof menit === 'number' && menit > 0) { S.tidur = { lagu: false, akhir: Date.now() + menit * 60000 }; tidurTimer = setTimeout(selesaiTidur, menit * 60000); }
  kabari();
}
function batalTidur() { clearTimeout(tidurTimer); clearInterval(pudar); pudar = 0; S.tidur = null; audio.volume = 1; }
function cekTidur() { if (S.tidur && !S.tidur.lagu && !pudar && Date.now() >= S.tidur.akhir) selesaiTidur(); }
// Volume turun pelan sekitar 4 detik lalu jeda.
function selesaiTidur() {
  clearTimeout(tidurTimer); clearInterval(pudar);
  let v = 1;
  pudar = setInterval(() => {
    v -= 0.1;
    if (v <= 0.02) { clearInterval(pudar); pudar = 0; audio.pause(); audio.volume = 1; S.tidur = null; kabari(); }
    else audio.volume = Math.max(0, v);
  }, 400);
}

// Hanya untuk pengujian otomatis.
export const _uji = () => ({ aktif: audio, cadangan: cadangan });
