// =====================================================================
// PRESENTASI (versi cepat) — tempel menimpa Presentasi.gs lama, lalu deploy versi baru.
// Fungsi publik & format respons SAMA dengan versi lama, jadi Index.html tidak perlu diubah.
// Bergantung pada Code.gs: akunDariToken_, ensureSheet_, teks_, addLog_, BATAS_SISWA.
//
// Yang berubah dibanding versi lama:
//  1. Deck disimpan di CacheService (bukan berkas Drive) -> unggah & unduh ~10x lebih cepat.
//     Drive hanya dipakai bila PPT_CADANG_DRIVE = true (cadangan; membuat unggah lebih lambat).
//  2. Pindah slide / layar hitam / reaksi / gabung TANPA kunci global & tanpa menulis sheet.
//  3. Aksi lain memakai kunci ringan (tanpa SpreadsheetApp.flush) dan cadangan sheet dibatasi tiap 30 dtk.
//  4. Polling: 1 getAll (sesi, akun, state, nav, reaksi, roster, laser, presence sendiri) + 1 getAll peserta.
//     Presence ditulis hanya tiap >4 dtk.
//  5. Unggah tidak lagi membaca sheet; potongan boleh datang tidak berurutan (siap diparalelkan).
// =====================================================================
const PPT_SHEET = 'PPT_Sesi', PPT_HDR = ['kode', 'host', 'state', 'deckId', 'dibuat'], PPT_TTL = 21600;
const PPT_CADANG_DRIVE = false;   // true = salin deck juga ke Drive (aman bila cache terhapus, tapi unggah lambat)
const PPT_BAGI = 32000;           // panjang tiap keping cache (batas nilai CacheService 100 KB)

function pptGagal_(m) { return { success: false, message: m }; }
function pptHabis_() { return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' }; }
function pptC_() { return CacheService.getScriptCache(); }
function pptJ_(x) { if (!x) return null; try { return JSON.parse(x); } catch (e) { return null; } }

function pptAkun_(token) {
  token = String(token || ''); if (!token) return null;
  const c = pptC_(), kp = 'pptu_' + token, got = c.getAll(['sesi_' + token, kp]);
  if (!got['sesi_' + token]) return null;
  const k = pptJ_(got[kp]); if (k) return k;
  const a = akunDariToken_(token); if (!a) return null;
  const u = { id: String(a.absen), n: a.nama, r: a.guru ? 'guru' : (a.tamu || a.absen > BATAS_SISWA ? 'tamu' : 'siswa') };
  try { c.put(kp, JSON.stringify(u), 1800); } catch (e) {}
  return u;
}

// ---- Sheet (hanya cadangan) -------------------------------------------
function pptBaris_(kode) {
  const sh = ensureSheet_(PPT_SHEET, PPT_HDR), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === kode) return { sh: sh, i: i + 1, v: v[i] };
  return null;
}
function pptKunciRingan_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---- State: ppt_ (utama) + ppn_ (slide/hitam, tanpa kunci) + ppx_ (reaksi, tanpa kunci) ----
function pptGabung_(rs, rn, rx) {
  const s = pptJ_(rs); if (!s) return null;
  const n = pptJ_(rn);
  if (n && n.v >= s.v) { s.i = n.i; s.hm = n.hm; s.v = n.v; }   // nav terbaru menang
  const now = Date.now(), x = pptJ_(rx);
  s.re = (x || []).filter(r => now - r.t < 6000);
  return s;
}
function pptBaca_(kode) {
  const c = pptC_(), g = c.getAll(['ppt_' + kode, 'ppn_' + kode, 'ppx_' + kode]);
  const s = pptGabung_(g['ppt_' + kode], g['ppn_' + kode], g['ppx_' + kode]);
  if (s) return s;
  const r = pptBaris_(kode); if (!r) return null;   // cache hilang: pulihkan dari sheet
  const t = pptJ_(r.v[2]); if (t) c.put('ppt_' + kode, JSON.stringify(t), PPT_TTL);
  return t;
}
function pptTulis_(s, paksa) {
  const c = pptC_(); c.put('ppt_' + s.k, JSON.stringify(s), PPT_TTL);
  if (paksa || !c.get('pps_' + s.k)) {          // cadangan ke sheet paling sering tiap 30 detik
    c.put('pps_' + s.k, '1', 30);
    try { const r = pptBaris_(s.k); if (r) r.sh.getRange(r.i, 3).setValue(JSON.stringify(s)); } catch (e) {}
  }
}

// ---- Kehadiran ------------------------------------------------------
const PPT_MAX_PERANGKAT = 80, PPT_BASI_MS = 30 * 60 * 1000, PPT_ONLINE_MS = 15000, PPT_HB_MS = 4000;
function pptCid_(cid, u) { return String(cid || u.id).replace(/[^\w-]/g, '').slice(0, 24) || String(u.id); }
// pre = hasil getAll yang sudah ada (hemat panggilan). Tanpa pre: selalu menulis (dipakai oleh aksi).
function pptHb_(kode, u, cid, pre) {
  const c = pptC_(), now = Date.now(), rk = 'ppr_' + kode;
  let roster = pptJ_(pre ? pre[rk] : c.get(rk)) || [];
  if (u) {
    cid = pptCid_(cid, u);
    const ok = 'pph_' + kode + '_' + cid, own = pre ? pptJ_(pre[ok]) : null;
    if (!own || now - own.t > PPT_HB_MS) c.put(ok, JSON.stringify({ id: u.id, n: u.n, r: u.r, t: now }), PPT_TTL);
    if (roster.indexOf(cid) < 0) { roster.push(cid); c.put(rk, JSON.stringify(roster.slice(-PPT_MAX_PERANGKAT)), PPT_TTL); }
  }
  const got = roster.length ? c.getAll(roster.map(x => 'pph_' + kode + '_' + x)) : {}, p = {};
  roster.forEach(x => {
    const e = pptJ_(got['pph_' + kode + '_' + x]);
    if (!e || now - e.t > PPT_BASI_MS) return;
    const o = p[e.id] || (p[e.id] = { n: e.n, r: e.r, t: 0, c: 0 });
    if (e.t > o.t) o.t = e.t;
    if (now - e.t < PPT_ONLINE_MS) o.c++;
  });
  return p;
}
function pptPergiGAS(token, kode, cid) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  pptC_().remove('pph_' + String(kode || '').toUpperCase() + '_' + pptCid_(cid, u));
  return { success: true };
}

function pptOp_(s, u) { return s.h === u.id || s.o.indexOf(u.id) >= 0 || !!s.bebas || (u.r === 'guru' && !!s.go); }

// slide / hitam / reaksi / gabung ditangani terpisah (tanpa kunci), lihat pptAksiGAS.
function pptTerap_(s, u, a, d) {
  const id = u.id, h = s.h === id, op = pptOp_(s, u), tamu = u.r === 'tamu', n = Date.now(), R = x => x != null ? String(x) : '';
  const MH = 'Hanya host yang bisa melakukan ini.', MT = 'Akun tamu hanya bisa menonton.';
  switch (a) {
    case 'minta':
      if (tamu || op) return 'Anda tidak perlu meminta kendali.';
      if (!s.tm) return 'Host sedang menutup permintaan kendali.';
      if (s.m.indexOf(id) < 0) s.m.push(id); break;
    case 'batalMinta': s.m = s.m.filter(x => x !== id); break;
    case 'setuju': case 'tolak': case 'jadiOp':
      if (!h) return MH; d = R(d); s.m = s.m.filter(x => x !== d);
      if (a !== 'tolak' && s.o.indexOf(d) < 0 && d !== s.h) s.o.push(d); break;
    case 'cabut': if (!h) return MH; s.o = s.o.filter(x => x !== R(d)); break;
    case 'atur':
      if (!h) return MH; d = d || {};
      if (['bebas', 'go', 'bn', 'tm'].indexOf(d.k) < 0) return 'Pengaturan tidak dikenal.';
      s[d.k] = !!d.v; if (d.k === 'tm' && !d.v) s.m = []; break;
    case 'pindahHost': {
      if (!h) return MH; d = R(d); const t = s.p[d];
      if (!t || t.r === 'tamu') return 'Pilih peserta yang bukan tamu.';
      s.o = s.o.filter(x => x !== d); if (s.o.indexOf(s.h) < 0) s.o.push(s.h); s.h = d; break;
    }
    case 'tanya': {
      if (tamu) return MT; const x = String(d || '').trim().slice(0, 200); if (!x) return 'Pertanyaan kosong.';
      s.q.push({ k: n.toString(36) + Math.random().toString(36).slice(2, 5), a: id, n: u.n, x: x, u: [], d: 0 }); s.q = s.q.slice(-50); break;
    }
    case 'dukung': {
      if (tamu) return MT; const q = s.q.find(z => z.k === d); if (!q) return 'Pertanyaan tidak ditemukan.';
      const i = q.u.indexOf(id); if (i < 0) q.u.push(id); else q.u.splice(i, 1); break;
    }
    case 'selesaiT': case 'hapusT': {
      const q = s.q.find(z => z.k === d); if (!q) return 'Pertanyaan tidak ditemukan.';
      if (!(op || q.a === id)) return 'Tidak diizinkan.';
      if (a === 'hapusT') s.q = s.q.filter(z => z !== q); else q.d = q.d ? 0 : 1; break;
    }
    case 'akhiri': if (!h) return MH; s.x = 1; break;
    default: return 'Aksi tidak dikenal.';
  }
  return null;
}

function pptSayaGAS(token) {
  const u = pptAkun_(token);
  return u ? { success: true, akun: u } : pptHabis_();
}

// ---- Deck: disimpan di cache per potongan (pd_<kode>_<i>_<j>), meta di pdm_<kode> ----
function pptIds_(x) { x = String(x || ''); if (!x) return []; try { const a = JSON.parse(x); return Array.isArray(a) ? a : [String(a)]; } catch (e) { return [x]; } }

function pptBersih_() {   // buang berkas Drive lama (hanya sisa versi lama / cadangan), maksimal sekali per 6 jam
  const c = pptC_(); if (c.get('ppt_bersih')) return; c.put('ppt_bersih', '1', 21600);
  try {
    const sh = ensureSheet_(PPT_SHEET, PPT_HDR), v = sh.getDataRange().getValues(), batas = Date.now() - 3 * 86400000;
    for (let i = 1; i < v.length; i++) {
      if (!v[i][3] || !v[i][4] || new Date(v[i][4]).getTime() > batas) continue;
      pptIds_(v[i][3]).forEach(id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} });
      sh.getRange(i + 1, 4).setValue('');
    }
  } catch (e) {}
}

function pptBuatGAS(token, judul, n) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  if (u.r === 'tamu') return pptGagal_('Akun tamu hanya bisa menonton.');
  n = Math.max(1, Math.min(300, Number(n) || 1));
  const c = pptC_();
  let kode, t = 0; do { kode = Utilities.getUuid().replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase(); } while (c.get('ppt_' + kode) && ++t < 20);
  const s = { k: kode, j: teks_(judul, 80) || 'Presentasi', h: u.id, o: [], m: [], i: 0, n: n, hm: false, ls: null,
    bebas: false, go: true, bn: true, tm: true, p: {}, q: [], re: [], v: 1, x: 0 };
  pptTulis_(s, false);                       // sesi langsung hidup di cache
  c.put('pdm_' + kode, JSON.stringify({ c: {} }), PPT_TTL);
  pptKunciRingan_(() => ensureSheet_(PPT_SHEET, PPT_HDR).appendRow([kode, u.id, JSON.stringify(s), '[]', new Date()]));
  pptBersih_();
  addLog_(u.n, 'Presentasi', 'Memulai sesi ' + kode + ': ' + s.j);
  return { success: true, kode: kode, state: s };
}

// Potongan ke-i (host saja). Boleh tidak berurutan.
function pptUnggahGAS(token, kode, i, potongan) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase(); i = Number(i) | 0;
  const c = pptC_(), s = pptJ_(c.get('ppt_' + kode)) || pptBaca_(kode);
  if (!s) return pptGagal_('Sesi tidak ditemukan.');
  if (String(s.h) !== u.id) return pptGagal_('Hanya host yang bisa mengunggah slide.');
  potongan = String(potongan || '');
  const isi = {}, jml = Math.max(1, Math.ceil(potongan.length / PPT_BAGI));
  for (let j = 0; j < jml; j++) isi['pd_' + kode + '_' + i + '_' + j] = potongan.slice(j * PPT_BAGI, (j + 1) * PPT_BAGI);
  c.putAll(isi, PPT_TTL);
  const m = pptJ_(c.get('pdm_' + kode)) || { c: {} };
  m.c[i] = jml; c.put('pdm_' + kode, JSON.stringify(m), PPT_TTL);
  if (PPT_CADANG_DRIVE) {
    const r = pptBaris_(kode);
    if (r) { const ids = pptIds_(r.v[3]); ids[i] = DriveApp.createFile('PPT_' + kode + '_' + i + '.json', potongan, MimeType.PLAIN_TEXT).getId(); r.sh.getRange(r.i, 4).setValue(JSON.stringify(ids)); }
  }
  return { success: true, ada: Object.keys(m.c).length };
}

// i kosong = seluruh deck; i angka = satu potong.
function pptDeckGAS(token, kode, i) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase();
  const c = pptC_(), m = pptJ_(c.get('pdm_' + kode)), n = m ? Object.keys(m.c).length : 0;
  if (n) {
    const ambil = k => {
      const j = m.c[k]; if (!j) return null;
      const keys = []; for (let x = 0; x < j; x++) keys.push('pd_' + kode + '_' + k + '_' + x);
      const g = c.getAll(keys); let out = '';
      for (let x = 0; x < j; x++) { const p = g[keys[x]]; if (p == null) return null; out += p; }
      return out;
    };
    if (i == null) { let all = ''; for (let k = 0; k < n; k++) { const p = ambil(k); if (p == null) { all = null; break; } all += p; } if (all != null) return { success: true, total: 1, i: 0, deck: all }; }
    else { i = Number(i) | 0; if (i < 0 || i >= n) return pptGagal_('Potongan tidak ada.'); const p = ambil(i); if (p != null) return { success: true, total: n, i: i, deck: p }; }
  }
  // cadangan: Drive (sesi lama / cache terhapus)
  const r = pptBaris_(kode); if (!r) return pptGagal_('Kode sesi tidak ditemukan.');
  const ids = pptIds_(r.v[3]).filter(Boolean);
  if (!ids.length) return pptGagal_('Slide belum selesai diunggah atau sudah kedaluwarsa. Minta host mengunggah ulang.');
  const baca = k => DriveApp.getFileById(ids[k]).getBlob().getDataAsString();
  if (i == null) return { success: true, total: 1, i: 0, deck: ids.map((x, k) => baca(k)).join('') };
  i = Number(i) | 0; if (i < 0 || i >= ids.length) return pptGagal_('Potongan tidak ada.');
  return { success: true, total: ids.length, i: i, deck: baca(i) };
}

// ---- Polling: 1 getAll besar + 1 getAll peserta, tanpa kunci ----
function pptKeadaanGAS(token, kode, cid) {
  token = String(token || ''); if (!token) return pptHabis_();
  kode = String(kode || '').toUpperCase();
  const c = pptC_(), cid0 = String(cid || '').replace(/[^\w-]/g, '').slice(0, 24);
  const keys = ['sesi_' + token, 'pptu_' + token, 'ppt_' + kode, 'ppn_' + kode, 'ppx_' + kode, 'ppr_' + kode, 'ppl_' + kode];
  if (cid0) keys.push('pph_' + kode + '_' + cid0);
  const g = c.getAll(keys);
  if (!g['sesi_' + token]) return pptHabis_();
  let u = pptJ_(g['pptu_' + token]);
  if (!u) { u = pptAkun_(token); if (!u) return pptHabis_(); }
  const s = pptGabung_(g['ppt_' + kode], g['ppn_' + kode], g['ppx_' + kode]) || pptBaca_(kode);
  if (!s) return pptGagal_('Sesi tidak ditemukan.');
  s.p = pptHb_(kode, u, cid, g); s.sn = Date.now();
  s.ls = pptJ_(g['ppl_' + kode]);
  return { success: true, state: s };
}

function pptAksiGAS(token, kode, aksi, dJson, cid) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase();
  let d = null; try { d = JSON.parse(dJson); } catch (e) {}
  const c = pptC_(), now = Date.now();

  if (aksi === 'laser') {
    const s0 = pptBaca_(kode); if (!s0 || !pptOp_(s0, u)) return pptGagal_('Hanya operator yang bisa memakai laser.');
    if (d) c.put('ppl_' + kode, JSON.stringify({ x: Number(d.x) || 0, y: Number(d.y) || 0, t: now }), 30); else c.remove('ppl_' + kode);
    return { success: true };
  }

  // ---- jalur cepat TANPA kunci: slide, hitam, reaksi, gabung ----
  if (aksi === 'slide' || aksi === 'hitam' || aksi === 'reaksi' || aksi === 'gabung') {
    const s = pptBaca_(kode); if (!s) return pptGagal_('Sesi tidak ditemukan.');
    if (s.x && aksi !== 'gabung') return pptGagal_('Sesi sudah berakhir.');
    if (aksi === 'gabung') { s.p = pptHb_(kode, u, cid); s.sn = now; return { success: true, state: s }; }
    if (aksi === 'reaksi') {
      if (u.r === 'tamu') return pptGagal_('Akun tamu hanya bisa menonton.');
      if (['👍', '👏', '😮', '❓', '❤️'].indexOf(d) < 0) return pptGagal_('Reaksi tidak dikenal.');
      const x = (pptJ_(c.get('ppx_' + kode)) || []).filter(r => now - r.t < 6000).concat([{ e: d, t: now, k: Math.random().toString(36).slice(2, 7) }]).slice(-15);
      c.put('ppx_' + kode, JSON.stringify(x), 60);
      s.re = x; s.sn = now; s.ls = null; return { success: true, state: s };
    }
    if (!pptOp_(s, u)) return pptGagal_('Hanya operator yang bisa mengatur slide.');
    const nav = { i: s.i, hm: s.hm, v: s.v + 1 };
    if (aksi === 'slide') { nav.i = Math.max(0, Math.min(s.n - 1, Number(d) | 0)); nav.hm = false; } else nav.hm = !!d;
    c.put('ppn_' + kode, JSON.stringify(nav), PPT_TTL);
    s.i = nav.i; s.hm = nav.hm; s.v = nav.v; s.sn = now; s.ls = null;
    return { success: true, state: s };
  }

  // ---- aksi lain: kunci ringan (hanya operasi cache), cadangan sheet dibatasi ----
  const hb = pptHb_(kode, u, cid);   // di luar kunci
  return pptKunciRingan_(() => {
    const s = pptBaca_(kode); if (!s) return pptGagal_('Sesi tidak ditemukan.');
    if (s.x) return pptGagal_('Sesi sudah berakhir.');
    s.p = hb;
    const e = pptTerap_(s, u, aksi, d); if (e) return pptGagal_(e);
    s.v++; s.sn = Date.now(); s.ls = null;
    pptTulis_(s, aksi === 'akhiri' || aksi === 'atur' || aksi === 'pindahHost');
    return { success: true, state: s };
  });
}