import { CONFIG } from './config.js';
import { mulai, keluar, sesiSaatIni, namaTerakhir } from './auth.js';
import * as OFF from './offline.js';
import { catatTautan, ambilTertunda, bersihkanHash, renderLihat } from './berbagi.js';
import { kumpulkan } from './sumber.js';
import * as P from './player.js';
import { ambilSuka } from './db.js';
import { S } from './state.js';
import { esc, waktu, ikon, cov, kabarKecil, sheetTerbuka } from './ui.js';
import { ubahSuka, pilihPlaylist, panelAntrean, segarkanPanelAntrean, panelTidur } from './aksi.js';
import { warnaSampul } from './warna.js';
import { ambilLirik, cariBaris } from './lirik.js';
import { daftarHtml, ikat } from './baris.js';
import { renderPerpus, renderPlaylist } from './perpus.js';
import { renderImpor } from './impor.js';
import { renderUnggah } from './unggah.js';

const $app = document.getElementById('app');
const cari = { q: '', sumber: 'semua', lagu: [], galat: [], memuat: false, judul: 'Sedang populer', dimuat: false };
let penuh = false, nomorCari = 0, tunda = 0;

// ------------------------------------------------------------------ layar masuk
function layarMasuk(pesan) {
  const link = CONFIG.DEUA_URL ? '<a class="tombol" href="' + esc(CONFIG.DEUA_URL) + '">Buka lewat Deua</a>' : '';
  $app.innerHTML = '<div class="masuk"><div class="kotak"><img src="icons/icon-192.png" alt="Deua Music">' +
    '<h1>Deua Music</h1><p>' + esc(pesan || 'Musik tanpa iklan untuk kelas DEUA. Buka lewat tombol Deua Music di aplikasi Deua untuk mulai mendengarkan.') + '</p>' + link + '</div></div>';
}

// ------------------------------------------------------------------ rangka
function sinkronLuring() { const e = document.getElementById('luring'); if (e) e.hidden = navigator.onLine !== false; }

function rangka() {
  const s = sesiSaatIni(), nama = s ? s.pengguna.nama : (namaTerakhir() || 'Mode offline');
  $app.innerHTML =
    '<div class="bungkus">' +
      '<header class="atas"><img src="icons/icon-192.png" alt=""><h1>Deua Music</h1>' +
        '<span class="pengguna">' + esc(nama) + '</span><button class="btn-teks" id="keluar">Keluar</button></header>' +
      '<div class="luring" id="luring" role="status" hidden>Kamu sedang offline. Hanya lagu yang tersimpan di perangkat yang bisa diputar.</div>' +
      '<main id="konten"></main>' +
    '</div>' +
    '<div class="mini" id="mini"></div>' +
    '<nav class="nav" id="nav"><button data-v="cari">' + ikon('rumah') + '<span>Beranda</span></button><button data-v="perpus">' + ikon('pustaka') + '<span>Perpustakaan</span></button></nav>' +
    '<div class="penuh" id="penuh"></div>';
  document.getElementById('keluar').onclick = () => { keluar(); P.jeda(); layarMasuk('Kamu sudah keluar. Buka lagi lewat aplikasi Deua untuk masuk.'); };
  document.querySelectorAll('#nav button').forEach(b => b.onclick = () => {
    const v = b.dataset.v;
    if (S.view === v) { window.scrollTo(0, 0); if (v === 'perpus') tampil(); return; }
    S.view = v; tampil(); window.scrollTo(0, 0);
  });
  sinkronLuring();
}

// ------------------------------------------------------------------ halaman aktif
function tampil() {
  const k = document.getElementById('konten');
  if (!k) return;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === (S.view === 'playlist' || S.view === 'impor' || S.view === 'unggah' || S.view === 'lihat' ? 'perpus' : S.view)));
  if (S.view === 'cari') {
    if (!k.querySelector('#q')) bangunCari(k);
    gambarHasil();
    if (!cari.dimuat) muatLagu();
  } else if (S.view === 'perpus') renderPerpus(k);
  else if (S.view === 'impor') renderImpor(k);
  else if (S.view === 'unggah') renderUnggah(k);
  else if (S.view === 'lihat') renderLihat(k, S.lid);
  else renderPlaylist(k, S.pid);
}
S.render = () => { if (S.view === 'cari') gambarHasil(); else tampil(); };

// ------------------------------------------------------------------ Beranda / pencarian
function bangunCari(k) {
  k.innerHTML = '<div class="cari"><label>' + ikon('cari') + '<input id="q" type="search" placeholder="Cari lagu atau artis" autocomplete="off" enterkeyhint="search" value="' + esc(cari.q) + '"></label>' +
    '<div class="chip-baris" id="chip"></div></div><div id="hasil"></div>';
  const q = k.querySelector('#q');
  q.addEventListener('input', () => { cari.q = q.value; clearTimeout(tunda); tunda = setTimeout(muatLagu, 380); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(tunda); muatLagu(); q.blur(); } });
  gambarChip();
}

function gambarChip() {
  const el = document.getElementById('chip');
  if (!el) return;
  el.innerHTML = [['semua', 'Semua'], ['deua', 'Deua'], ['audius', 'Audius'], ['jamendo', 'Jamendo']].map(c =>
    '<button class="chip' + (cari.sumber === c[0] ? ' on' : '') + '" data-s="' + c[0] + '">' + c[1] + '</button>').join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { cari.sumber = b.dataset.s; gambarChip(); muatLagu(); });
}

async function muatLagu() {
  const ini = ++nomorCari, q = cari.q.trim();
  cari.dimuat = true; cari.memuat = true; cari.judul = q ? 'Hasil pencarian' : 'Sedang populer';
  gambarHasil();
  const r = await kumpulkan(q ? 'cari' : 'populer', q, cari.sumber);
  if (ini !== nomorCari) return;   // pencarian yang lebih baru sudah jalan
  cari.memuat = false; cari.lagu = r.lagu; cari.galat = r.galat;
  gambarHasil();
}

function gambarHasil() {
  const el = document.getElementById('hasil');
  if (!el || S.view !== 'cari') return;
  let h = '';
  if (cari.galat.length) h += '<div class="galat">' + cari.galat.map(g => esc(g.sumber) + ' sedang tidak bisa dihubungi').join(' · ') + '</div>';
  if (cari.memuat) h += '<div class="sedang">Memuat…</div>';
  else if (!cari.lagu.length) h += '<div class="kosong">' + (cari.q.trim() ? 'Tidak ada lagu yang cocok.' : 'Belum ada lagu untuk ditampilkan.') + '</div>';
  else h += '<h2 class="judul">' + esc(cari.judul) + '</h2>' + daftarHtml(cari.lagu);
  el.innerHTML = h;
  ikat(el, cari.lagu, {});
}

// ------------------------------------------------------------------ lirik
let lirikBuka = false, lirikKunci = '', lirikData = null, lirikIdx = -1, lirikEls = [], lirikManual = 0, lirikPertama = true;

function ubahLirik() {
  lirikBuka = !lirikBuka;
  const t = P.keadaan().lagu;
  if (t) siapkanLirik(t);
}

// Dipanggil setiap kali pemutar penuh dibangun ulang (lagu/suka berganti) dan saat tombol Lirik ditekan.
function siapkanLirik(t) {
  const pe = document.getElementById('penuh'), box = document.getElementById('lirikBox'), tombol = document.getElementById('pLirik');
  if (!pe || !box) return;
  pe.classList.toggle('lirik', lirikBuka);
  if (tombol) { tombol.classList.toggle('on', lirikBuka); tombol.setAttribute('aria-pressed', String(lirikBuka)); }
  if (!lirikBuka) return;
  lirikIdx = -1; lirikPertama = true;
  if (lirikKunci === t.kunci && lirikData) { isiLirik(t); return; }
  lirikKunci = t.kunci; lirikData = null;
  box.innerHTML = '<div class="lr-info">Mencari lirik…</div>';
  ambilLirik(t).then(h => {
    const kini = P.keadaan().lagu;
    if (!kini || kini.kunci !== t.kunci) return;   // lagu sudah berganti
    lirikData = h; isiLirik(t);
  });
}

function isiLirik(t) {
  const box = document.getElementById('lirikBox'), h = lirikData;
  if (!box || !h) return;
  lirikEls = []; lirikIdx = -1; lirikPertama = true;
  if (h.status === 'galat') { box.innerHTML = '<div class="lr-info">Lirik tidak bisa dimuat sekarang.<br><button class="chip" id="lrUlang">Coba lagi</button></div>'; box.querySelector('#lrUlang').onclick = () => { lirikData = null; lirikKunci = ''; siapkanLirik(t); }; return; }
  if (h.status === 'kosong') { box.innerHTML = '<div class="lr-info">Lirik untuk lagu ini belum tersedia.</div>'; return; }
  const sumber = '<div class="lr-sumber">Lirik: ' + (h.sumber === 'Deua' ? 'dari pengunggah' : esc(h.sumber)) + (h.sinkron ? '' : ' · tidak tersinkron') + '</div>';
  box.innerHTML = '<div class="lr-isi' + (h.sinkron ? '' : ' polos') + '">' + h.baris.map((b, i) => h.sinkron
    ? '<button class="lr" data-i="' + i + '" data-t="' + b.t + '">' + esc(b.s) + '</button>' : '<p class="lr">' + esc(b.s) + '</p>').join('') + '</div>' + sumber;
  lirikEls = Array.from(box.querySelectorAll('button.lr'));
  box.scrollTop = 0;
  const tahan = () => { lirikManual = Date.now() + 3500; };   // pengguna menggulir sendiri: jangan tarik balik dulu
  box.onwheel = tahan; box.ontouchmove = tahan; box.onpointerdown = tahan;
  box.onclick = e => {
    const b = e.target.closest('button.lr'); if (!b) return;
    lirikManual = 0;
    P.loncat(Number(b.dataset.t));   // click-to-seek
    if (!P.keadaan().main) P.lanjut();
    tandaiLirik(Number(b.dataset.t) + 0.01);
  };
  tandaiLirik(P.keadaan().waktu);
}

function tandaiLirik(w) {
  const h = lirikData, box = document.getElementById('lirikBox');
  if (!h || h.status !== 'ok' || !h.sinkron || !box || !lirikEls.length) return;
  const idx = cariBaris(h.baris, w + 0.2);   // sedikit mendahului supaya baris menyala tepat saat dinyanyikan
  if (idx === lirikIdx) return;
  const lama = lirikIdx; lirikIdx = idx;
  if (lama >= 0 && lirikEls[lama]) lirikEls[lama].classList.remove('on');
  lirikEls.forEach((e, i) => e.classList.toggle('lalu', i < idx));
  const el = lirikEls[idx];
  if (!el) return;
  el.classList.add('on');
  if (Date.now() < lirikManual) return;
  const top = el.offsetTop - box.clientHeight * 0.38 + el.offsetHeight / 2;
  const kurang = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({ top: Math.max(0, top), behavior: lirikPertama || kurang ? 'auto' : 'smooth' });
  lirikPertama = false;
}

// ------------------------------------------------------------------ pemutar
function gambarPemutar() {
  const mini = document.getElementById('mini'), pe = document.getElementById('penuh');
  if (!mini || !pe) return;
  const k = P.keadaan(), t = k.lagu;
  document.body.classList.toggle('memutar', !!(t && k.main));   // animasi equalizer hanya saat berbunyi
  if (!t) { mini.innerHTML = ''; pe.classList.remove('buka'); return; }
  const persen = k.durasi ? Math.min(100, k.waktu / k.durasi * 100) : 0;
  const suka = !!S.suka[t.kunci];
  const sisa = Math.max(0, k.antrean.length - k.i - 1);
  // mini
  const a = mini.firstElementChild;
  if (!a || a.dataset.k !== t.kunci) {
    mini.innerHTML = '<div data-k="' + esc(t.kunci) + '"><div class="baris-mini"><button class="buka" id="bukaPenuh" aria-label="Buka pemutar">' + cov(t, 'cov') +
      '<div style="min-width:0"><div class="j">' + esc(t.judul) + '</div><div class="a" id="miniA"></div></div></button>' +
      '<div class="kontrol"><button class="ik" id="mSebelum" aria-label="Sebelumnya">' + ikon('prev') + '</button>' +
      '<button class="ik" id="mMain" aria-label="Putar atau jeda"></button>' +
      '<button class="ik" id="mBerikut" aria-label="Berikutnya">' + ikon('next') + '</button></div></div>' +
      '<div class="garis-mini"><i id="mBar"></i></div></div>';
    document.getElementById('bukaPenuh').onclick = () => { penuh = true; gambarPemutar(); };
    document.getElementById('mSebelum').onclick = P.sebelum;
    document.getElementById('mMain').onclick = P.ganti;
    document.getElementById('mBerikut').onclick = P.berikut;
  }
  document.getElementById('miniA').textContent = k.galat || t.artis;
  document.getElementById('mMain').innerHTML = ikon(k.main ? 'jeda' : 'main');
  document.getElementById('mBar').style.width = persen + '%';
  // penuh (dibangun ulang hanya saat lagu/suka berganti, selebihnya diperbarui)
  if (pe.dataset.k !== t.kunci || pe.dataset.s !== String(suka)) {
    const seekAktif = document.activeElement && document.activeElement.id === 'seek';
    if (!seekAktif) {
      pe.dataset.k = t.kunci; pe.dataset.s = String(suka);
      pe.innerHTML = (t.cover ? '<img class="latar-img" src="' + esc(t.cover) + '" alt="" referrerpolicy="no-referrer">' : '') +
        '<button class="ik tutup" id="tutup" aria-label="Tutup">' + ikon('bawah') + '</button>' +
        '<div class="tengah">' + cov(t, 'sampul') +
        '<div class="baris-judul"><div><div class="j">' + esc(t.judul) + '</div><div class="a">' + esc(t.artis) + '</div>' +
        '<div class="lisensi">' + esc(t.sumber === 'audius' ? 'Audius' : (t.sumber === 'jamendo' ? 'Jamendo' : 'Deua')) + (t.lisensi && t.lisensi !== 'Audius' ? ' · ' + esc(t.lisensi) : '') + '</div></div>' +
        '<button class="hati" id="pTambah" aria-label="Tambah ke playlist">' + ikon('tambah') + '</button>' +
        '<button class="hati' + (suka ? ' on' : '') + '" id="pHati" data-k="' + esc(t.kunci) + '" aria-label="Suka">' + ikon('hati', suka) + '</button></div>' +
        '<div class="lirik-box" id="lirikBox" aria-live="polite"></div>' +
        '<input class="seek" id="seek" type="range" min="0" max="1000" value="0" aria-label="Posisi lagu">' +
        '<div class="waktu"><span id="wA">0:00</span><span id="wB">0:00</span></div>' +
        '<div class="kontrol-besar"><button class="ik" id="pAcak" aria-label="Acak">' + ikon('acak') + '</button>' +
        '<button class="ik" id="pSebelum" aria-label="Sebelumnya">' + ikon('prev') + '</button>' +
        '<button class="ik besar" id="pMain" aria-label="Putar atau jeda"></button>' +
        '<button class="ik" id="pBerikut" aria-label="Berikutnya">' + ikon('next') + '</button>' +
        '<button class="ik" id="pUlang" aria-label="Ulangi">' + ikon('ulang') + '</button></div>' +
        '<div class="alat"><button class="chip" id="pLirik" aria-pressed="false">' + ikon('lirik') + ' Lirik</button><button class="chip" id="pAntrean">' + ikon('antrean') + ' <span id="pAntreanT"></span></button>' +
        '<button class="chip" id="pTidur">' + ikon('bulan') + ' <span id="pTidurT"></span></button></div></div>';
      document.getElementById('tutup').onclick = () => { penuh = false; gambarPemutar(); };
      document.getElementById('pHati').onclick = () => ubahSuka(P.keadaan().lagu);
      document.getElementById('pTambah').onclick = () => pilihPlaylist(P.keadaan().lagu);
      document.getElementById('pSebelum').onclick = P.sebelum;
      document.getElementById('pMain').onclick = P.ganti;
      document.getElementById('pBerikut').onclick = P.berikut;
      document.getElementById('pAcak').onclick = P.ubahAcak;
      document.getElementById('pUlang').onclick = P.ubahUlang;
      document.getElementById('pAntrean').onclick = panelAntrean;
      document.getElementById('pTidur').onclick = panelTidur;
      document.getElementById('pLirik').onclick = ubahLirik;
      siapkanLirik(t);
      warnaSampul(t).then(w => {   // latar mengikuti warna sampul; berganti halus lewat transisi CSS
        const kini = P.keadaan().lagu;
        if (kini && kini.kunci === t.kunci) {
          pe.style.setProperty('--w1', w.a); pe.style.setProperty('--w2', w.b);
          const r = document.documentElement.style; r.setProperty('--amb1', w.a); r.setProperty('--amb2', w.b);   // cahaya ambien seluruh aplikasi
        }
      });
      const seek = document.getElementById('seek');
      seek.oninput = () => { document.getElementById('wA').textContent = waktu(seek.value / 1000 * P.keadaan().durasi); };
      seek.onchange = () => P.loncat(seek.value / 1000 * P.keadaan().durasi);
    }
  }
  pe.classList.toggle('buka', penuh);
  const seek = document.getElementById('seek');
  if (seek && document.activeElement !== seek) seek.value = Math.round(persen * 10);
  const set = (id, f) => { const e = document.getElementById(id); if (e) f(e); };
  if (document.activeElement !== seek) set('wA', e => e.textContent = waktu(k.waktu));
  set('wB', e => e.textContent = waktu(k.durasi));
  set('pMain', e => e.innerHTML = ikon(k.main ? 'jeda' : 'main'));
  set('pAcak', e => e.classList.toggle('on', k.acak));
  set('pUlang', e => { e.classList.toggle('on', k.ulang !== 'tidak'); e.title = k.ulang === 'satu' ? 'Ulangi satu lagu' : (k.ulang === 'semua' ? 'Ulangi semua' : 'Tidak mengulang'); });
  set('pAntreanT', e => e.textContent = 'Antrean' + (sisa ? ' · ' + sisa : ''));
  set('pTidurT', e => { e.textContent = 'Timer' + (k.tidur ? ' · ' + (k.tidur.lagu ? 'akhir lagu' : Math.max(1, Math.ceil(k.tidur.sisa / 60)) + ' mnt') : ''); e.parentNode.classList.toggle('on', !!k.tidur); });
  if (lirikBuka) tandaiLirik(k.waktu);
  // penanda lagu yang sedang diputar di daftar
  document.querySelectorAll('#konten .baris[data-k]').forEach(b => b.classList.toggle('aktif', b.dataset.k === t.kunci));
}
S.segarPemutar = gambarPemutar;

let terakhirGambar = 0;
P.dengar(() => {
  const n = Date.now();
  if (n - terakhirGambar < 250 && P.keadaan().main) { return; }   // timeupdate cukup 4x per detik
  terakhirGambar = n;
  gambarPemutar();
  if (sheetTerbuka()) segarkanPanelAntrean();
  if (P.keadaan().galat) kabarKecil(P.keadaan().galat);
});

// ------------------------------------------------------------------ mulai
async function jalan() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY) { layarMasuk('Aplikasi belum dikonfigurasi. Isi js/config.js dulu.'); return; }
  $app.innerHTML = '<div class="masuk"><div class="sedang">Memuat…</div></div>';
  catatTautan();   // tautan #playlist=ID disimpan dulu; login menghapus isi "#"
  const r = await mulai();
  await OFF.mulai();
  if (!r.sesi) {
    // Tanpa sesi tetapi sedang offline dan ada lagu tersimpan: tetap bisa mendengarkan.
    if (navigator.onLine === false && Object.keys(OFF.tersimpan).length) {
      S.luring = true; S.view = 'perpus'; S.tab = 'offline';
      rangka(); tampil();
      return;
    }
    layarMasuk(r.galat); return;
  }
  bersihkanHash();
  rangka();
  const buka = ambilTertunda();
  if (buka) { S.view = 'lihat'; S.lid = buka; }
  else if (navigator.onLine === false) { S.view = 'perpus'; S.tab = 'offline'; }
  tampil();
  ambilSuka().then(s => { Object.assign(S.suka, s); S.render(); gambarPemutar(); }).catch(() => {});
}

// PWA yang sudah terbuka lalu dibuka lagi dari Deua (alamat hanya berganti bagian #): token baru → muat ulang;
// tautan playlist → langsung buka pratinjau.
window.addEventListener('hashchange', () => {
  if (/[#&]token=/.test(location.hash)) { location.reload(); return; }
  const id = catatTautan();
  if (id && sesiSaatIni()) { ambilTertunda(); bersihkanHash(); S.view = 'lihat'; S.lid = id; tampil(); window.scrollTo(0, 0); }
});
window.addEventListener('offline', () => { sinkronLuring(); kabarKecil('Kamu offline. Lagu tersimpan tetap bisa diputar.'); });
window.addEventListener('online', () => { if (S.luring) { location.reload(); return; } sinkronLuring(); kabarKecil('Kembali online'); });
jalan();
