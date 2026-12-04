// Berbagi playlist: tautan #playlist=ID, lembar Bagikan, halaman pratinjau, dan Simpan ke Koleksi Saya.
import { esc, waktu, ikon, cov, kabarKecil, bukaSheet, tutupSheet } from './ui.js';
import { sesiSaatIni } from './auth.js';
import * as P from './player.js';
import * as DB from './db.js';
import { S } from './state.js';
import { daftarHtml, ikat } from './baris.js';
import { pasangGlow } from './warna.js';

const KUNCI = 'dm_buka', RE = /[#&]playlist=(\d{1,12})(?:&|$)/;

// ---------------- Tautan masuk ----------------
// Dibaca sebelum login (login menghapus isi "#"). Disimpan sementara agar tetap terbuka setelah masuk lewat Deua.
export function catatTautan() {
  const m = RE.exec(location.hash || '');
  if (!m) return null;
  try { localStorage.setItem(KUNCI, JSON.stringify({ id: Number(m[1]), t: Date.now() })); } catch (e) {}
  return Number(m[1]);
}
export function ambilTertunda() {
  let id = null;
  try { const o = JSON.parse(localStorage.getItem(KUNCI) || 'null'); localStorage.removeItem(KUNCI); if (o && Date.now() - o.t < 86400000) id = o.id; } catch (e) {}
  return id;
}
export function bersihkanHash() { if (RE.test(location.hash || '')) history.replaceState(null, '', location.pathname + location.search); }
export const tautanPlaylist = id => location.origin + location.pathname + '#playlist=' + id;

export async function salinTeks(teks) {
  try { await navigator.clipboard.writeText(teks); return true; } catch (e) {}
  try {
    const t = document.createElement('textarea');
    t.value = teks; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove();
    return !!ok;
  } catch (e) { return false; }
}

// ---------------- Tombol Bagikan ----------------
export async function bagikanPlaylist(pl) {
  if (!pl.publik) {
    try { await DB.aturPublik(pl.id, true); pl.publik = true; S.playlist = null; S.render(); }
    catch (e) { kabarKecil(e.message); return; }
  }
  const tautan = tautanPlaylist(pl.id), tersalin = await salinTeks(tautan);
  const k = bukaSheet('<h3 class="sub besar">Bagikan playlist</h3>' +
    '<p class="ket">Playlist ini sekarang <b>publik</b>: pengguna Deua Music yang punya tautannya bisa melihat dan menyimpannya. Kamu tetap satu-satunya yang bisa mengubahnya.</p>' +
    '<div class="form"><input id="bTautan" readonly value="' + esc(tautan) + '" aria-label="Tautan playlist"></div>' +
    '<div class="aksi-baris">' + (navigator.share ? '<button class="tombol-pel" id="bShare">Bagikan…</button>' : '') + '<button class="tombol" id="bSalin">Salin tautan</button></div>' +
    '<button class="menu-item bahaya" id="bPribadi">' + ikon('tutup') + '<span>Jadikan pribadi lagi<small>Tautan lama tidak akan bisa dibuka</small></span></button>', 'bagikan');
  kabarKecil(tersalin ? 'Tautan disalin' : 'Salin tautan di bawah');
  const inp = k.querySelector('#bTautan');
  inp.onfocus = () => inp.select();
  k.querySelector('#bSalin').onclick = async () => { kabarKecil(await salinTeks(tautan) ? 'Tautan disalin' : 'Tekan lama pada tautan untuk menyalin'); };
  const sh = k.querySelector('#bShare');
  if (sh) sh.onclick = () => { navigator.share({ title: pl.judul, text: 'Dengarkan playlist "' + pl.judul + '" di Deua Music', url: tautan }).catch(() => {}); };
  k.querySelector('#bPribadi').onclick = async () => {
    try { await DB.aturPublik(pl.id, false); pl.publik = false; S.playlist = null; tutupSheet(); kabarKecil('Playlist kembali pribadi'); S.render(); }
    catch (e) { kabarKecil(e.message); }
  };
}

// ---------------- Halaman pratinjau playlist yang dibagikan ----------------
let nomor = 0;
const acak = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; };

export async function renderLihat(el, id) {
  const ini = ++nomor;
  const kembali = '<button class="btn-kembali" id="lKembali">' + ikon('kembali') + ' Perpustakaan</button>';
  const keluar = () => { S.view = 'perpus'; S.tab = 'playlist'; S.render(); window.scrollTo(0, 0); };
  const hidup = () => ini === nomor && S.view === 'lihat' && S.lid === id;
  el.innerHTML = kembali + '<div class="sedang">Memuat…</div>';
  el.querySelector('#lKembali').onclick = keluar;
  let info, lagu;
  try { [info, lagu] = await Promise.all([DB.infoPlaylistPublik(id), DB.laguPlaylist(id)]); }
  catch (e) { if (hidup()) { el.innerHTML = kembali + '<div class="galat">' + (navigator.onLine === false ? 'Kamu sedang offline. Buka tautan ini lagi saat ada koneksi.' : 'Playlist tidak bisa dimuat. Periksa koneksi lalu coba lagi.') + '</div>'; el.querySelector('#lKembali').onclick = keluar; } return; }
  if (!hidup()) return;
  if (!info) {
    el.innerHTML = kembali + '<div class="kosong">Playlist tidak ditemukan atau sudah tidak dibagikan.</div>';
    el.querySelector('#lKembali').onclick = keluar; return;
  }
  const s = sesiSaatIni(), milikSendiri = !!(s && s.pengguna.id === info.pembuatId);
  const total = lagu.reduce((a, t) => a + (t.durasi || 0), 0);
  el.innerHTML = kembali + '<div class="kepala-pl">' + cov({ cover: info.cover }, 'sampul-pl') + '<div class="info"><h2 class="halaman kecil">' + esc(info.judul) + '</h2>' +
    '<div class="a">oleh <b>' + esc(info.pembuat) + '</b>' + (milikSendiri ? ' (kamu)' : '') + '</div>' +
    (info.deskripsi ? '<p class="ket">' + esc(info.deskripsi) + '</p>' : '') +
    '<div class="a">' + lagu.length + ' lagu' + (total ? ' · ' + Math.max(1, Math.round(total / 60)) + ' menit' : '') + '</div></div></div>' +
    '<div class="aksi-lagu">' + (lagu.length ? '<button class="tombol" id="lPutar">' + ikon('main', true) + ' Putar semua</button><button class="tombol-pel" id="lAcak">' + ikon('acak') + ' Acak</button>' : '') + '</div>' +
    (milikSendiri ? '<button class="tombol-pel lebar" id="lBuka">Buka di playlist saya</button>'
                  : '<button class="tombol-pel lebar" id="lSimpan">' + ikon('tambah') + ' Simpan ke Koleksi Saya</button>') +
    (lagu.length ? daftarHtml(lagu) : '<div class="kosong">Playlist ini masih kosong.</div>');
  el.querySelector('#lKembali').onclick = keluar;
  pasangGlow(el.querySelector('.kepala-pl'), { cover: info.cover || (lagu[0] && lagu[0].cover) || '', judul: info.judul, artis: '' });
  if (lagu.length) {
    ikat(el, lagu, {});
    el.querySelector('#lPutar').onclick = () => P.putar(lagu, 0);
    el.querySelector('#lAcak').onclick = () => P.putar(acak(lagu), 0);
  }
  const buka = el.querySelector('#lBuka');
  if (buka) buka.onclick = () => { S.pid = id; S.view = 'playlist'; S.render(); window.scrollTo(0, 0); };
  const simpan = el.querySelector('#lSimpan');
  if (simpan) simpan.onclick = async () => {
    simpan.disabled = true; simpan.textContent = 'Menyimpan…';
    try {
      const baru = await DB.salinPlaylist(id);
      S.playlist = null; S.pid = Number(baru); S.view = 'playlist';
      kabarKecil('Disimpan ke koleksimu');
      S.render(); window.scrollTo(0, 0);
    } catch (e) { simpan.disabled = false; simpan.innerHTML = ikon('tambah') + ' Simpan ke Koleksi Saya'; kabarKecil(e.message); }
  };
}
