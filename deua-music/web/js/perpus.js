// Halaman Perpustakaan: Playlist, Disukai, Riwayat, dan isi sebuah playlist.
import { esc, waktu, ikon, cov, kabarKecil } from './ui.js';
import * as P from './player.js';
import * as DB from './db.js';
import { S } from './state.js';
import { daftarHtml, ikat } from './baris.js';
import { ambilPlaylist, formPlaylist, hapusPlaylistTanya, simpanOfflineDaftar, konfirmasi } from './aksi.js';
import * as OFF from './offline.js';
import { bagikanPlaylist } from './berbagi.js';
import { pasangGlow } from './warna.js';

let nomor = 0;
const acakSalinan = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
const galatHtml = '<div class="galat">Tidak bisa memuat data. Periksa koneksi lalu coba lagi.</div>';

function tombolPutar(lagu) {
  return lagu.length ? '<div class="aksi-lagu"><button class="tombol" id="bPutar">' + ikon('main', true) + ' Putar</button>' +
    '<button class="tombol-pel" id="bAcak">' + ikon('acak') + ' Acak</button></div>' : '';
}
function ikatPutar(el, lagu) {
  const p = el.querySelector('#bPutar'), a = el.querySelector('#bAcak');
  if (p) p.onclick = () => P.putar(lagu, 0);
  if (a) a.onclick = () => P.putar(acakSalinan(lagu), 0);
}

// ---------------- Perpustakaan ----------------
export async function renderPerpus(el) {
  const ini = ++nomor;
  const tabs = [['playlist', 'Playlist'], ['suka', 'Disukai'], ['riwayat', 'Riwayat'], ['unggah', 'Unggahan'], ['offline', 'Offline']];
  el.innerHTML = '<h2 class="halaman">Perpustakaan</h2><div class="seg" role="tablist">' + tabs.map(t =>
    '<button role="tab" aria-selected="' + (S.tab === t[0]) + '" class="' + (S.tab === t[0] ? 'on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>').join('') +
    '</div><div id="pTab"><div class="sedang">Memuat…</div></div>';
  el.querySelectorAll('.seg button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; renderPerpus(el); });
  const w = el.querySelector('#pTab');
  const hidup = () => ini === nomor && S.view === 'perpus';
  try {
    if (S.tab === 'playlist') {
      const daftar = await ambilPlaylist(true);
      if (!hidup()) return;
      w.innerHTML = '<div class="aksi-baris ib-masuk"><button class="tombol-pel" id="pBaru">' + ikon('tambah') + ' Playlist baru</button><button class="tombol-pel" id="pImpor">' + ikon('unduh') + ' Impor</button></div>' +
        (daftar.length ? '<div class="daftar">' + daftar.map(p =>
          '<div class="baris" data-p="' + p.id + '" role="button" tabindex="0">' + cov({ cover: p.cover }, 'cov') +
          '<div class="info"><div class="j">' + esc(p.judul) + '</div><div class="a">' + p.jumlah + ' lagu' + (p.publik ? ' · Publik' : '') + (p.deskripsi ? ' · ' + esc(p.deskripsi) : '') + '</div></div></div>').join('') + '</div>'
          : '<div class="kosong">Belum ada playlist.<br>Buat yang pertama, lalu tambahkan lagu dari menu titik tiga.</div>');
      w.querySelector('#pBaru').onclick = () => formPlaylist(null, null);
      w.querySelector('#pImpor').onclick = () => { S.view = 'impor'; S.render(); window.scrollTo(0, 0); };
      w.querySelectorAll('[data-p]').forEach(b => {
        const buka = () => { S.pid = Number(b.dataset.p); S.view = 'playlist'; S.render(); };
        b.onclick = buka; b.onkeydown = e => { if (e.key === 'Enter') buka(); };
      });
    } else if (S.tab === 'offline') {
      const [lagu, rg] = await Promise.all([OFF.daftarTrack(), OFF.ringkasan()]);
      if (!hidup()) return;
      w.innerHTML = (lagu.length
        ? '<div class="ket off-ring">' + rg.jumlah + ' lagu · ' + OFF.mb(rg.ukuran) + ' di perangkat ini. Bisa diputar tanpa internet.</div>' + tombolPutar(lagu) + daftarHtml(lagu) +
          '<button class="tombol-pel lebar ib-ulang" id="oHapus">Hapus semua dari offline</button>'
        : '<div class="kosong">Belum ada lagu yang disimpan offline.<br>Pilih "Simpan offline" dari menu titik tiga sebuah lagu, atau dari halaman playlist.</div>');
      if (lagu.length) {
        ikat(w, lagu, { offline: true }); ikatPutar(w, lagu);
        w.querySelector('#oHapus').onclick = () => konfirmasi('Hapus semua lagu offline?', 'Salinan di perangkat ini dihapus. Lagu tetap ada di Deua Music dan bisa diunduh lagi.', 'Hapus', () => OFF.hapusSemua().then(() => renderPerpus(el)));
      }
    } else if (S.tab === 'unggah') {
      const lagu = await DB.unggahanSaya();
      if (!hidup()) return;
      w.innerHTML = '<button class="tombol-pel lebar" id="pUnggah">' + ikon('unduh') + ' Unggah lagu</button>' +
        (lagu.length ? tombolPutar(lagu) + daftarHtml(lagu) : '<div class="kosong">Belum ada lagu yang kamu unggah.<br>Bagikan karya sendiri atau karya teman kelas.</div>');
      w.querySelector('#pUnggah').onclick = () => { S.view = 'unggah'; S.render(); window.scrollTo(0, 0); };
      if (lagu.length) { ikat(w, lagu, { unggahan: true }); ikatPutar(w, lagu); }
    } else {
      const lagu = S.tab === 'suka' ? await DB.ambilDaftarSuka() : await DB.ambilRiwayat();
      if (!hidup()) return;
      if (S.tab === 'suka') lagu.forEach(t => { S.suka[t.kunci] = 1; });
      w.innerHTML = lagu.length ? tombolPutar(lagu) + daftarHtml(lagu) :
        '<div class="kosong">' + (S.tab === 'suka' ? 'Belum ada lagu yang disukai.<br>Ketuk ikon hati pada lagu.' : 'Belum ada riwayat putar.') + '</div>';
      if (lagu.length) { ikat(w, lagu, {}); ikatPutar(w, lagu); }
    }
  } catch (e) { if (hidup()) w.innerHTML = navigator.onLine === false ? '<div class="galat">Kamu sedang offline. Buka tab <b>Offline</b> untuk lagu yang tersimpan di perangkat.</div>' : galatHtml; }
}

// ---------------- Isi playlist ----------------
export async function renderPlaylist(el, id) {
  const ini = ++nomor;
  el.innerHTML = '<div class="sedang">Memuat…</div>';
  const hidup = () => ini === nomor && S.view === 'playlist' && S.pid === id;
  const kembali = () => { S.view = 'perpus'; S.render(); };
  try {
    const [daftar, lagu] = await Promise.all([ambilPlaylist(true), DB.laguPlaylist(id)]);
    if (!hidup()) return;
    const pl = daftar.find(p => p.id === id);
    if (!pl) { kabarKecil('Playlist tidak ditemukan.'); kembali(); return; }
    const total = lagu.reduce((a, t) => a + (t.durasi || 0), 0);
    el.innerHTML = '<button class="btn-kembali" id="kembali">' + ikon('kembali') + ' Perpustakaan</button>' +
      '<div class="kepala-pl">' + cov({ cover: pl.cover }, 'sampul-pl') + '<div class="info"><h2 class="halaman kecil">' + esc(pl.judul) + '</h2>' +
      (pl.deskripsi ? '<p class="ket">' + esc(pl.deskripsi) + '</p>' : '') +
      '<div class="a">' + lagu.length + ' lagu' + (pl.publik ? ' · Publik' : '') + (total ? ' · ' + Math.max(1, Math.round(total / 60)) + ' menit' : '') + '</div></div></div>' +
      '<div class="aksi-lagu">' + (lagu.length ? '<button class="tombol" id="bPutar">' + ikon('main', true) + ' Putar</button><button class="tombol-pel" id="bAcak">' + ikon('acak') + ' Acak</button>' : '') +
      '<button class="ik" id="bBagikan" aria-label="Bagikan playlist">' + ikon('bagikan') + '</button><button class="ik" id="bOff" aria-label="Simpan offline">' + ikon('unduh') + '</button><button class="ik" id="bEdit" aria-label="Ubah playlist">' + ikon('edit') + '</button><button class="ik" id="bHapus" aria-label="Hapus playlist">' + ikon('hapus') + '</button></div>' +
      (lagu.length ? daftarHtml(lagu) : '<div class="kosong">Playlist ini masih kosong.<br>Cari lagu, lalu pilih "Tambah ke playlist" dari menu titik tiga.</div>');
    el.querySelector('#kembali').onclick = kembali;
    pasangGlow(el.querySelector('.kepala-pl'), { cover: pl.cover || (lagu[0] && lagu[0].cover) || '', judul: pl.judul, artis: '' });
    el.querySelector('#bBagikan').onclick = () => bagikanPlaylist(pl).then(() => {});
    el.querySelector('#bOff').onclick = () => simpanOfflineDaftar(lagu);
    el.querySelector('#bEdit').onclick = () => formPlaylist(pl, null);
    el.querySelector('#bHapus').onclick = () => hapusPlaylistTanya(pl);
    if (lagu.length) { ikat(el, lagu, { playlistId: id }); ikatPutar(el, lagu); }
  } catch (e) {
    if (hidup()) el.innerHTML = '<button class="btn-kembali" id="kembali">' + ikon('kembali') + ' Perpustakaan</button>' + galatHtml;
    const k = el.querySelector('#kembali'); if (k) k.onclick = kembali;
  }
}
