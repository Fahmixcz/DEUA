// Akses database Supabase (PostgREST). Kegagalan di sini tidak boleh menghentikan musik,
// jadi semua fungsi publik menelan galat dan mengembalikan nilai aman.
import { CONFIG } from './config.js';
import { sesiSaatIni } from './auth.js';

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
  if (!r.ok) { const e = new Error('DB ' + r.status); e.status = r.status; throw e; }
  const teks = await r.text();
  return teks ? JSON.parse(teks) : null;
}

const cacheId = {};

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

export async function ambilSuka() {
  try {
    const d = await rest('suka?select=lagu(sumber,id_sumber)&order=waktu.desc&limit=500');
    const set = {};
    (d || []).forEach(x => { if (x.lagu) set[x.lagu.sumber + ':' + x.lagu.id_sumber] = 1; });
    return set;
  } catch (e) { return {}; }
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
