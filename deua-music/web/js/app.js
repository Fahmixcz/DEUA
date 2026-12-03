import { CONFIG } from './config.js';
import { mulai, keluar, sesiSaatIni } from './auth.js';
import { kumpulkan } from './sumber.js';
import * as P from './player.js';
import { ambilSuka, setSuka } from './db.js';

const $app = document.getElementById('app');
const IK = {
  cari: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  main: '<path d="M7 4.5v15l12-7.5z" class="x"/>',
  jeda: '<rect x="6" y="4.5" width="4.5" height="15" rx="1"/><rect x="13.5" y="4.5" width="4.5" height="15" rx="1"/>',
  next: '<path d="M5 5v14l10-7z"/><rect x="16.5" y="5" width="3" height="14" rx="1.2"/>',
  prev: '<path d="M19 5v14L9 12z"/><rect x="4.5" y="5" width="3" height="14" rx="1.2"/>',
  hati: '<path d="M12 20s-7-4.4-9-9.2C1.8 7.6 4 4.5 7.2 4.5c1.9 0 3.2 1 4.8 2.8 1.6-1.8 2.9-2.8 4.8-2.8 3.2 0 5.4 3.1 4.2 6.3C19 15.6 12 20 12 20z"/>',
  bawah: '<path d="m6 9 6 6 6-6"/>',
  acak: '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/>',
  ulang: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'
};
const ikon = (n, isi) => '<svg viewBox="0 0 24 24"' + (isi ? ' class="isi"' : '') + ' aria-hidden="true">' + IK[n] + '</svg>';

const state = { q: '', sumber: 'semua', lagu: [], galat: [], memuat: false, judul: 'Sedang populer', suka: {}, penuh: false, tampil: false, ukuran: '' };
let nomorCari = 0, tunda = 0;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const waktu = d => { d = Math.max(0, Math.floor(d || 0)); return Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0'); };
const kabarKecil = (t) => { const e = document.getElementById('toast'); e.textContent = t; e.classList.add('tampil'); clearTimeout(kabarKecil.t); kabarKecil.t = setTimeout(() => e.classList.remove('tampil'), 2600); };
const cov = (t, kelas) => t && t.cover ? '<img class="' + kelas + '" src="' + esc(t.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<div class="' + kelas + '"></div>';

// ------------------------------------------------------------------ layar masuk
function layarMasuk(pesan) {
  const link = CONFIG.DEUA_URL ? '<a class="tombol" href="' + esc(CONFIG.DEUA_URL) + '">Buka lewat Deua</a>' : '';
  $app.innerHTML = '<div class="masuk"><div class="kotak"><img src="icons/icon-192.png" alt="Deua Music">' +
    '<h1>Deua Music</h1><p>' + esc(pesan || 'Musik tanpa iklan untuk kelas DEUA. Masuk lewat aplikasi Deua untuk mulai mendengarkan.') + '</p>' + link + '</div></div>';
}

// ------------------------------------------------------------------ layar utama
function rangka() {
  const s = sesiSaatIni();
  $app.innerHTML =
    '<div class="bungkus">' +
      '<header class="atas"><img src="icons/icon-192.png" alt=""><h1>Deua Music</h1>' +
        '<span class="pengguna">' + esc(s.pengguna.nama) + '</span><button class="btn-teks" id="keluar">Keluar</button></header>' +
      '<div class="cari"><label>' + ikon('cari') + '<input id="q" type="search" placeholder="Cari lagu atau artis" autocomplete="off" enterkeyhint="search" value="' + esc(state.q) + '"></label>' +
        '<div class="chip-baris" id="chip"></div></div>' +
      '<div id="hasil"></div>' +
    '</div>' +
    '<div class="mini" id="mini"></div><div class="penuh" id="penuh"></div>';
  document.getElementById('keluar').onclick = () => { keluar(); P.jeda(); layarMasuk('Kamu sudah keluar. Buka lagi lewat aplikasi Deua untuk masuk.'); };
  const q = document.getElementById('q');
  q.addEventListener('input', () => { state.q = q.value; clearTimeout(tunda); tunda = setTimeout(muatLagu, 380); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(tunda); muatLagu(); q.blur(); } });
  gambarChip();
}

function gambarChip() {
  const el = document.getElementById('chip');
  if (!el) return;
  el.innerHTML = [['semua', 'Semua'], ['audius', 'Audius'], ['jamendo', 'Jamendo']].map(c =>
    '<button class="chip' + (state.sumber === c[0] ? ' on' : '') + '" data-s="' + c[0] + '">' + c[1] + '</button>').join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { state.sumber = b.dataset.s; gambarChip(); muatLagu(); });
}

async function muatLagu() {
  const ini = ++nomorCari, q = state.q.trim();
  state.memuat = true; state.judul = q ? 'Hasil pencarian' : 'Sedang populer';
  gambarHasil();
  const r = await kumpulkan(q ? 'cari' : 'populer', q, state.sumber);
  if (ini !== nomorCari) return;   // pencarian yang lebih baru sudah jalan
  state.memuat = false; state.lagu = r.lagu; state.galat = r.galat;
  gambarHasil();
}

function gambarHasil() {
  const el = document.getElementById('hasil');
  if (!el) return;
  const k = P.keadaan(), aktif = k.lagu ? k.lagu.kunci : '';
  let h = '';
  if (state.galat.length) h += '<div class="galat">' + state.galat.map(g => esc(g.sumber) + ' sedang tidak bisa dihubungi').join(' · ') + '</div>';
  if (state.memuat) h += '<div class="sedang">Memuat…</div>';
  else if (!state.lagu.length) h += '<div class="kosong">' + (state.q.trim() ? 'Tidak ada lagu yang cocok.' : 'Belum ada lagu untuk ditampilkan.') + '</div>';
  else {
    h += '<h2 class="judul">' + esc(state.judul) + '</h2><div class="daftar">' + state.lagu.map((t, i) =>
      '<div class="baris' + (t.kunci === aktif ? ' aktif' : '') + '" data-i="' + i + '" role="button" tabindex="0">' + cov(t, 'cov') +
      '<div class="info"><div class="j">' + esc(t.judul) + '</div><div class="a">' + esc(t.artis) + '</div></div>' +
      '<span class="meta">' + (t.durasi ? waktu(t.durasi) : '') + '</span>' +
      '<button class="hati' + (state.suka[t.kunci] ? ' on' : '') + '" data-h="' + i + '" aria-label="Suka">' + ikon('hati', state.suka[t.kunci]) + '</button></div>').join('') + '</div>';
  }
  el.innerHTML = h;
  el.querySelectorAll('.baris').forEach(b => {
    const mainkan = () => P.putar(state.lagu, +b.dataset.i);
    b.onclick = e => { if (e.target.closest('.hati')) return; mainkan(); };
    b.onkeydown = e => { if (e.key === 'Enter') mainkan(); };
  });
  el.querySelectorAll('.hati').forEach(b => b.onclick = e => { e.stopPropagation(); ubahSuka(state.lagu[+b.dataset.h]); });
}

async function ubahSuka(t) {
  if (!t) return;
  const nyala = !state.suka[t.kunci];
  if (nyala) state.suka[t.kunci] = 1; else delete state.suka[t.kunci];
  gambarHasil(); gambarPemutar();
  if (!(await setSuka(t, nyala))) {
    if (nyala) delete state.suka[t.kunci]; else state.suka[t.kunci] = 1;
    gambarHasil(); gambarPemutar(); kabarKecil('Gagal menyimpan. Coba lagi.');
  }
}

// ------------------------------------------------------------------ pemutar
function gambarPemutar() {
  const mini = document.getElementById('mini'), penuh = document.getElementById('penuh');
  if (!mini || !penuh) return;
  const k = P.keadaan(), t = k.lagu;
  if (!t) { mini.innerHTML = ''; penuh.classList.remove('buka'); return; }
  const persen = k.durasi ? Math.min(100, k.waktu / k.durasi * 100) : 0;
  const suka = !!state.suka[t.kunci];
  // mini
  const a = mini.firstElementChild;
  if (!a || a.dataset.k !== t.kunci) {
    mini.innerHTML = '<div data-k="' + esc(t.kunci) + '"><div class="baris-mini"><button class="buka" id="bukaPenuh" aria-label="Buka pemutar">' + cov(t, 'cov') +
      '<div style="min-width:0"><div class="j">' + esc(t.judul) + '</div><div class="a" id="miniA"></div></div></button>' +
      '<div class="kontrol"><button class="ik" id="mSebelum" aria-label="Sebelumnya">' + ikon('prev', true) + '</button>' +
      '<button class="ik" id="mMain" aria-label="Putar atau jeda"></button>' +
      '<button class="ik" id="mBerikut" aria-label="Berikutnya">' + ikon('next', true) + '</button></div></div>' +
      '<div class="garis-mini"><i id="mBar"></i></div></div>';
    document.getElementById('bukaPenuh').onclick = () => { state.penuh = true; gambarPemutar(); };
    document.getElementById('mSebelum').onclick = P.sebelum;
    document.getElementById('mMain').onclick = P.ganti;
    document.getElementById('mBerikut').onclick = P.berikut;
  }
  document.getElementById('miniA').textContent = k.galat || t.artis;
  document.getElementById('mMain').innerHTML = ikon(k.main ? 'jeda' : 'main', true);
  document.getElementById('mBar').style.width = persen + '%';
  // penuh (dibangun ulang hanya saat lagu berganti, selebihnya diperbarui)
  if (penuh.dataset.k !== t.kunci || penuh.dataset.s !== String(suka)) {
    const seekAktif = document.activeElement && document.activeElement.id === 'seek';
    if (!seekAktif) {
      penuh.dataset.k = t.kunci; penuh.dataset.s = String(suka);
      penuh.innerHTML = '<button class="ik tutup" id="tutup" aria-label="Tutup">' + ikon('bawah') + '</button>' +
        '<div class="tengah">' + cov(t, 'sampul') +
        '<div class="baris-judul"><div><div class="j">' + esc(t.judul) + '</div><div class="a">' + esc(t.artis) + '</div>' +
        '<div class="lisensi">' + esc(t.sumber === 'audius' ? 'Audius' : 'Jamendo') + (t.lisensi && t.lisensi !== 'Audius' ? ' · ' + esc(t.lisensi) : '') + '</div></div>' +
        '<button class="hati' + (suka ? ' on' : '') + '" id="pHati" aria-label="Suka">' + ikon('hati', suka) + '</button></div>' +
        '<input class="seek" id="seek" type="range" min="0" max="1000" value="0" aria-label="Posisi lagu">' +
        '<div class="waktu"><span id="wA">0:00</span><span id="wB">0:00</span></div>' +
        '<div class="kontrol-besar"><button class="ik" id="pAcak" aria-label="Acak">' + ikon('acak') + '</button>' +
        '<button class="ik" id="pSebelum" aria-label="Sebelumnya">' + ikon('prev', true) + '</button>' +
        '<button class="ik besar" id="pMain" aria-label="Putar atau jeda"></button>' +
        '<button class="ik" id="pBerikut" aria-label="Berikutnya">' + ikon('next', true) + '</button>' +
        '<button class="ik" id="pUlang" aria-label="Ulangi">' + ikon('ulang') + '</button></div></div>';
      document.getElementById('tutup').onclick = () => { state.penuh = false; gambarPemutar(); };
      document.getElementById('pHati').onclick = () => ubahSuka(t);
      document.getElementById('pSebelum').onclick = P.sebelum;
      document.getElementById('pMain').onclick = P.ganti;
      document.getElementById('pBerikut').onclick = P.berikut;
      document.getElementById('pAcak').onclick = P.ubahAcak;
      document.getElementById('pUlang').onclick = P.ubahUlang;
      const seek = document.getElementById('seek');
      seek.oninput = () => { const d = P.keadaan().durasi; document.getElementById('wA').textContent = waktu(seek.value / 1000 * d); };
      seek.onchange = () => P.loncat(seek.value / 1000 * P.keadaan().durasi);
    }
  }
  penuh.classList.toggle('buka', state.penuh);
  const seek = document.getElementById('seek');
  if (seek && document.activeElement !== seek) seek.value = Math.round(persen * 10);
  const set = (id, f) => { const e = document.getElementById(id); if (e) f(e); };
  if (document.activeElement !== seek) set('wA', e => e.textContent = waktu(k.waktu));
  set('wB', e => e.textContent = waktu(k.durasi));
  set('pMain', e => e.innerHTML = ikon(k.main ? 'jeda' : 'main', true));
  set('pAcak', e => e.classList.toggle('on', k.acak));
  set('pUlang', e => { e.classList.toggle('on', k.ulang !== 'tidak'); e.title = k.ulang === 'satu' ? 'Ulangi satu lagu' : (k.ulang === 'semua' ? 'Ulangi semua' : 'Tidak mengulang'); });
  // penanda lagu yang sedang diputar di daftar
  document.querySelectorAll('#hasil .baris').forEach(b => {
    const x = state.lagu[+b.dataset.i]; b.classList.toggle('aktif', !!x && x.kunci === t.kunci);
  });
}

let terakhirGambar = 0;
P.dengar(() => {
  const n = Date.now();
  if (n - terakhirGambar < 250 && P.keadaan().main) return;   // timeupdate cukup 4x per detik
  terakhirGambar = n;
  gambarPemutar();
  if (P.keadaan().galat) kabarKecil(P.keadaan().galat);
});

// ------------------------------------------------------------------ mulai
async function jalan() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY) { layarMasuk('Aplikasi belum dikonfigurasi. Isi js/config.js dulu.'); return; }
  $app.innerHTML = '<div class="masuk"><div class="sedang">Memuat…</div></div>';
  const r = await mulai();
  if (!r.sesi) { layarMasuk(r.galat); return; }
  rangka();
  ambilSuka().then(s => { state.suka = s; gambarHasil(); gambarPemutar(); });
  muatLagu();
}
// PWA yang sudah terbuka lalu dibuka lagi dari Deua (alamat hanya berganti bagian #): muat ulang agar token baru dipakai
window.addEventListener('hashchange', () => { if (/[#&]token=/.test(location.hash)) location.reload(); });
jalan();
