// Halaman "Impor playlist": tautan Spotify/YouTube Music, file CSV, atau daftar teks → dicocokkan ke
// katalog Deua / Audius / Jamendo oleh fungsi deua-impor → pengguna memeriksa hasil → satu tombol menyimpan.
import { CONFIG } from './config.js';
import { sesiSaatIni } from './auth.js';
import { esc, waktu, ikon, cov, kabarKecil } from './ui.js';
import * as P from './player.js';
import { S } from './state.js';

const KELOMPOK = 8;                 // lagu yang dicocokkan per permintaan
const BATAS_CSV = 1500000;          // byte
const NAMA_SUMBER = { deua: 'Deua', audius: 'Audius', jamendo: 'Jamendo' };

const baru = () => ({
  fase: 'masuk',                    // masuk | jalan | hasil
  mode: 'url', url: '', csv: '', csvNama: '', teks: '',
  galat: null, job: null, baris: [],
  pil: {},                          // id baris "mungkin" → indeks kandidat terpilih (-1 = lewati)
  lewat: {},                        // id baris "cocok" → true bila dikeluarkan
  namaPl: '', jalan: false, menyimpan: false
});
let I = baru(), host = null, ronde = 0;

// ------------------------------------------------------------------ jaringan
const galat = (pesan, kode) => Object.assign(new Error(pesan), { kode: kode });

async function panggil(badan) {
  const s = sesiSaatIni();
  if (!s) throw galat('Sesi berakhir. Buka lagi lewat aplikasi Deua.', 'sesi');
  let r;
  try {
    r = await fetch(CONFIG.SUPABASE_URL + '/functions/v1/deua-impor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token },
      body: JSON.stringify(badan)
    });
  } catch (e) { throw galat('Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi.', 'jaringan'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw galat(d.error || 'Terjadi kesalahan (' + r.status + ').', d.kode || 'server');
  return d;
}

// ------------------------------------------------------------------ alur
async function mulaiImpor() {
  const badan = { aksi: 'mulai' };
  if (I.mode === 'url') { if (!I.url.trim()) { kabarKecil('Tempel tautan playlist dulu.'); return; } badan.url = I.url.trim(); }
  else if (I.mode === 'csv') { if (!I.csv) { kabarKecil('Pilih file CSV dulu.'); return; } badan.csv = I.csv; }
  else { if (!I.teks.trim()) { kabarKecil('Tempel daftar lagu dulu.'); return; } badan.teks = I.teks; }
  const ini = ++ronde;
  I.galat = null; I.job = null; I.baris = []; I.fase = 'jalan'; I.jalan = true; gambar();
  try {
    const d = await panggil(badan);
    if (ini !== ronde) return;
    I.job = { job_id: d.job_id, judul: d.judul, asal: d.asal, total: d.total, terpotong: d.terpotong };
    I.baris = d.baris; I.namaPl = d.judul || '';
    await cocokkanLoop(ini);
  } catch (e) { if (ini !== ronde) return; I.galat = e; I.jalan = false; I.fase = 'masuk'; gambar(); }
}

async function cocokkanLoop(ini) {
  I.jalan = true; I.galat = null; gambar();
  try {
    for (;;) {
      const d = await panggil({ aksi: 'cocokkan', job_id: I.job.job_id, jumlah: KELOMPOK });
      if (ini !== ronde) return;
      d.baris.forEach(b => { const k = I.baris.findIndex(x => x.id === b.id); if (k >= 0) I.baris[k] = b; });
      if (d.selesai) { I.fase = 'hasil'; I.jalan = false; siapkanPilihan(); gambar(); return; }
      if (!d.baris.length) throw galat('Proses berhenti tanpa kemajuan. Coba lanjutkan.', 'macet');
      gambar();
    }
  } catch (e) { if (ini !== ronde) return; I.galat = e; I.jalan = false; gambar(); }
}

function siapkanPilihan() {
  I.pil = {}; I.lewat = {};
  I.baris.forEach(b => { if (b.status === 'mungkin') I.pil[b.id] = -1; });
}

const dari = s => I.baris.filter(b => b.status === s);
const jumlahSimpan = () => dari('cocok').filter(b => !I.lewat[b.id]).length + dari('mungkin').filter(b => I.pil[b.id] >= 0).length;

async function simpanImpor() {
  if (I.menyimpan || !jumlahSimpan()) return;
  const pilihan = {}, lewati = [];
  I.baris.forEach(b => {
    if (b.status === 'cocok') { if (I.lewat[b.id]) lewati.push(b.id); }
    else if (b.status === 'mungkin' && I.pil[b.id] >= 0) pilihan[b.id] = I.pil[b.id];
  });
  I.menyimpan = true; I.galat = null; gambar();
  try {
    const d = await panggil({ aksi: 'simpan', job_id: I.job.job_id, judul: I.namaPl.trim(), pilihan: pilihan, lewati: lewati });
    S.playlist = null; S.pid = d.playlist_id; S.view = 'playlist';
    I = baru();
    kabarKecil('Playlist dibuat · ' + d.jumlah + ' lagu');
    S.render();
  } catch (e) { I.menyimpan = false; I.galat = e; gambar(); }
}

// ------------------------------------------------------------------ tampilan
export function renderImpor(el) { host = el; tulis(el); }
function gambar() { if (host && host.isConnected && S.view === 'impor') tulis(host); }

const kembaliHtml = '<button class="btn-kembali" id="ibKembali">' + ikon('kembali') + ' Perpustakaan</button>';
function ikatKembali(el) { el.querySelector('#ibKembali').onclick = () => { S.view = 'perpus'; S.tab = 'playlist'; S.render(); window.scrollTo(0, 0); }; }

function galatHtml() {
  if (!I.galat) return '';
  const k = I.galat.kode;
  return '<div class="galat">' + esc(I.galat.message) +
    (k === 'spotify_terbatas' ? '<div class="ib-sar"><button class="tombol-pel" id="ibKeCsv">Pakai file CSV</button></div>' : '') + '</div>';
}

function tulis(el) {
  if (I.fase === 'masuk') tulisForm(el);
  else if (I.fase === 'jalan') tulisProgres(el);
  else tulisHasil(el);
}

// ---------------- form
function tulisForm(el) {
  const tab = [['url', 'Tautan'], ['csv', 'CSV'], ['teks', 'Tempel']];
  let isi;
  if (I.mode === 'url') {
    isi = '<label>Tautan playlist<input id="ibUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://music.youtube.com/playlist?list=…" value="' + esc(I.url) + '"></label>' +
      '<p class="ket kecil">Mendukung YouTube Music / YouTube dan Spotify. Playlist harus publik atau tidak terdaftar (bisa dibuka lewat tautan). Mix otomatis tidak didukung.</p>' +
      '<p class="ket kecil">Spotify membatasi akses tautan untuk aplikasi pihak ketiga, jadi tautan Spotify bisa ditolak. Bila begitu, ekspor playlist ke CSV (mis. lewat exportify.net) dan pakai tab CSV.</p>';
  } else if (I.mode === 'csv') {
    isi = '<label class="ib-file"><input id="ibCsv" type="file" accept=".csv,text/csv"><span>' + (I.csvNama ? esc(I.csvNama) : 'Pilih file CSV') + '</span></label>' +
      '<p class="ket kecil">Kolom yang dibaca: judul (Track Name), artis (Artist Name(s)), durasi (Duration), dan ISRC bila ada — format ekspor Exportify bisa langsung dipakai.</p>';
  } else {
    isi = '<label>Daftar lagu<textarea id="ibTeks" rows="9" placeholder="Satu lagu per baris, mis.&#10;Queen - Bohemian Rhapsody&#10;The Weeknd - Blinding Lights">' + esc(I.teks) + '</textarea></label>' +
      '<p class="ket kecil">Tulis satu lagu per baris dengan format “Artis - Judul”.</p>';
  }
  el.innerHTML = kembaliHtml + '<h2 class="halaman">Impor playlist</h2>' +
    '<p class="ket">Pindahkan playlist ke Deua Music. Tiap lagu dicarikan padanan audionya di katalog Deua, Audius, dan Jamendo.</p>' +
    '<div class="seg" role="tablist">' + tab.map(t => '<button role="tab" aria-selected="' + (I.mode === t[0]) + '" class="' + (I.mode === t[0] ? 'on' : '') + '" data-m="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
    '<div class="form">' + isi + '</div>' + galatHtml() +
    '<button class="tombol ib-penuh" id="ibMulai">Mulai impor</button>';
  ikatKembali(el);
  el.querySelectorAll('.seg button').forEach(b => b.onclick = () => { I.mode = b.dataset.m; I.galat = null; tulis(el); });
  const u = el.querySelector('#ibUrl'); if (u) { u.oninput = () => { I.url = u.value; }; u.onkeydown = e => { if (e.key === 'Enter') mulaiImpor(); }; }
  const t = el.querySelector('#ibTeks'); if (t) t.oninput = () => { I.teks = t.value; };
  const c = el.querySelector('#ibCsv');
  if (c) c.onchange = () => {
    const f = c.files && c.files[0]; if (!f) return;
    if (f.size > BATAS_CSV) { kabarKecil('File terlalu besar (maksimal 1,5 MB).'); c.value = ''; return; }
    const r = new FileReader();
    r.onload = () => { I.csv = String(r.result || ''); I.csvNama = f.name; I.galat = null; tulis(el); };
    r.onerror = () => kabarKecil('File tidak bisa dibaca.');
    r.readAsText(f);
  };
  const kc = el.querySelector('#ibKeCsv'); if (kc) kc.onclick = () => { I.mode = 'csv'; I.galat = null; tulis(el); };
  el.querySelector('#ibMulai').onclick = mulaiImpor;
}

// ---------------- progres
function tulisProgres(el) {
  const total = I.job ? I.baris.length : 0, selesai = I.baris.filter(b => b.status !== 'menunggu').length;
  const persen = total ? Math.round(selesai / total * 100) : 0;
  const c = dari('cocok').length, m = dari('mungkin').length, t = dari('tidak').length;
  el.innerHTML = kembaliHtml + '<h2 class="halaman">Impor playlist</h2>' +
    '<div class="ib-kartu"><div class="ib-judul">' + esc(I.job ? I.job.judul : 'Membaca playlist…') + '</div>' +
    '<div class="ib-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + persen + '"><i style="width:' + (I.job ? persen : 4) + '%"></i></div>' +
    '<div class="ket">' + (I.job ? (I.galat ? 'Terhenti di ' : 'Mencocokkan ') + selesai + ' / ' + total + ' lagu' : 'Mengambil daftar lagu…') + '</div>' +
    (I.job ? '<div class="ib-ringkas"><span class="ok">' + c + ' cocok</span><span class="mg">' + m + ' mungkin</span><span class="td">' + t + ' belum ada</span></div>' : '') + '</div>' +
    galatHtml() +
    (I.galat && I.job ? '<div class="aksi-baris"><button class="tombol-pel" id="ibBatal">Batal</button><button class="tombol" id="ibLanjut">Lanjutkan</button></div>' : '');
  ikatKembali(el);
  const l = el.querySelector('#ibLanjut'); if (l) l.onclick = () => cocokkanLoop(++ronde);
  const b = el.querySelector('#ibBatal'); if (b) b.onclick = () => { ronde++; I = baru(); tulis(el); };
}

// ---------------- hasil
function kandidatTrack(k) {
  return { kunci: k.sumber + ':' + k.idSumber, sumber: k.sumber, idSumber: String(k.idSumber), judul: k.judul, artis: k.artis, durasi: k.durasi || 0, cover: k.cover || '', url: k.url || '', lisensi: k.lisensi || '', laguId: k.laguId };
}
const infoKandidat = k => esc(k.judul) + ' · ' + esc(k.artis) + '<span class="ib-sumber">' + esc(NAMA_SUMBER[k.sumber] || k.sumber) + (k.durasi ? ' · ' + waktu(k.durasi) : '') + '</span>';
const asalHtml = b => esc(b.judul_asal) + (b.artis_asal ? ' <span class="ib-art">— ' + esc(b.artis_asal) + '</span>' : '');
const dengarBtn = ref => '<button class="hati" data-pv="' + ref + '" aria-label="Dengarkan cuplikan">' + ikon('main', true) + '</button>';

function barisCocok(b) {
  const k = b.hasil, keluar = !!I.lewat[b.id];
  return '<label class="ib-baris' + (keluar ? ' mati' : '') + '"><input type="checkbox" data-c="' + b.id + '"' + (keluar ? '' : ' checked') + '>' + cov(k, 'cov') +
    '<div class="info"><div class="j">' + asalHtml(b) + '</div><div class="a">' + infoKandidat(k) + (b.metode === 'isrc' ? '<span class="ib-tag">ISRC</span>' : '') + '</div></div>' + dengarBtn(b.id + ':h') + '</label>';
}
function barisMungkin(b) {
  const pilih = I.pil[b.id];
  return '<div class="ib-mungkin"><div class="ib-asal">' + asalHtml(b) + (b.durasi_asal ? '<span class="ib-sumber"> · ' + waktu(b.durasi_asal) + '</span>' : '') + '</div>' +
    b.kandidat.map((k, i) => '<label class="ib-opsi' + (pilih === i ? ' on' : '') + '"><input type="radio" name="m' + b.id + '" data-m="' + b.id + '" value="' + i + '"' + (pilih === i ? ' checked' : '') + '>' +
      cov(k, 'cov kecil') + '<div class="info"><div class="a">' + infoKandidat(k) + '</div></div>' + dengarBtn(b.id + ':' + i) + '</label>').join('') +
    '<label class="ib-opsi lewati' + (pilih === -1 ? ' on' : '') + '"><input type="radio" name="m' + b.id + '" data-m="' + b.id + '" value="-1"' + (pilih === -1 ? ' checked' : '') + '><span class="ib-nol">Lewati lagu ini</span></label></div>';
}

function tulisHasil(el) {
  const c = dari('cocok'), m = dari('mungkin'), t = dari('tidak'), n = jumlahSimpan();
  el.innerHTML = kembaliHtml + '<h2 class="halaman">Hasil impor</h2>' +
    '<div class="ib-kartu"><div class="ib-judul">' + esc(I.job.judul) + '</div>' +
    '<div class="ib-ringkas"><span class="ok">' + c.length + ' cocok</span><span class="mg">' + m.length + ' mungkin</span><span class="td">' + t.length + ' tidak ditemukan</span></div>' +
    '<div class="form"><label>Nama playlist<input id="ibNama" maxlength="80" autocomplete="off" value="' + esc(I.namaPl) + '" placeholder="Playlist impor"></label></div>' +
    '<button class="tombol ib-penuh" id="ibSimpan"' + (n && !I.menyimpan ? '' : ' disabled') + '></button></div>' +
    (I.job.terpotong ? '<div class="galat">Playlist ini sangat panjang, jadi hanya bagian awalnya yang diproses.</div>' : '') + galatHtml() +
    '<h2 class="judul">Cocok otomatis · ' + c.length + '</h2>' +
    (c.length ? '<div class="ib-daftar">' + c.map(barisCocok).join('') + '</div>' : '<div class="kosong kecil">Belum ada yang cocok otomatis.</div>') +
    (m.length ? '<div class="ib-kepala"><h2 class="judul">Mungkin cocok · ' + m.length + '</h2><button class="btn-teks" id="ibTeratas">Pilih teratas semua</button></div>' +
      '<p class="ket kecil">Pilih kandidat yang tepat untuk tiap lagu. Yang tidak dipilih akan dilewati.</p>' + m.map(barisMungkin).join('') : '') +
    (t.length ? '<h2 class="judul">Tidak ditemukan · ' + t.length + '</h2><div class="ib-daftar">' + t.map(b =>
      '<div class="ib-baris tak">' + cov({ cover: b.cover_asal }, 'cov') + '<div class="info"><div class="j">' + asalHtml(b) + '</div></div></div>').join('') + '</div>' : '') +
    '<button class="tombol-pel lebar ib-ulang" id="ibUlang">Impor playlist lain</button>';
  ikatKembali(el);
  const segarSimpan = () => {
    const x = jumlahSimpan(), b = el.querySelector('#ibSimpan');
    b.textContent = I.menyimpan ? 'Menyimpan…' : (x ? 'Simpan ' + x + ' lagu ke playlist baru' : 'Belum ada lagu dipilih');
    b.disabled = I.menyimpan || !x;
  };
  segarSimpan();
  const nama = el.querySelector('#ibNama'); nama.oninput = () => { I.namaPl = nama.value; };
  el.querySelector('#ibSimpan').onclick = simpanImpor;
  el.querySelectorAll('input[data-c]').forEach(x => x.onchange = () => { I.lewat[x.dataset.c] = !x.checked; x.closest('.ib-baris').classList.toggle('mati', !x.checked); segarSimpan(); });
  el.querySelectorAll('input[data-m]').forEach(x => x.onchange = () => {
    I.pil[x.dataset.m] = Number(x.value);
    x.closest('.ib-mungkin').querySelectorAll('.ib-opsi').forEach(o => o.classList.toggle('on', o.contains(x)));
    segarSimpan();
  });
  const teratas = el.querySelector('#ibTeratas'); if (teratas) teratas.onclick = () => { m.forEach(b => { if (b.kandidat.length) I.pil[b.id] = 0; }); tulis(el); };
  el.querySelector('#ibUlang').onclick = () => { ronde++; I = baru(); tulis(el); };
  el.querySelectorAll('[data-pv]').forEach(btn => btn.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const [id, ref] = btn.dataset.pv.split(':'), b = I.baris.find(x => String(x.id) === id);
    const k = b && (ref === 'h' ? b.hasil : b.kandidat[Number(ref)]);
    if (k) P.putar([kandidatTrack(k)], 0);
  });
}
