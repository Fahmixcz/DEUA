// =====================================================================
// PRESENTASI — presentasi bersama (Host mengunggah & mengoperasikan; Penonton bisa diangkat jadi Operator)
// Tempel sebagai file baru di proyek Apps Script (timpa Presentasi.gs lama), lalu deploy ulang.
// Versi cepat: akun dicache per token, pindah slide tidak menulis sheet setiap klik.
// Bergantung pada Code.gs: akunDariToken_, ensureSheet_, denganKunci_, teks_, addLog_, BATAS_SISWA.
// Sheet PPT_Sesi: kode | host | state(json) | deckId (daftar id berkas potongan deck di Drive, json) | dibuat
// State hidup disimpan di CacheService (cepat); sheet dipakai sebagai cadangan.
// =====================================================================
const PPT_SHEET = 'PPT_Sesi', PPT_HDR = ['kode', 'host', 'state', 'deckId', 'dibuat'], PPT_TTL = 21600;

function pptGagal_(m) { return { success: false, message: m }; }
function pptHabis_() { return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' }; }

// Dipanggil setiap polling oleh setiap peserta. akunDariToken_ membaca SELURUH sheet Siswa tiap kali, jadi hasilnya
// disimpan 10 menit di cache (per token). Sesi yang sudah habis tetap langsung ditolak (kunci sesi_ dicek setiap panggilan).
function pptAkun_(token) {
  token = String(token || '');
  if (!token) return null;
  const c = CacheService.getScriptCache(), kp = 'pptu_' + token;
  const got = c.getAll(['sesi_' + token, kp]);
  if (!got['sesi_' + token]) return null;
  if (got[kp]) { try { return JSON.parse(got[kp]); } catch (e) {} }
  const a = akunDariToken_(token);
  if (!a) return null;
  const u = { id: String(a.absen), n: a.nama, r: a.guru ? 'guru' : (a.tamu || a.absen > BATAS_SISWA ? 'tamu' : 'siswa') };
  try { c.put(kp, JSON.stringify(u), 600); } catch (e) {}
  return u;
}

function pptBaris_(kode) {
  const sh = ensureSheet_(PPT_SHEET, PPT_HDR), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === kode) return { sh: sh, i: i + 1, v: v[i] };
  return null;
}
function pptBaca_(kode) {
  const c = CacheService.getScriptCache().get('ppt_' + kode);
  if (c) return JSON.parse(c);
  const r = pptBaris_(kode);
  return r ? JSON.parse(r.v[2]) : null;
}
function pptTulis_(s, simpan) {
  CacheService.getScriptCache().put('ppt_' + s.k, JSON.stringify(s), PPT_TTL);
  if (simpan) { const r = pptBaris_(s.k); if (r) r.sh.getRange(r.i, 3).setValue(JSON.stringify(s)); }
}

// ---- Kehadiran ------------------------------------------------------
// Setiap PERANGKAT menulis kuncinya sendiri (pph_<kode>_<cid>), jadi denyut jantung dua penonton tidak
// lagi saling menimpa (itu penyebab hitungan "1 penonton"). Daftar perangkat (roster) hanya ditambah
// saat perangkat baru muncul dan memperbaiki dirinya sendiri di polling berikutnya bila sempat tertimpa.
const PPT_MAX_PERANGKAT = 80, PPT_BASI_MS = 30 * 60 * 1000, PPT_ONLINE_MS = 15000;
function pptCid_(cid, u) { return String(cid || u.id).replace(/[^\w-]/g, '').slice(0, 24) || String(u.id); }
function pptHb_(kode, u, cid) {
  const c = CacheService.getScriptCache(), now = Date.now(), rk = 'ppr_' + kode;
  let roster = []; try { roster = JSON.parse(c.get(rk) || '[]'); } catch (e) {}
  if (u) {
    cid = pptCid_(cid, u);
    c.put('pph_' + kode + '_' + cid, JSON.stringify({ id: u.id, n: u.n, r: u.r, t: now }), PPT_TTL);
    if (roster.indexOf(cid) < 0) { roster.push(cid); c.put(rk, JSON.stringify(roster.slice(-PPT_MAX_PERANGKAT)), PPT_TTL); }
  }
  const got = roster.length ? c.getAll(roster.map(x => 'pph_' + kode + '_' + x)) : {}, p = {};
  roster.forEach(x => {
    let e = null; try { e = JSON.parse(got['pph_' + kode + '_' + x] || 'null'); } catch (z) {}
    if (!e || now - e.t > PPT_BASI_MS) return;
    const o = p[e.id] || (p[e.id] = { n: e.n, r: e.r, t: 0, c: 0 });
    if (e.t > o.t) o.t = e.t;
    if (now - e.t < PPT_ONLINE_MS) o.c++;      // c = jumlah perangkat akun ini yang sedang terhubung
  });
  return p;
}
function pptPergiGAS(token, kode, cid) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase();
  CacheService.getScriptCache().remove('pph_' + kode + '_' + pptCid_(cid, u));
  return { success: true };
}

function pptOp_(s, u) { return s.h === u.id || s.o.indexOf(u.id) >= 0 || !!s.bebas || (u.r === 'guru' && !!s.go); }

// Aturan hak akses. h = host, op = operator (host, ditunjuk, mode bebas, atau guru otomatis), tamu = hanya menonton.
function pptTerap_(s, u, a, d) {
  const id = u.id, h = s.h === id, op = pptOp_(s, u), tamu = u.r === 'tamu', n = Date.now(), R = x => x != null ? String(x) : '';
  const MOP = 'Hanya operator yang bisa mengatur slide.', MH = 'Hanya host yang bisa melakukan ini.', MT = 'Akun tamu hanya bisa menonton.';
  switch (a) {
    case 'gabung': break;
    case 'slide': if (!op) return MOP; s.i = Math.max(0, Math.min(s.n - 1, Number(d) | 0)); s.hm = false; break;
    case 'hitam': if (!op) return MOP; s.hm = !!d; break;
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
    case 'reaksi':
      if (tamu) return MT; if (['👍', '👏', '😮', '❓', '❤️'].indexOf(d) < 0) return 'Reaksi tidak dikenal.';
      s.re = s.re.filter(r => n - r.t < 6000).concat([{ e: d, t: n, k: Math.random().toString(36).slice(2, 7) }]).slice(-15); break;
    case 'akhiri': if (!h) return MH; s.x = 1; break;
    default: return 'Aksi tidak dikenal.';
  }
  return null;
}

function pptSayaGAS(token) {
  const u = pptAkun_(token);
  return u ? { success: true, akun: u } : pptHabis_();
}

// ---- Deck: dikirim berpotong-potong (satu berkas Drive per potong) supaya deck besar tidak gagal ----
function pptIds_(x) { x = String(x || ''); if (!x) return []; try { const a = JSON.parse(x); return Array.isArray(a) ? a : [String(a)]; } catch (e) { return [x]; } }

function pptBersih_() {   // buang berkas deck sesi yang sudah lebih dari 3 hari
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
  pptBersih_();
  return denganKunci_(() => {
    let kode; do { kode = Utilities.getUuid().replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase(); } while (pptBaris_(kode));
    const s = { k: kode, j: teks_(judul, 80) || 'Presentasi', h: u.id, o: [], m: [], i: 0, n: n, hm: false, ls: null,
      bebas: false, go: true, bn: true, tm: true, p: {}, q: [], re: [], v: 1, x: 0 };
    ensureSheet_(PPT_SHEET, PPT_HDR).appendRow([kode, u.id, JSON.stringify(s), '[]', new Date()]);
    pptTulis_(s, false);
    addLog_(u.n, 'Presentasi', 'Memulai sesi ' + kode + ': ' + s.j);
    return { success: true, kode: kode, state: s };
  });
}

// Potongan ke-i deck (host saja, berurutan mulai 0).
function pptUnggahGAS(token, kode, i, potongan) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase(); i = Number(i) | 0;
  const r = pptBaris_(kode); if (!r) return pptGagal_('Sesi tidak ditemukan.');
  if (String(r.v[1]) !== u.id) return pptGagal_('Hanya host yang bisa mengunggah slide.');
  const ids = pptIds_(r.v[3]);
  if (i !== ids.length) return pptGagal_('Urutan potongan salah, ulangi unggah.');
  ids.push(DriveApp.createFile('PPT_' + kode + '_' + i + '.json', String(potongan), MimeType.PLAIN_TEXT).getId());
  r.sh.getRange(r.i, 4).setValue(JSON.stringify(ids));
  return { success: true, ada: ids.length };
}

// i kosong = seluruh deck sekaligus (kompatibel dengan versi lama); i angka = satu potong.
function pptDeckGAS(token, kode, i) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  const r = pptBaris_(String(kode || '').toUpperCase());
  if (!r) return pptGagal_('Kode sesi tidak ditemukan.');
  const ids = pptIds_(r.v[3]);
  if (!ids.length) return pptGagal_('Slide belum selesai diunggah atau sudah dihapus.');
  const baca = k => DriveApp.getFileById(ids[k]).getBlob().getDataAsString();
  if (i == null) return { success: true, total: 1, i: 0, deck: ids.map((x, k) => baca(k)).join('') };
  i = Number(i) | 0; if (i < 0 || i >= ids.length) return pptGagal_('Potongan tidak ada.');
  return { success: true, total: ids.length, i: i, deck: baca(i) };
}

// Dipanggil berkala oleh semua peserta (polling). Tanpa kunci supaya cepat.
function pptKeadaanGAS(token, kode, cid) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase();
  const s = pptBaca_(kode); if (!s) return pptGagal_('Sesi tidak ditemukan.');
  s.p = pptHb_(kode, u, cid); s.sn = Date.now();
  const l = CacheService.getScriptCache().get('ppl_' + kode);
  s.ls = l ? JSON.parse(l) : null;
  return { success: true, state: s };
}

// Aksi yang sering terjadi tidak boleh menulis ke Spreadsheet setiap kali (itu yang membuat pindah slide terasa lambat).
// State hidup ada di CacheService; slide dicadangkan ke sheet paling sering tiap 15 detik.
const PPT_RINGAN = { slide: 1, hitam: 1, reaksi: 1, gabung: 1 };
function pptKunciRingan_(fn) {   // kunci tanpa SpreadsheetApp.flush()
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function pptAksiGAS(token, kode, aksi, dJson, cid) {
  const u = pptAkun_(token); if (!u) return pptHabis_();
  kode = String(kode || '').toUpperCase();
  let d = null; try { d = JSON.parse(dJson); } catch (e) {}
  if (aksi === 'laser') {   // sangat sering: tanpa kunci, disimpan terpisah dari state
    const s0 = pptBaca_(kode); if (!s0 || !pptOp_(s0, u)) return pptGagal_('Hanya operator yang bisa memakai laser.');
    const c = CacheService.getScriptCache();
    if (d) c.put('ppl_' + kode, JSON.stringify({ x: Number(d.x) || 0, y: Number(d.y) || 0, t: Date.now() }), 30); else c.remove('ppl_' + kode);
    return { success: true };
  }
  const ringan = !!PPT_RINGAN[aksi];
  const hb = (aksi === 'slide' || aksi === 'hitam' || aksi === 'reaksi') ? null : pptHb_(kode, u, cid);   // di luar kunci
  const jalan = () => {
    const s = pptBaca_(kode); if (!s) return pptGagal_('Sesi tidak ditemukan.');
    if (s.x && aksi !== 'gabung') return pptGagal_('Sesi sudah berakhir.');
    if (hb) s.p = hb;   // kehadiran yang basi tidak masalah: setiap polling menimpanya dengan data terbaru
    const e = pptTerap_(s, u, aksi, d); if (e) return pptGagal_(e);
    s.v++; s.sn = Date.now(); s.ls = null;
    let simpan = !ringan;
    if (aksi === 'slide') {
      const c = CacheService.getScriptCache();
      if (!c.get('pps_' + kode)) { c.put('pps_' + kode, '1', 15); simpan = true; }
    }
    pptTulis_(s, simpan);
    return { success: true, state: s };
  };
  return ringan ? pptKunciRingan_(jalan) : denganKunci_(jalan);
}
