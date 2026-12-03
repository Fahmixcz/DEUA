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
  return { kunci: kunci, sumber: sumber, idSumber: id, judul: b.judul, artis: b.artis_nama || 'Tidak diketahui', durasi: b.durasi_detik || 0, cover: b.cover || '', url: url, lisensi: b.lisensi || '', laguId: b.id };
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
  return { id: p.id, judul: p.judul, deskripsi: p.deskripsi || '', cover: p.cover || '', diubah: p.diubah, jumlah: (p.isi_playlist && p.isi_playlist[0] && p.isi_playlist[0].count) || 0 };
}

export async function daftarPlaylist() {
  const d = await rest('playlist?select=id,judul,deskripsi,cover,diubah,isi_playlist(count)&order=diubah.desc');
  return (d || []).map(rapikanPlaylist);
}

function terjemahGalat(e) {
  if (e && /BATAS_PLAYLIST/.test(e.pesan || '')) return new Error('Maksimal 50 playlist per akun.');
  if (e && /BATAS_LAGU/.test(e.pesan || '')) return new Error('Maksimal 500 lagu per playlist.');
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
