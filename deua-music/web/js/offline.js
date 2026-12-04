// Simpanan offline di IndexedDB: berkas audio + metadata + sampul. Hanya sumber 'deua' dan 'jamendo'
// (Audius hanya untuk streaming). Peta `tersimpan` (kunci → 1) dibaca sinkron oleh daftar lagu dan pemutar.
import { resolusiUrl } from './sumber.js';

const NAMA_DB = 'deua-music', STORE = 'lagu';
const BOLEH = { deua: 1, jamendo: 1 };
const BATAS_BERKAS = 40 * 1024 * 1024, BATAS_JUMLAH = 150;

export const tersimpan = {};            // kunci → 1
let dbP = null, siapDibaca = null;
const urlAktif = {};                    // kunci → { audio, sampul } object URL yang masih dipakai

function buka() {
  if (dbP) return dbP;
  dbP = new Promise((ok, gagal) => {
    if (!('indexedDB' in window)) { gagal(new Error('Penyimpanan offline tidak didukung di peramban ini.')); return; }
    const r = indexedDB.open(NAMA_DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'kunci' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => gagal(new Error('Penyimpanan offline tidak bisa dibuka.'));
  });
  dbP.catch(() => { dbP = null; });
  return dbP;
}
function tx(mode, f) {
  return buka().then(db => new Promise((ok, gagal) => {
    const t = db.transaction(STORE, mode), s = t.objectStore(STORE);
    let hasil;
    const r = f(s);
    if (r) r.onsuccess = () => { hasil = r.result; };
    t.oncomplete = () => ok(hasil);
    t.onerror = t.onabort = () => gagal(t.error || new Error('Gagal menulis penyimpanan offline.'));
  }));
}

export const bisaOffline = t => !!(t && BOLEH[t.sumber]);
export const adaOffline = kunci => !!tersimpan[kunci];

// Muat daftar kunci sekali di awal (aman dipanggil berulang).
export function mulai() {
  if (!siapDibaca) siapDibaca = tx('readonly', s => s.getAllKeys()).then(k => { (k || []).forEach(x => { tersimpan[x] = 1; }); }).catch(() => {});
  return siapDibaca;
}

export async function semua() {
  const baris = await tx('readonly', s => s.getAll());
  return (baris || []).sort((a, b) => b.waktu - a.waktu);
}

// Bentuk lagu yang dipakai pemutar/daftar, dengan sampul dari IndexedDB bila ada.
function dariBaris(b) {
  const u = urlAktif[b.kunci] || (urlAktif[b.kunci] = {});
  if (b.sampul && !u.sampul) u.sampul = URL.createObjectURL(b.sampul);
  return Object.assign({}, b.meta, { cover: u.sampul || b.meta.cover || '', url: '', offline: true });
}
export async function daftarTrack() { return (await semua()).map(dariBaris); }

// Alamat lokal (object URL) untuk diputar; null bila tidak tersimpan.
export async function urlLokal(kunci) {
  if (!tersimpan[kunci]) return null;
  const u = urlAktif[kunci] || (urlAktif[kunci] = {});
  if (u.audio) return u.audio;
  const b = await tx('readonly', s => s.get(kunci));
  if (!b || !b.audio) { delete tersimpan[kunci]; return null; }
  u.audio = URL.createObjectURL(b.audio);
  return u.audio;
}

async function ambilBlob(url, kemajuan, batas) {
  let r;
  try { r = await fetch(url, { mode: 'cors', credentials: 'omit' }); }
  catch (e) { const g = new Error(navigator.onLine === false ? 'Tidak ada koneksi internet.' : 'Server musik tidak mengizinkan unduhan di peramban ini.'); g.kode = 'cors'; throw g; }
  if (!r.ok) throw new Error('Unduhan gagal (' + r.status + ').');
  const total = Number(r.headers.get('content-length')) || 0;
  if (total > batas) throw new Error('File terlalu besar untuk disimpan offline.');
  if (!r.body || !r.body.getReader) { const b = await r.blob(); if (b.size > batas) throw new Error('File terlalu besar untuk disimpan offline.'); return b; }
  const rd = r.body.getReader(), bagian = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    bagian.push(value); n += value.length;
    if (n > batas) { try { rd.cancel(); } catch (e) {} throw new Error('File terlalu besar untuk disimpan offline.'); }
    if (kemajuan && total) kemajuan(n / total);
  }
  return new Blob(bagian, { type: r.headers.get('content-type') || '' });
}

// kemajuan(0..1) opsional. Melempar Error berpesan bila gagal.
export async function simpan(t, kemajuan) {
  if (!bisaOffline(t)) throw new Error('Lagu dari ' + (t.sumber === 'audius' ? 'Audius' : 'sumber ini') + ' hanya bisa diputar online.');
  if (tersimpan[t.kunci]) return 'sudah';
  if (Object.keys(tersimpan).length >= BATAS_JUMLAH) throw new Error('Penyimpanan offline penuh (maks ' + BATAS_JUMLAH + ' lagu). Hapus beberapa dulu.');
  const url = t.url || await resolusiUrl(t);
  let audio = await ambilBlob(url, kemajuan, BATAS_BERKAS);
  if (!/^audio\//.test(audio.type)) audio = new Blob([audio], { type: 'audio/mpeg' });
  let sampul = null;
  if (t.cover) { try { sampul = await ambilBlob(t.cover, null, 2 * 1024 * 1024); if (!/^image\//.test(sampul.type)) sampul = null; } catch (e) { sampul = null; } }
  const meta = { kunci: t.kunci, sumber: t.sumber, idSumber: t.idSumber, judul: t.judul, artis: t.artis, durasi: t.durasi || 0, cover: /^blob:/.test(t.cover || '') ? '' : (t.cover || ''), lisensi: t.lisensi || '', laguId: t.laguId };
  try { await tx('readwrite', s => s.put({ kunci: t.kunci, meta: meta, audio: audio, sampul: sampul, ukuran: audio.size + (sampul ? sampul.size : 0), waktu: Date.now() })); }
  catch (e) { throw new Error(e && e.name === 'QuotaExceededError' ? 'Ruang penyimpanan perangkat tidak cukup.' : 'Gagal menyimpan offline.'); }
  tersimpan[t.kunci] = 1;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return 'ok';
}

export async function hapus(kunci) {
  await tx('readwrite', s => s.delete(kunci));
  delete tersimpan[kunci];
  const u = urlAktif[kunci];
  if (u) { if (u.audio) URL.revokeObjectURL(u.audio); if (u.sampul) URL.revokeObjectURL(u.sampul); delete urlAktif[kunci]; }
}

export async function hapusSemua() { for (const k of Object.keys(tersimpan)) await hapus(k); }

export async function ringkasan() {
  const baris = await semua();
  return { jumlah: baris.length, ukuran: baris.reduce((a, b) => a + (b.ukuran || 0), 0) };
}
export const mb = n => (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB';
