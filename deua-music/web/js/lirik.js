// Lirik sinkron: lirik_lrc milik lagu Deua; bila kosong diambil dari LRCLIB (gratis, tanpa kunci) lalu disimpan di cache lokal.
// Logika murni (parseLrc, cariBaris) dipisah dari jaringan agar mudah diuji.

const API = 'https://lrclib.net/api/';
const AWAL = 'dm_lirik_', INDEKS = 'dm_lirik_idx';
const MAKS_CACHE = 120, TTL_KOSONG = 3 * 86400e3, WAKTU_HABIS = 8000;

// "[01:23.45] baris" → { baris: [{ t: detik, s: teks }], sinkron }. Tanpa penanda waktu → teks biasa (sinkron: false).
export function parseLrc(teks) {
  const mentah = String(teks || '').replace(/\r/g, '').split('\n');
  const baris = [];
  let offset = 0, adaWaktu = false;
  const polaWaktu = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  for (const b of mentah) {
    const meta = /^\s*\[(ar|ti|al|by|au|length|re|ve|offset):([^\]]*)\]\s*$/i.exec(b);
    if (meta) { if (meta[1].toLowerCase() === 'offset') offset = (parseInt(meta[2], 10) || 0) / 1000; continue; }
    const stempel = [];
    let m; polaWaktu.lastIndex = 0;
    while ((m = polaWaktu.exec(b))) {
      const pecahan = m[3] ? parseInt(m[3], 10) / Math.pow(10, m[3].length) : 0;
      stempel.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + pecahan);
    }
    const s = b.replace(polaWaktu, '').replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();   // buang juga tanda per kata
    if (stempel.length) { adaWaktu = true; if (s) stempel.forEach(t => baris.push({ t, s })); }
    else if (s) baris.push({ t: -1, s });
  }
  if (adaWaktu) return { baris: baris.filter(x => x.t >= 0).map(x => ({ t: Math.max(0, x.t - offset), s: x.s })).sort((a, b) => a.t - b.t), sinkron: true };
  return { baris: baris.map(x => ({ t: -1, s: x.s })), sinkron: false };
}

// Indeks baris yang sedang dinyanyikan pada detik `w` (-1 bila belum mulai). Pencarian biner.
export function cariBaris(baris, w) {
  let a = 0, b = baris.length - 1, hasil = -1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (baris[m].t <= w) { hasil = m; a = m + 1; } else b = m - 1;
  }
  return hasil;
}

// ---------------------------------------------------------------- cache lokal (localStorage, tanpa galat bila diblokir)
function baca(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_e) { return null; } }
function tulis(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_e) { return false; } }

function cacheAmbil(kunci) {
  const d = baca(AWAL + kunci);
  if (!d) return null;
  if (d.kosong && Date.now() - d.waktu > TTL_KOSONG) { try { localStorage.removeItem(AWAL + kunci); } catch (_e) { /* abaikan */ } return null; }
  return d;
}
function cacheSimpan(kunci, d) {
  d.waktu = Date.now();
  let idx = baca(INDEKS) || [];
  idx = idx.filter(k => k !== kunci); idx.push(kunci);
  while (idx.length > MAKS_CACHE) { try { localStorage.removeItem(AWAL + idx.shift()); } catch (_e) { /* abaikan */ } }
  if (!tulis(AWAL + kunci, d)) {   // penyimpanan penuh: buang separuh yang tertua lalu coba sekali lagi
    idx.splice(0, Math.ceil(idx.length / 2)).forEach(k => { try { localStorage.removeItem(AWAL + k); } catch (_e) { /* abaikan */ } });
    tulis(AWAL + kunci, d);
  }
  tulis(INDEKS, idx);
}

// ---------------------------------------------------------------- LRCLIB
const bersihJudul = s => String(s || '').replace(/\s*[(\[][^)\]]*(feat|ft|remaster|live|version|edit|official|lyrics?)[^)\]]*[)\]]/gi, '').replace(/\s+/g, ' ').trim();
const artisUtama = s => String(s || '').split(/\s*(?:,|;|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i)[0].trim();

async function ambilJson(url, f = fetch) {
  const k = new AbortController(), t = setTimeout(() => k.abort(), WAKTU_HABIS);
  try {
    const r = await f(url, { signal: k.signal, headers: { Accept: 'application/json' } });
    if (r.status === 404) return { tidakAda: true };
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { data: await r.json() };
  } finally { clearTimeout(t); }
}

const pilih = (r) => r && (r.syncedLyrics || r.plainLyrics) ? { lrc: r.syncedLyrics || '', polos: r.plainLyrics || '' } : null;

// Mengembalikan { lrc, polos } atau null (tidak ada). Melempar bila jaringan gagal.
export async function dariLrclib(lagu, f = fetch) {
  const judul = bersihJudul(lagu.judul), artis = artisUtama(lagu.artis);
  if (!judul) return null;
  const p = new URLSearchParams({ track_name: judul, artist_name: artis });
  if (lagu.durasi > 0) p.set('duration', String(Math.round(lagu.durasi)));
  const g = await ambilJson(API + 'get?' + p.toString(), f);
  const langsung = g.data && pilih(g.data);
  if (langsung) return langsung;
  // Cadangan: pencarian, pilih hasil yang durasinya paling dekat (maks selisih 6 detik bila durasi diketahui)
  const c = await ambilJson(API + 'search?' + new URLSearchParams({ track_name: judul, artist_name: artis }).toString(), f);
  const daftar = (Array.isArray(c.data) ? c.data : []).filter(x => x && !x.instrumental && (x.syncedLyrics || x.plainLyrics));
  if (!daftar.length) return null;
  const jarak = x => lagu.durasi > 0 && x.duration ? Math.abs(x.duration - lagu.durasi) : 0;
  daftar.sort((a, b) => (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0) || jarak(a) - jarak(b));
  if (lagu.durasi > 0 && daftar[0].duration && jarak(daftar[0]) > 6) return null;
  return pilih(daftar[0]);
}

// Hasil: { status: 'ok', baris, sinkron, sumber } | { status: 'kosong' } | { status: 'galat' }
export async function ambilLirik(lagu, f = fetch) {
  if (lagu.lirikLrc && lagu.lirikLrc.trim()) {
    const p = parseLrc(lagu.lirikLrc);
    if (p.baris.length) return { status: 'ok', baris: p.baris, sinkron: p.sinkron, sumber: 'Deua' };
  }
  const c = cacheAmbil(lagu.kunci);
  if (c) return c.kosong ? { status: 'kosong' } : { status: 'ok', baris: c.baris, sinkron: c.sinkron, sumber: 'LRCLIB' };
  let hasil;
  try { hasil = await dariLrclib(lagu, f); } catch (_e) { return { status: 'galat' }; }   // galat jaringan tidak disimpan di cache
  const p = hasil && parseLrc(hasil.lrc || hasil.polos);
  if (!p || !p.baris.length) { cacheSimpan(lagu.kunci, { kosong: true }); return { status: 'kosong' }; }
  cacheSimpan(lagu.kunci, { baris: p.baris, sinkron: p.sinkron });
  return { status: 'ok', baris: p.baris, sinkron: p.sinkron, sumber: 'LRCLIB' };
}
