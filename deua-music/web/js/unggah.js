// Halaman "Unggah lagu": audio karya sendiri / karya teman kelas / berlisensi bebas → Supabase Storage → tabel lagu (sumber 'deua').
import { sesiSaatIni } from './auth.js';
import { esc, waktu, ikon, kabarKecil } from './ui.js';
import * as DB from './db.js';
import { S } from './state.js';

const BATAS_AUDIO = 15 * 1024 * 1024;
const BATAS_LIRIK = 20000;
const BATAS_GAMBAR = 12 * 1024 * 1024;   // sebelum dikecilkan
const TIPE = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/opus', wav: 'audio/wav', flac: 'audio/flac', webm: 'audio/webm' };
const LISENSI = [
  ['sendiri', 'Karya saya sendiri', 'Karya sendiri'],
  ['teman', 'Karya teman kelas (saya sudah izin)', 'Karya teman kelas'],
  ['cc', 'Berlisensi Creative Commons / bebas hak cipta', 'Creative Commons']
];

const baru = () => ({ audio: null, durasi: 0, judul: '', artis: '', sampul: null, sampulUrl: '', lirik: '', lisensi: '', ket: '', setuju: false, galat: '', kerja: false, persen: 0, tahap: '' });
let F = baru(), host = null, urlPratinjau = '';

const ekstensi = nama => { const m = /\.([a-z0-9]{2,5})$/i.exec(nama || ''); return m ? m[1].toLowerCase() : ''; };
const bersihkanNama = nama => String(nama || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

// Baca durasi sekaligus memastikan berkas memang audio yang bisa diputar.
function bacaDurasi(berkas) {
  return new Promise((ok, gagal) => {
    const a = new Audio(), u = URL.createObjectURL(berkas);
    const selesai = () => { URL.revokeObjectURL(u); a.removeAttribute('src'); };
    const t = setTimeout(() => { selesai(); gagal(new Error('x')); }, 12000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => { clearTimeout(t); const d = a.duration; selesai(); isFinite(d) && d > 0 ? ok(Math.round(d)) : gagal(new Error('x')); };
    a.onerror = () => { clearTimeout(t); selesai(); gagal(new Error('x')); };
    a.src = u;
  });
}

// Kecilkan sampul (maks 600 px, JPEG) supaya hemat penyimpanan.
function kecilkanGambar(berkas) {
  return new Promise((ok, gagal) => {
    const u = URL.createObjectURL(berkas), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(u);
      const sisi = Math.min(img.naturalWidth, img.naturalHeight);
      if (!sisi) { gagal(new Error('x')); return; }
      const ukuran = Math.min(600, sisi), c = document.createElement('canvas');
      c.width = c.height = ukuran;
      const sx = (img.naturalWidth - sisi) / 2, sy = (img.naturalHeight - sisi) / 2;   // potong persegi di tengah
      c.getContext('2d').drawImage(img, sx, sy, sisi, sisi, 0, 0, ukuran, ukuran);
      c.toBlob(b => b ? ok(b) : gagal(new Error('x')), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(u); gagal(new Error('x')); };
    img.src = u;
  });
}

export function renderUnggah(el) { host = el; tulis(el); }
const gambar = () => { if (host && host.isConnected && S.view === 'unggah') tulis(host); };
const siap = () => !!(F.lirik.length <= BATAS_LIRIK && F.audio && F.judul.trim() && F.artis.trim() && F.lisensi && F.setuju && !F.kerja);

function tulis(el) {
  const l = LISENSI.map(x => '<label class="ug-opsi' + (F.lisensi === x[0] ? ' on' : '') + '"><input type="radio" name="lis" value="' + x[0] + '"' + (F.lisensi === x[0] ? ' checked' : '') + (F.kerja ? ' disabled' : '') + '><span>' + x[1] + '</span></label>').join('');
  const dis = F.kerja ? ' disabled' : '';
  el.innerHTML = '<button class="btn-kembali" id="ugKembali">' + ikon('kembali') + ' Perpustakaan</button><h2 class="halaman">Unggah lagu</h2>' +
    '<p class="ket">Hanya untuk karya sendiri, karya teman kelas (dengan izin), atau lagu berlisensi bebas. Lagu akan bisa didengar semua pengguna Deua Music.</p>' +
    '<div class="form">' +
    '<label class="ug-berkas">' + '<input id="ugAudio" type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac"' + dis + '><span>' + (F.audio ? esc(F.audio.name) + ' · ' + waktu(F.durasi) + ' · ' + (F.audio.size / 1048576).toFixed(1) + ' MB' : 'Pilih file audio (MP3, M4A, OGG, WAV, FLAC · maks 15 MB)') + '</span></label>' +
    '<div class="ug-baris2"><label class="ug-sampul"><input id="ugSampul" type="file" accept="image/jpeg,image/png,image/webp"' + dis + '>' +
      (F.sampulUrl ? '<img src="' + esc(F.sampulUrl) + '" alt="Sampul">' : '<span>+ Sampul<br>(opsional)</span>') + '</label>' +
    '<div class="ug-kolom"><label>Judul<input id="ugJudul" maxlength="120" autocomplete="off" value="' + esc(F.judul) + '"' + dis + '></label>' +
    '<label>Artis / pencipta<input id="ugArtis" maxlength="120" autocomplete="off" value="' + esc(F.artis) + '"' + dis + '></label></div></div>' +
    '<div class="ug-lirik"><label>Lirik (opsional)<textarea id="ugLirik" rows="4" placeholder="Tempel lirik. Format LRC ([00:12.50] baris) akan tampil menyala mengikuti lagu; teks biasa tampil tanpa sinkron." ' + dis.trim() + '>' + esc(F.lirik) + '</textarea></label>' +
      '<label class="ug-file">Atau pilih file .lrc / .txt<input id="ugLrc" type="file" accept=".lrc,.txt,text/plain"' + dis + '></label>' +
      (F.lirik.length > BATAS_LIRIK ? '<div class="galat">Lirik terlalu panjang (maks 20.000 karakter).</div>' : '') + '</div>' +
    '<div class="ug-lis"><div class="ug-judul">Status hak cipta</div>' + l +
      (F.lisensi === 'cc' ? '<label>Jenis lisensi (opsional)<input id="ugKet" maxlength="40" autocomplete="off" placeholder="mis. CC BY 4.0" value="' + esc(F.ket) + '"' + dis + '></label>' : '') + '</div>' +
    '<label class="ug-setuju"><input id="ugSetuju" type="checkbox"' + (F.setuju ? ' checked' : '') + dis + '><span>Saya menyatakan lagu ini adalah karya saya sendiri, karya teman kelas yang sudah mengizinkan, atau berlisensi bebas (Creative Commons) sehingga boleh dibagikan. Saya bertanggung jawab atas unggahan ini.</span></label>' +
    '</div>' + (F.galat ? '<div class="galat">' + esc(F.galat) + '</div>' : '') +
    (F.kerja ? '<div class="ib-kartu"><div class="ket">' + esc(F.tahap) + '</div><div class="ib-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(F.persen * 100) + '"><i style="width:' + Math.round(F.persen * 100) + '%"></i></div></div>' : '') +
    '<button class="tombol ib-penuh" id="ugKirim"' + (siap() ? '' : ' disabled') + '>' + (F.kerja ? 'Mengunggah…' : 'Unggah lagu') + '</button>';
  ikat(el);
}

function ikat(el) {
  const q = s => el.querySelector(s);
  q('#ugKembali').onclick = () => { if (F.kerja) { kabarKecil('Tunggu unggahan selesai dulu.'); return; } S.view = 'perpus'; S.tab = 'unggah'; S.render(); window.scrollTo(0, 0); };
  const segar = () => { const b = q('#ugKirim'); if (b) b.disabled = !siap(); };
  q('#ugJudul').oninput = e => { F.judul = e.target.value; segar(); };
  q('#ugArtis').oninput = e => { F.artis = e.target.value; segar(); };
  q('#ugLirik').oninput = e => { F.lirik = e.target.value; segar(); };
  q('#ugLrc').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > 200 * 1024) { F.galat = 'File lirik terlalu besar (maks 200 KB).'; tulis(el); return; }
    try { F.lirik = (await f.text()).replace(/^\uFEFF/, '').slice(0, BATAS_LIRIK + 1); F.galat = ''; } catch (er) { F.galat = 'File lirik tidak bisa dibaca.'; }
    tulis(el);
  };
  const ket = q('#ugKet'); if (ket) ket.oninput = e => { F.ket = e.target.value; };
  q('#ugSetuju').onchange = e => { F.setuju = e.target.checked; segar(); };
  el.querySelectorAll('input[name=lis]').forEach(r => r.onchange = () => { F.lisensi = r.value; tulis(el); });
  q('#ugAudio').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    F.galat = '';
    const ext = ekstensi(f.name);
    if (!TIPE[ext] && !/^audio\//.test(f.type)) { F.galat = 'Pilih file audio (MP3, M4A, OGG, WAV, atau FLAC).'; tulis(el); return; }
    if (f.size > BATAS_AUDIO) { F.galat = 'File terlalu besar. Maksimal 15 MB.'; tulis(el); return; }
    try { F.durasi = await bacaDurasi(f); } catch (er) { F.galat = 'File ini tidak bisa dibaca sebagai audio. Coba format lain.'; tulis(el); return; }
    F.audio = f;
    if (!F.judul.trim()) F.judul = bersihkanNama(f.name);
    if (!F.artis.trim()) { const s = sesiSaatIni(); F.artis = s ? s.pengguna.nama : ''; }
    tulis(el);
  };
  q('#ugSampul').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    F.galat = '';
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > BATAS_GAMBAR) { F.galat = 'Sampul harus gambar JPG, PNG, atau WebP (maks 12 MB).'; tulis(el); return; }
    try {
      const b = await kecilkanGambar(f);
      if (urlPratinjau) URL.revokeObjectURL(urlPratinjau);
      urlPratinjau = URL.createObjectURL(b); F.sampul = b; F.sampulUrl = urlPratinjau;
    } catch (er) { F.galat = 'Gambar tidak bisa dibaca.'; }
    tulis(el);
  };
  q('#ugKirim').onclick = kirim;
}

async function kirim() {
  if (!siap()) return;
  const s = sesiSaatIni();
  if (!s) { F.galat = 'Sesi berakhir. Buka lagi lewat aplikasi Deua.'; gambar(); return; }
  const lis = LISENSI.find(x => x[0] === F.lisensi);
  const lisensi = lis[2] + (F.lisensi === 'cc' && F.ket.trim() ? ' · ' + F.ket.trim().slice(0, 40) : '');
  const id = uuid(), ext = TIPE[ekstensi(F.audio.name)] ? ekstensi(F.audio.name) : 'mp3';
  const jalurAudio = s.pengguna.id + '/' + id + '.' + ext, jalurSampul = F.sampul ? s.pengguna.id + '/' + id + '.jpg' : '';
  F.kerja = true; F.galat = ''; F.persen = 0; F.tahap = 'Mengunggah audio…'; gambar();
  const diunggah = [];
  try {
    const bagian = F.sampul ? 0.85 : 1;
    await DB.unggahBerkas('audio', jalurAudio, F.audio, TIPE[ext] || 'audio/mpeg', p => { F.persen = p * bagian; gambar(); });
    diunggah.push(['audio', jalurAudio]);
    if (F.sampul) {
      F.tahap = 'Mengunggah sampul…'; gambar();
      await DB.unggahBerkas('sampul', jalurSampul, F.sampul, 'image/jpeg', null);
      diunggah.push(['sampul', jalurSampul]);
    }
    F.persen = 1; F.tahap = 'Menyimpan…'; gambar();
    await DB.simpanUnggahan({ idSumber: id, judul: F.judul.trim(), artis: F.artis.trim(), durasi: F.durasi, lisensi: lisensi, jalurAudio: jalurAudio, jalurSampul: jalurSampul, lirik: F.lirik.trim() });
    if (urlPratinjau) { URL.revokeObjectURL(urlPratinjau); urlPratinjau = ''; }
    F = baru();
    kabarKecil('Lagu berhasil diunggah');
    S.view = 'perpus'; S.tab = 'unggah'; S.render(); window.scrollTo(0, 0);
  } catch (e) {
    await Promise.all(diunggah.map(d => DB.hapusBerkas(d[0], d[1])));   // jangan tinggalkan berkas yatim
    F.kerja = false; F.galat = e.message || 'Unggahan gagal.'; gambar();
  }
}
