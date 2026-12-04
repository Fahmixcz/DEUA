// Aksi pengguna yang dipakai banyak halaman: suka, menu lagu, playlist, panel antrean.
import { esc, waktu, ikon, cov, kabarKecil, bukaSheet, isiSheet, tutupSheet, jenisSheet } from './ui.js';
import * as P from './player.js';
import * as DB from './db.js';
import { S } from './state.js';
import * as OFF from './offline.js';

// ---------------- Suka ----------------
export function segarkanHati() {
  document.querySelectorAll('.hati[data-k]').forEach(b => {
    const on = !!S.suka[b.dataset.k];
    b.classList.toggle('on', on);
    b.innerHTML = ikon('hati', on);
  });
}

export async function ubahSuka(t) {
  if (!t) return;
  const nyala = !S.suka[t.kunci];
  if (nyala) S.suka[t.kunci] = 1; else delete S.suka[t.kunci];
  segarkanHati(); S.segarPemutar();
  if (!(await DB.setSuka(t, nyala))) {
    if (nyala) delete S.suka[t.kunci]; else S.suka[t.kunci] = 1;
    segarkanHati(); S.segarPemutar(); kabarKecil('Gagal menyimpan. Coba lagi.');
    return;
  }
  if (S.view === 'perpus' && S.tab === 'suka') S.render();
}

// ---------------- Playlist (cache) ----------------
export async function ambilPlaylist(paksa) {
  if (!S.playlist || paksa) S.playlist = await DB.daftarPlaylist();
  return S.playlist;
}

// ---------------- Menu lagu ----------------
const item = (id, ik, teks, bahaya) => '<button class="menu-item' + (bahaya ? ' bahaya' : '') + '" data-a="' + id + '">' + ikon(ik) + '<span>' + teks + '</span></button>';
const kepala = t => '<div class="sheet-kepala">' + cov(t, 'cov') + '<div class="info"><div class="j">' + esc(t.judul) + '</div><div class="a">' + esc(t.artis) + '</div></div></div>';

// konteks: { playlistId } bila lagu sedang dilihat di dalam sebuah playlist
export function menuLagu(t, konteks) {
  konteks = konteks || {};
  const k = bukaSheet(kepala(t) + '<div class="menu">' +
    item('sel', 'selanjutnya', 'Putar selanjutnya') +
    item('ant', 'antrean', 'Tambah ke antrean') +
    item('pl', 'tambah', 'Tambah ke playlist') +
    item('suka', 'hati', S.suka[t.kunci] ? 'Hapus dari Disukai' : 'Tambah ke Disukai') +
    (OFF.bisaOffline(t) ? (OFF.adaOffline(t.kunci) ? item('offHapus', 'cekbulat', 'Hapus dari offline') : item('off', 'unduh', 'Simpan offline')) : '') +
    (konteks.playlistId ? item('hapus', 'hapus', 'Hapus dari playlist', true) : '') +
    (konteks.unggahan ? item('hapusUnggah', 'hapus', 'Hapus unggahan', true) : '') + '</div>', 'menu');
  k.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'sel') { tutupSheet(); kabarKecil(P.putarSelanjutnya(t) === 'mulai' ? 'Memutar lagu' : 'Diputar selanjutnya'); }
    else if (a === 'ant') { tutupSheet(); kabarKecil(P.tambahAntrean(t) === 'mulai' ? 'Memutar lagu' : 'Ditambahkan ke antrean'); }
    else if (a === 'pl') pilihPlaylist(t);
    else if (a === 'suka') { tutupSheet(); ubahSuka(t); }
    else if (a === 'off') { tutupSheet(); simpanOfflineLagu(t); }
    else if (a === 'offHapus') { tutupSheet(); try { await OFF.hapus(t.kunci); kabarKecil('Dihapus dari offline'); } catch (e) { kabarKecil(e.message); } S.render(); }
    else if (a === 'hapusUnggah') {
      tutupSheet();
      konfirmasi('Hapus unggahan?', '"' + t.judul + '" akan dihapus dari Deua Music, termasuk dari playlist dan Disukai semua orang.', 'Hapus', async () => {
        try { await DB.hapusUnggahan(t); kabarKecil('Unggahan dihapus'); S.render(); } catch (e) { kabarKecil(e.message); }
      });
    }
    else if (a === 'hapus') {
      tutupSheet();
      try { await DB.hapusDariPlaylist(konteks.playlistId, t); kabarKecil('Dihapus dari playlist'); S.playlist = null; S.render(); }
      catch (e) { kabarKecil(e.message); }
    }
  });
}

// ---------------- Pilih playlist untuk menambah lagu ----------------
export async function pilihPlaylist(t) {
  const k = bukaSheet(kepala(t) + '<div class="sedang">Memuat playlist…</div>', 'pilih');
  let daftar;
  try { daftar = await ambilPlaylist(true); } catch (e) { isiSheet(kepala(t) + '<div class="galat">Playlist tidak bisa dimuat. Coba lagi.</div>'); return; }
  if (jenisSheet() !== 'pilih') return;   // pengguna sudah menutup lembar
  const h = kepala(t) + '<button class="menu-item" data-baru="1">' + ikon('tambah') + '<span>Playlist baru</span></button>' +
    (daftar.length ? '<h3 class="sub">Playlist kamu</h3><div class="menu">' + daftar.map(p =>
      '<button class="menu-item" data-p="' + p.id + '">' + cov({ cover: p.cover }, 'cov kecil') + '<span>' + esc(p.judul) + '<small>' + p.jumlah + ' lagu</small></span></button>').join('') + '</div>' : '');
  const el = isiSheet(h);
  const tambah = async p => {
    try {
      const r = await DB.tambahKePlaylist(p, t);
      if (r === 'ada') kabarKecil('Lagu sudah ada di "' + p.judul + '"');
      else { p.jumlah++; kabarKecil('Ditambahkan ke "' + p.judul + '"'); if (S.view === 'playlist' && S.pid === p.id) S.render(); }
    } catch (e) { kabarKecil(e.message); }
  };
  el.querySelector('[data-baru]').onclick = () => formPlaylist(null, p => tambah(p));
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const p = daftar.find(x => String(x.id) === b.dataset.p); tutupSheet(); if (p) tambah(p); });
}

// ---------------- Buat / ubah playlist ----------------
export function formPlaylist(pl, setelah) {
  const k = bukaSheet('<h3 class="sub besar">' + (pl ? 'Ubah playlist' : 'Playlist baru') + '</h3>' +
    '<form id="fPl" class="form"><label>Judul<input id="plJudul" maxlength="80" required autocomplete="off" value="' + esc(pl ? pl.judul : '') + '" placeholder="Contoh: Santai sore"></label>' +
    '<label>Deskripsi (opsional)<textarea id="plDesk" maxlength="300" rows="3" placeholder="Tentang playlist ini">' + esc(pl ? pl.deskripsi : '') + '</textarea></label>' +
    '<div class="aksi-baris"><button type="button" class="tombol-pel" id="plBatal">Batal</button><button type="submit" class="tombol" id="plSimpan">' + (pl ? 'Simpan' : 'Buat') + '</button></div></form>', 'form');
  const f = k.querySelector('#fPl');
  k.querySelector('#plBatal').onclick = tutupSheet;
  setTimeout(() => { const j = k.querySelector('#plJudul'); if (j) j.focus(); }, 30);
  f.onsubmit = async e => {
    e.preventDefault();
    const judul = k.querySelector('#plJudul').value.trim(), desk = k.querySelector('#plDesk').value.trim();
    if (!judul) { kabarKecil('Judul playlist belum diisi.'); return; }
    const tombol = k.querySelector('#plSimpan'); tombol.disabled = true;
    try {
      let p;
      if (pl) { await DB.ubahPlaylist(pl.id, judul, desk); pl.judul = judul; pl.deskripsi = desk; p = pl; }
      else p = await DB.buatPlaylist(judul, desk);
      S.playlist = null;
      tutupSheet();
      kabarKecil(pl ? 'Playlist diperbarui' : 'Playlist dibuat');
      if (setelah) await setelah(p);
      S.render();
    } catch (er) { tombol.disabled = false; kabarKecil(er.message); }
  };
}

// ---------------- Konfirmasi ----------------
export function konfirmasi(judul, ket, labelYa, onYa) {
  const k = bukaSheet('<h3 class="sub besar">' + esc(judul) + '</h3><p class="ket">' + esc(ket) + '</p>' +
    '<div class="aksi-baris"><button class="tombol-pel" id="kBatal">Batal</button><button class="tombol bahaya" id="kYa">' + esc(labelYa) + '</button></div>', 'konfirmasi');
  k.querySelector('#kBatal').onclick = tutupSheet;
  k.querySelector('#kYa').onclick = () => { tutupSheet(); onYa(); };
}

export function hapusPlaylistTanya(pl) {
  konfirmasi('Hapus playlist?', '"' + pl.judul + '" akan dihapus. Lagu-lagunya tidak ikut hilang dari Deua Music.', 'Hapus', async () => {
    try {
      await DB.hapusPlaylist(pl.id);
      S.playlist = null; kabarKecil('Playlist dihapus');
      if (S.view === 'playlist') S.view = 'perpus';
      S.render();
    } catch (e) { kabarKecil(e.message); }
  });
}

// ---------------- Panel antrean ----------------
let tandaPanel = '';
export function panelAntrean() {
  const k = bukaSheet('', 'antrean');
  gambarPanel(true);
  return k;
}

// Dipanggil dari app.js tiap keadaan pemutar berubah; hanya menggambar ulang bila isi antrean berubah.
export function segarkanPanelAntrean() {
  if (jenisSheet() === 'antrean') gambarPanel(false);
}

function gambarPanel(paksa) {
  const st = P.keadaan(), tanda = st.i + '|' + st.antrean.length + '|' + st.antrean.map(t => t.kunci + (t.antri ? '*' : '')).join(',') + '|' + st.acak;
  if (!paksa && tanda === tandaPanel) return;
  tandaPanel = tanda;
  const baris = (t, i, adaHapus) => '<div class="baris" data-i="' + i + '" role="button" tabindex="0">' + cov(t, 'cov') +
    '<div class="info"><div class="j">' + esc(t.judul) + '</div><div class="a">' + esc(t.artis) + '</div></div>' +
    '<span class="meta">' + (t.durasi ? waktu(t.durasi) : '') + '</span>' +
    (adaHapus ? '<button class="hati hapus-q" data-h="' + i + '" aria-label="Hapus dari antrean">' + ikon('tutup') + '</button>' : '') + '</div>';
  let h = '<div class="sheet-judul"><h3 class="sub besar">Antrean</h3>' + ikon('antrean') + '</div>';
  if (!st.lagu) h += '<div class="kosong">Belum ada lagu yang diputar.</div>';
  else {
    h += '<h3 class="sub">Sedang diputar</h3><div class="daftar"><div class="baris aktif" data-now="1">' + cov(st.lagu, 'cov') +
      '<div class="info"><div class="j">' + esc(st.lagu.judul) + '</div><div class="a">' + esc(st.lagu.artis) + '</div></div></div></div>';
    let n = st.i + 1;
    const sel = [], lain = [];
    while (st.antrean[n] && st.antrean[n].antri) { sel.push(n); n++; }
    for (; n < st.antrean.length; n++) lain.push(n);
    if (sel.length) h += '<h3 class="sub">Diputar selanjutnya</h3><div class="daftar">' + sel.map(i => baris(st.antrean[i], i, true)).join('') + '</div>';
    if (lain.length) {
      h += '<div class="sub-baris"><h3 class="sub">Berikutnya</h3><button class="btn-teks" id="qBersih">Kosongkan</button></div>' +
        (st.acak ? '<p class="ket kecil">Acak aktif: lagu berikutnya dipilih acak dari daftar ini.</p>' : '') +
        '<div class="daftar">' + lain.map(i => baris(st.antrean[i], i, true)).join('') + '</div>';
    }
    if (!sel.length && !lain.length) h += '<div class="kosong">Tidak ada lagu berikutnya.<br>Tambahkan lewat menu lagu: "Putar selanjutnya".</div>';
  }
  const el = isiSheet(h);
  if (!el) return;
  el.querySelectorAll('.baris[data-i]').forEach(b => {
    const i = +b.dataset.i;
    b.onclick = e => { if (e.target.closest('.hapus-q')) return; P.lompatKe(i); };
  });
  el.querySelectorAll('.hapus-q').forEach(b => b.onclick = e => { e.stopPropagation(); P.hapusAntrean(+b.dataset.h); });
  const bersih = el.querySelector('#qBersih');
  if (bersih) bersih.onclick = () => P.bersihkanBerikut();
}

// ---------------- Timer Tidur ----------------
export function panelTidur() {
  const t = P.keadaan().tidur;
  const pil = (v, label) => '<button class="menu-item" data-t="' + v + '">' + ikon('bulan') + '<span>' + label + '</span></button>';
  const k = bukaSheet('<div class="sheet-judul"><h3 class="sub besar">Timer tidur</h3>' + ikon('bulan') + '</div>' +
    '<p class="ket">' + (t ? (t.lagu ? 'Musik berhenti setelah lagu ini selesai.' : 'Musik berhenti sekitar ' + Math.max(1, Math.ceil(t.sisa / 60)) + ' menit lagi.') : 'Musik berhenti sendiri dengan volume mengecil pelan-pelan.') + '</p>' +
    '<div class="menu">' + [5, 10, 15, 30, 45, 60].map(m => pil(m, m + ' menit')).join('') + pil('lagu', 'Setelah lagu ini selesai') +
    (t ? '<button class="menu-item bahaya" data-t="mati">' + ikon('tutup') + '<span>Matikan timer</span></button>' : '') + '</div>', 'tidur');
  k.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    const v = b.dataset.t;
    P.setTidur(v === 'mati' ? null : (v === 'lagu' ? 'lagu' : Number(v)));
    tutupSheet();
    kabarKecil(v === 'mati' ? 'Timer dimatikan' : (v === 'lagu' ? 'Berhenti setelah lagu ini' : 'Timer tidur ' + v + ' menit'));
  });
}

// ---------------- Simpan offline ----------------
export async function simpanOfflineLagu(t) {
  kabarKecil('Mengunduh "' + t.judul + '"…');
  try { const r = await OFF.simpan(t); kabarKecil(r === 'sudah' ? 'Sudah tersimpan offline' : 'Tersimpan offline'); }
  catch (e) { kabarKecil(e.message); }
  S.render();
}

// Unduh banyak lagu (isi playlist) berurutan dengan kemajuan dan tombol batal.
export async function simpanOfflineDaftar(lagu) {
  const bisa = lagu.filter(OFF.bisaOffline), baru = bisa.filter(t => !OFF.adaOffline(t.kunci)), dilewati = lagu.length - bisa.length;
  if (!bisa.length) { kabarKecil('Tidak ada lagu Deua atau Jamendo di daftar ini.'); return; }
  if (!baru.length) { kabarKecil('Semua lagu sudah tersimpan offline'); return; }
  let batal = false, ok = 0, gagal = 0, pesan = '', beruntun = 0, n = 0;
  const k = bukaSheet('', 'unduh');
  const gambar = selesai => {
    if (jenisSheet() !== 'unduh') return;
    const persen = Math.round(n / baru.length * 100);
    isiSheet('<h3 class="sub besar">' + (selesai ? 'Selesai' : 'Mengunduh…') + '</h3>' +
      '<div class="ib-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + persen + '"><i style="width:' + persen + '%"></i></div>' +
      '<p class="ket">' + (selesai ? ok + ' lagu tersimpan offline' + (dilewati ? ' · ' + dilewati + ' dilewati (Audius hanya online)' : '') + (gagal ? ' · ' + gagal + ' gagal' : '') + (pesan ? '. ' + esc(pesan) : '') : n + ' / ' + baru.length + ' lagu') + '</p>' +
      '<div class="aksi-baris"><button class="' + (selesai ? 'tombol' : 'tombol-pel') + '" id="uBatal">' + (selesai ? 'Tutup' : 'Batal') + '</button></div>');
    const b = document.getElementById('uBatal');
    if (b) b.onclick = () => { batal = true; tutupSheet(); };
  };
  gambar(false);
  for (const t of baru) {
    if (batal || jenisSheet() !== 'unduh') { batal = true; break; }
    try { await OFF.simpan(t); ok++; beruntun = 0; }
    catch (e) { gagal++; beruntun++; pesan = e.message; if (/penuh|ruang/i.test(e.message) || beruntun >= 3) { n++; break; } }
    n++; gambar(false);
  }
  if (jenisSheet() === 'unduh' && !batal) gambar(true);
  else if (batal && ok) kabarKecil(ok + ' lagu tersimpan offline');
  S.render();
}
