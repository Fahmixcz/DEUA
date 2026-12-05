// Akses database Supabase (PostgREST). Fungsi "catat" (riwayat) menelan galat supaya musik tidak terganggu;
// fungsi perpustakaan mengembalikan hasil atau melempar Error bermakna untuk ditampilkan ke pengguna.
import { CONFIG } from './config.js';
import { sesiSaatIni } from './auth.js';
import { urlAudius } from './sumber.js';

async function rest(jalur, opsi) {
  const s = sesiSaatIni();
  if (!s) throw new Error('belum masuk');
  opsi = opsi || {};
  const r = await fetch(CONFIG.SUPABASE_URL + '/rest/v1/' + jalur, {
    method: opsi.metode || 'GET',
    headers: Object.assign({
      apikey: CONFIG.SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token,
      'Content-Type': 'application/json'
    }, opsi.header || {}),
    body: opsi.badan ? JSON.stringify(opsi.badan) : undefined
  });
  if (!r.ok) {
    const e = new Error('DB ' + r.status);
    e.status = r.status;
    try { const d = await r.json(); e.pesan = String(d.message || ''); } catch (x) { e.pesan = ''; }
    throw e;
  }
  const teks = await r.text();
  return teks ? JSON.parse(teks) : null;
}

const cacheId = {};

// Baris tabel lagu → bentuk lagu yang dipakai pemutar
function trackDariLagu(b) {
  const sumber = b.sumber, id = String(b.id_sumber);
  let url = '';
  if (sumber === 'audius') url = urlAudius(id);
  else if (sumber === 'deua' && b.url_audio) url = CONFIG.SUPABASE_URL + '/storage/v1/object/public/audio/' + b.url_audio;
  // Jamendo: alamat audio diambil saat diputar (resolusiUrl)
  const kunci = sumber + ':' + id;
  cacheId[kunci] = b.id;
  return { kunci: kunci, sumber: sumber, idSumber: id, judul: b.judul, artis: b.artis_nama || 'Tidak diketahui', durasi: b.durasi_detik || 0, cover: b.cover || '', url: url, lisensi: b.lisensi || '', laguId: b.id, lirikLrc: b.lirik_lrc || '' };
}

// Cari id lagu di tabel lagu; kalau belum ada, catat dulu.
export async function pastikanLagu(t) {
  if (cacheId[t.kunci]) return cacheId[t.kunci];
  const cari = () => rest('lagu?sumber=eq.' + t.sumber + '&id_sumber=eq.' + encodeURIComponent(t.idSumber) + '&select=id&limit=1');
  let baris = await cari();
  if (!baris || !baris.length) {
    try {
      baris = await rest('lagu', {
        metode: 'POST', header: { Prefer: 'return=representation' },
        badan: {
          judul: t.judul, artis_nama: t.artis, durasi_detik: t.durasi || null, sumber: t.sumber,
          id_sumber: t.idSumber, lisensi: t.lisensi || null, cover: t.cover || null
        }
      });
    } catch (e) {
      if (e.status !== 409) throw e;   // sudah dicatat orang lain barusan
      baris = await cari();
    }
  }
  const id = baris && baris[0] && baris[0].id;
  if (!id) throw new Error('lagu tidak tercatat');
  cacheId[t.kunci] = id;
  return id;
}

export async function catatRiwayat(t, selesai) {
  try {
    const sesiAda = sesiSaatIni();
    if (!sesiAda) return;
    await rest('riwayat', { metode: 'POST', badan: { pengguna_id: sesiAda.pengguna.id, lagu_id: await pastikanLagu(t), selesai: !!selesai } });
  } catch (e) {}
}

// ---------------- Suka ----------------
export async function ambilSuka() {
  try {
    const d = await rest('suka?select=lagu(sumber,id_sumber)&order=waktu.desc&limit=500');
    const set = {};
    (d || []).forEach(x => { if (x.lagu) set[x.lagu.sumber + ':' + x.lagu.id_sumber] = 1; });
    return set;
  } catch (e) { return {}; }
}

export async function ambilDaftarSuka() {
  const d = await rest('suka?select=waktu,lagu(*)&order=waktu.desc&limit=500');
  return (d || []).filter(x => x.lagu).map(x => trackDariLagu(x.lagu));
}

export async function setSuka(t, nyala) {
  try {
    const s = sesiSaatIni();
    const id = await pastikanLagu(t);
    if (nyala) await rest('suka', { metode: 'POST', header: { Prefer: 'resolution=ignore-duplicates' }, badan: { pengguna_id: s.pengguna.id, lagu_id: id } });
    else await rest('suka?pengguna_id=eq.' + s.pengguna.id + '&lagu_id=eq.' + id, { metode: 'DELETE' });
    return true;
  } catch (e) { return false; }
}

// ---------------- Riwayat ----------------
export async function ambilRiwayat() {
  const d = await rest('riwayat?select=waktu,lagu(*)&order=waktu.desc&limit=150');
  const lihat = {}, hasil = [];
  (d || []).forEach(x => {
    if (!x.lagu || lihat[x.lagu.id]) return;   // satu lagu tampil sekali, yang terbaru
    lihat[x.lagu.id] = 1; hasil.push(trackDariLagu(x.lagu));
  });
  return hasil.slice(0, 60);
}

// ---------------- Playlist ----------------
function rapikanPlaylist(p) {
  return { id: p.id, judul: p.judul, deskripsi: p.deskripsi || '', cover: p.cover || '', publik: !!p.publik, diubah: p.diubah, jumlah: (p.isi_playlist && p.isi_playlist[0] && p.isi_playlist[0].count) || 0 };
}

export async function daftarPlaylist() {
  const d = await rest('playlist?select=id,judul,deskripsi,cover,publik,diubah,isi_playlist(count)&order=diubah.desc');
  return (d || []).map(rapikanPlaylist);
}

function terjemahGalat(e) {
  if (e && /BATAS_PLAYLIST/.test(e.pesan || '')) return new Error('Maksimal 50 playlist per akun.');
  if (e && /BATAS_LAGU/.test(e.pesan || '')) return new Error('Maksimal 500 lagu per playlist.');
  if (e && /TIDAK_ADA/.test(e.pesan || '')) return new Error('Playlist tidak ditemukan atau sudah tidak dibagikan.');
  return new Error('Terjadi gangguan koneksi. Coba lagi.');
}

export async function buatPlaylist(judul, deskripsi) {
  try {
    const s = sesiSaatIni();
    const d = await rest('playlist', { metode: 'POST', header: { Prefer: 'return=representation' }, badan: { pemilik_id: s.pengguna.id, judul: judul, deskripsi: deskripsi || null } });
    return rapikanPlaylist(d[0]);
  } catch (e) { throw terjemahGalat(e); }
}

export async function ubahPlaylist(id, judul, deskripsi) {
  try { await rest('playlist?id=eq.' + id, { metode: 'PATCH', badan: { judul: judul, deskripsi: deskripsi || null } }); }
  catch (e) { throw terjemahGalat(e); }
}

export async function hapusPlaylist(id) {
  try { await rest('playlist?id=eq.' + id, { metode: 'DELETE' }); }
  catch (e) { throw terjemahGalat(e); }
}

export async function laguPlaylist(id) {
  const d = await rest('isi_playlist?playlist_id=eq.' + id + '&select=urutan,lagu(*)&order=urutan.asc');
  return (d || []).filter(x => x.lagu).map(x => trackDariLagu(x.lagu));
}

// Hasil: 'ok' | 'ada' (sudah ada di playlist)
export async function tambahKePlaylist(playlist, t) {
  try {
    const laguId = await pastikanLagu(t);
    try {
      await rest('isi_playlist', { metode: 'POST', badan: { playlist_id: playlist.id, lagu_id: laguId } });
    } catch (e) {
      if (e.status === 409) return 'ada';
      throw e;
    }
    if (!playlist.cover && t.cover) {   // sampul playlist = sampul lagu pertama (tidak wajib berhasil)
      rest('playlist?id=eq.' + playlist.id, { metode: 'PATCH', badan: { cover: t.cover } }).catch(() => {});
      playlist.cover = t.cover;
    }
    return 'ok';
  } catch (e) { throw terjemahGalat(e); }
}

export async function hapusDariPlaylist(playlistId, t) {
  try {
    const laguId = t.laguId || await pastikanLagu(t);
    await rest('isi_playlist?playlist_id=eq.' + playlistId + '&lagu_id=eq.' + laguId, { metode: 'DELETE' });
  } catch (e) { throw terjemahGalat(e); }
}

// ---------------- Katalog Deua (lagu unggahan) ----------------
const bersih = q => String(q || '').replace(/[%_\\,()*:."']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export async function cariDeua(q) {
  const k = bersih(q);
  if (!k) return [];
  const pola = encodeURIComponent('*' + k + '*');
  const d = await rest('lagu?sumber=eq.deua&aktif=eq.true&url_audio=not.is.null&or=(judul.ilike.' + pola + ',artis_nama.ilike.' + pola + ')&order=dibuat.desc&limit=20');
  return (d || []).map(trackDariLagu);
}

export async function populerDeua() {
  const d = await rest('lagu?sumber=eq.deua&aktif=eq.true&url_audio=not.is.null&order=diputar_jumlah.desc,dibuat.desc&limit=20');
  return (d || []).map(trackDariLagu);
}

// ---------------- Unggahan ----------------
const PREFIKS = '/storage/v1/object/public/';
export const urlPublik = (bucket, path) => CONFIG.SUPABASE_URL + PREFIKS + bucket + '/' + path;
const jalurDari = (url, bucket) => { const i = String(url || '').indexOf(PREFIKS + bucket + '/'); return i < 0 ? '' : url.slice(i + (PREFIKS + bucket + '/').length); };

export async function unggahanSaya() {
  const s = sesiSaatIni();
  if (!s) throw new Error('belum masuk');
  const d = await rest('lagu?sumber=eq.deua&pengunggah_id=eq.' + s.pengguna.id + '&order=dibuat.desc');
  return (d || []).map(trackDariLagu);
}

// Unggah satu berkas ke Storage dengan laporan kemajuan. bucket: 'audio' | 'sampul'
export function unggahBerkas(bucket, path, berkas, tipe, kemajuan) {
  const s = sesiSaatIni();
  return new Promise((ok, gagal) => {
    if (!s) { gagal(new Error('Sesi berakhir. Buka lagi lewat aplikasi Deua.')); return; }
    const x = new XMLHttpRequest();
    x.open('POST', CONFIG.SUPABASE_URL + '/storage/v1/object/' + bucket + '/' + path);
    x.setRequestHeader('apikey', CONFIG.SUPABASE_KEY);
    x.setRequestHeader('Authorization', 'Bearer ' + s.access_token);
    x.setRequestHeader('Content-Type', tipe);
    x.setRequestHeader('x-upsert', 'false');
    x.upload.onprogress = e => { if (kemajuan && e.lengthComputable) kemajuan(e.loaded / e.total); };
    x.onload = () => x.status >= 200 && x.status < 300 ? ok(path) : gagal(new Error(x.status === 413 ? 'File terlalu besar.' : (x.status === 400 || x.status === 415 ? 'Jenis file tidak diterima.' : 'Unggahan ditolak (' + x.status + ').')));
    x.onerror = () => gagal(new Error('Koneksi terputus saat mengunggah. Coba lagi.'));
    x.onabort = () => gagal(new Error('Unggahan dibatalkan.'));
    x.send(berkas);
  });
}

export async function hapusBerkas(bucket, path) {
  const s = sesiSaatIni();
  if (!s || !path) return;
  try {
    await fetch(CONFIG.SUPABASE_URL + '/storage/v1/object/' + bucket + '/' + path, { method: 'DELETE', headers: { apikey: CONFIG.SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token } });
  } catch (e) {}
}

// m: { idSumber, judul, artis, durasi, lisensi, jalurAudio, jalurSampul }
export async function simpanUnggahan(m) {
  const s = sesiSaatIni();
  if (!s) throw new Error('Sesi berakhir. Buka lagi lewat aplikasi Deua.');
  try {
    const b = await rest('lagu', {
      metode: 'POST', header: { Prefer: 'return=representation' },
      badan: {
        judul: m.judul, artis_nama: m.artis, durasi_detik: m.durasi || null, sumber: 'deua', id_sumber: m.idSumber,
        url_audio: m.jalurAudio, cover: m.jalurSampul ? urlPublik('sampul', m.jalurSampul) : null, lisensi: m.lisensi,
        lisensi_dikonfirmasi: true, pengunggah_id: s.pengguna.id, lirik_lrc: m.lirik || null
      }
    });
    return trackDariLagu(b[0]);
  } catch (e) {
    if (/BATAS_UNGGAH/.test(e.pesan || '')) throw new Error('Maksimal 20 lagu unggahan per akun. Hapus satu dulu.');
    throw new Error('Lagu gagal disimpan. Coba lagi.');
  }
}

export async function hapusUnggahan(t) {
  if (!t.laguId) throw new Error('Lagu tidak dikenali.');
  try { await rest('lagu?id=eq.' + t.laguId + '&sumber=eq.deua', { metode: 'DELETE' }); }
  catch (e) { throw new Error('Gagal menghapus. Coba lagi.'); }
  await hapusBerkas('audio', jalurDari(t.url, 'audio'));
  await hapusBerkas('sampul', jalurDari(t.cover, 'sampul'));
}

// ---------------- Berbagi playlist ----------------
export async function aturPublik(id, publik) {
  try { await rest('playlist?id=eq.' + id, { metode: 'PATCH', badan: { publik: !!publik } }); }
  catch (e) { throw terjemahGalat(e); }
}

// Info pratinjau; null bila tidak ada / tidak dibagikan.
export async function infoPlaylistPublik(id) {
  const d = await rest('rpc/info_playlist_publik', { metode: 'POST', badan: { p_id: id } });
  const p = d && d[0];
  return p ? { id: p.id, judul: p.judul, deskripsi: p.deskripsi || '', cover: p.cover || '', pembuatId: p.pembuat_id, pembuat: p.pembuat, jumlah: Number(p.jumlah) || 0 } : null;
}

export async function salinPlaylist(id) {
  try { return await rest('rpc/salin_playlist', { metode: 'POST', badan: { p_id: id } }); }
  catch (e) { throw terjemahGalat(e); }
}
