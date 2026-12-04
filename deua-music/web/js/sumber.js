// Adaptor sumber musik. Semua sumber diubah ke satu bentuk lagu yang sama:
// { kunci, sumber, idSumber, judul, artis, durasi, cover, url, lisensi }
import { CONFIG } from './config.js';
import { cariDeua, populerDeua } from './db.js';

const AUDIUS = 'https://api.audius.co/v1';
const JAMENDO = 'https://api.jamendo.com/v3.0';
const BATAS = 20;

async function ambilJson(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

function buat(sumber, idSumber, f) {
  return {
    kunci: sumber + ':' + idSumber, sumber: sumber, idSumber: String(idSumber),
    judul: f.judul || 'Tanpa judul', artis: f.artis || 'Tidak diketahui',
    durasi: Math.round(Number(f.durasi) || 0), cover: f.cover || '', url: f.url || '', lisensi: f.lisensi || ''
  };
}

// ---------------- Audius ----------------
export function urlAudius(id) {
  return AUDIUS + '/tracks/' + encodeURIComponent(id) + '/stream?app_name=' + encodeURIComponent(CONFIG.AUDIUS_APP_NAME);
}

function dariAudius(t) {
  if (!t || !t.id || t.is_streamable === false) return null;
  var art = t.artwork || {};
  return buat('audius', t.id, {
    judul: t.title, artis: t.user && t.user.name, durasi: t.duration,
    cover: art['480x480'] || art['150x150'] || art['1000x1000'] || '',
    url: urlAudius(t.id),
    lisensi: 'Audius'
  });
}

const audius = {
  nama: 'Audius',
  async cari(q) {
    const d = await ambilJson(AUDIUS + '/tracks/search?query=' + encodeURIComponent(q) + '&limit=' + BATAS + '&app_name=' + encodeURIComponent(CONFIG.AUDIUS_APP_NAME));
    return (d.data || []).map(dariAudius).filter(Boolean);
  },
  async populer() {
    const d = await ambilJson(AUDIUS + '/tracks/trending?limit=' + BATAS + '&app_name=' + encodeURIComponent(CONFIG.AUDIUS_APP_NAME));
    return (d.data || []).map(dariAudius).filter(Boolean);
  }
};

// ---------------- Jamendo ----------------
function dariJamendo(t) {
  if (!t || !t.id || !t.audio || t.audio_allowed === false) return null;
  return buat('jamendo', t.id, {
    judul: t.name, artis: t.artist_name, durasi: t.duration, cover: t.image || t.album_image || '',
    url: t.audio, lisensi: t.license_ccurl ? 'Creative Commons' : 'Jamendo'
  });
}

function jamendoUrl(param) {
  return JAMENDO + '/tracks/?client_id=' + encodeURIComponent(CONFIG.JAMENDO_CLIENT_ID) +
    '&format=json&limit=' + BATAS + '&audioformat=mp32&imagesize=300&include=licenses&' + param;
}

async function jamendoAmbil(param) {
  if (!CONFIG.JAMENDO_CLIENT_ID) throw new Error('JAMENDO_CLIENT_ID kosong');
  const d = await ambilJson(jamendoUrl(param));
  if (d.headers && d.headers.status === 'failed') throw new Error(d.headers.error_message || 'Jamendo gagal');
  return (d.results || []).map(dariJamendo).filter(Boolean);
}

const jamendo = {
  nama: 'Jamendo',
  cari(q) { return jamendoAmbil('search=' + encodeURIComponent(q)); },
  populer() { return jamendoAmbil('order=popularity_week'); }
};

// Alamat audio yang bisa diputar untuk lagu yang berasal dari database (tanpa url tersimpan).
export async function resolusiUrl(t) {
  if (t.url) return t.url;
  if (t.sumber === 'audius') return urlAudius(t.idSumber);
  if (t.sumber === 'jamendo') {
    const h = await jamendoAmbil('id=' + encodeURIComponent(t.idSumber));
    if (!h.length) throw new Error('lagu Jamendo tidak tersedia');
    return h[0].url;
  }
  throw new Error('sumber tidak dikenal');
}

const deua = { nama: 'Deua', cari: cariDeua, populer: populerDeua };
export const SUMBER = { deua: deua, audius: audius, jamendo: jamendo };

// Jalankan semua sumber bersamaan; satu sumber gagal tidak menggagalkan yang lain.
// Hasil digabung selang-seling supaya kedua sumber tampil seimbang.
export async function kumpulkan(aksi, q, aktif) {
  const nama = Object.keys(SUMBER).filter(n => !aktif || aktif === 'semua' || aktif === n);
  const hasil = await Promise.all(nama.map(n =>
    SUMBER[n][aksi](q).then(l => ({ n: n, l: l }), e => ({ n: n, l: [], galat: String(e && e.message || e) }))
  ));
  const gabung = [], lihat = {};
  const maks = Math.max.apply(null, hasil.map(h => h.l.length).concat([0]));
  for (let i = 0; i < maks; i++) {
    hasil.forEach(h => {
      const t = h.l[i];
      if (t && !lihat[t.kunci]) { lihat[t.kunci] = 1; gabung.push(t); }
    });
  }
  return { lagu: gabung, galat: hasil.filter(h => h.galat).map(h => ({ sumber: h.n, pesan: h.galat })) };
}
