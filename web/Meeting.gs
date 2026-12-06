// =====================================================================
// MEETING (versi cepat: polling 2 getAll + 1 putAll) — rapat video realtime (WebRTC mesh + signaling lewat Apps Script)
// Tempel sebagai file baru "Meeting.gs" di proyek Apps Script, lalu deploy ulang (versi baru).
// Bergantung pada Code.gs: akunDariToken_, ensureSheet_, teks_, addLog_, BATAS_SISWA.
//
// Arsitektur (semua di CacheService, TIDAK menulis Spreadsheet saat rapat berjalan):
//   mt_<kode>            state ruang (kecil): pengaturan, host, poll, timer, perintah, reaksi, catatan
//   mtp_<kode>_<cid>     kehadiran satu PERANGKAT (ditulis perangkat itu sendiri -> tidak saling menimpa)
//   mtr_<kode>           daftar perangkat (roster)
//   mtc_<kode>           riwayat chat
//   mtw_<kode>           coretan papan tulis
//   mts_<kode>_<a>_<b>   pesan signaling WebRTC dari perangkat a ke perangkat b (hanya a yang menulis -> tanpa kunci)
// Satu panggilan polling (meetKeadaanGAS) membawa: status media sendiri, pesan signaling keluar,
// dan mengembalikan: state, peserta, chat baru, coretan baru, dan pesan signaling masuk.
//
// OPSIONAL (server TURN supaya video tembus jaringan ketat/seluler): Project Settings > Script properties:
//   MEET_TURN_URL  = turn:turn.contoh.com:3478,turns:turn.contoh.com:5349
//   MEET_TURN_USER = nama
//   MEET_TURN_PASS = sandi
// =====================================================================
const MT_TTL = 21600, MT_MAKS = 12, MT_ONLINE_MS = 25000, MT_LATAR_MS = 90000, MT_NOTULEN = 'Meeting_Notulen', MT_HDR_N = ['waktu', 'kode', 'judul', 'host', 'notulen'];
const MT_REAKSI = ['👍', '👏', '😮', '😂', '❤️', '🎉'];

function mtGagal_(m) { return { success: false, message: m }; }
function mtHabis_() { return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' }; }
function mtC_() { return CacheService.getScriptCache(); }
function mtGet_(k) { const v = mtC_().get(k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } }
function mtPut_(k, o, ttl) { try { mtC_().put(k, JSON.stringify(o), ttl || MT_TTL); } catch (e) {} }
function mtCid_(cid, u) { return String(cid || u.id).replace(/[^\w-]/g, '').slice(0, 16) || String(u.id); }
function mtKode_(k) { return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }

// Akun dicache 10 menit per token (akunDariToken_ membaca seluruh sheet). Sesi yang habis tetap langsung ditolak.
function mtAkun_(token) {
  token = String(token || ''); if (!token) return null;
  const c = mtC_(), kp = 'mtu_' + token, got = c.getAll(['sesi_' + token, kp]);
  if (!got['sesi_' + token]) return null;
  if (got[kp]) { try { return JSON.parse(got[kp]); } catch (e) {} }
  const a = akunDariToken_(token); if (!a) return null;
  const u = { id: String(a.absen), n: a.nama, r: a.guru ? 'guru' : (a.tamu || a.absen > BATAS_SISWA ? 'tamu' : 'siswa') };
  try { c.put(kp, JSON.stringify(u), 1800); } catch (e) {}
  return u;
}
function mtMod_(s, u) { return s.h === u.id || s.co.indexOf(u.id) >= 0 || u.r === 'guru'; }
function mtKunci_(fn) { const l = LockService.getScriptLock(); l.waitLock(10000); try { return fn(); } finally { l.releaseLock(); } }

function mtIce_() {
  const ice = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  try {
    const p = PropertiesService.getScriptProperties(), url = p.getProperty('MEET_TURN_URL');
    if (url) ice.push({ urls: url.split(',').map(x => x.trim()).filter(Boolean), username: p.getProperty('MEET_TURN_USER') || '', credential: p.getProperty('MEET_TURN_PASS') || '' });
  } catch (e) {}
  return ice;
}

// Perangkat di latar belakang (layar mati / pindah aplikasi) boleh lebih jarang lapor sebelum dianggap keluar.
function mtBatas_(e) { return e.bg ? MT_LATAR_MS : MT_ONLINE_MS; }
function mtRoster_(kode) {
  const r = mtGet_('mtr_' + kode); return Array.isArray(r) ? r : [];
}
function mtPeserta_(kode, roster, now) {
  const got = roster.length ? mtC_().getAll(roster.map(x => 'mtp_' + kode + '_' + x)) : {}, out = [];
  roster.forEach(x => {
    let e = null; try { e = JSON.parse(got['mtp_' + kode + '_' + x] || 'null'); } catch (z) {}
    if (e && now - e.t < mtBatas_(e)) { e.a = now - e.t; out.push(e); }
  });
  return out;
}

// ---- Membuat & bergabung ---------------------------------------------
function meetBuatGAS(token, judul) {
  const u = mtAkun_(token); if (!u) return mtHabis_();
  if (u.r === 'tamu') return mtGagal_('Akun tamu hanya bisa bergabung, tidak bisa membuat rapat.');
  return mtKunci_(() => {
    let kode, n = 0;
    do { kode = Utilities.getUuid().replace(/[^a-z0-9]/gi, '').replace(/[01OIL]/gi, '').slice(0, 6).toUpperCase(); } while ((kode.length < 6 || mtGet_('mt_' + kode)) && ++n < 20);
    const s = { k: kode, j: teks_(judul, 80) || 'Rapat Kelas', h: u.id, hn: u.n, co: [], v: 1, x: 0, kunci: 0, ch: 1, sh: 1, wb: 1, ml: 0,
      t0: Date.now(), tm: null, po: null, ss: null, nt: '', re: [], cm: [], cmq: 0, cq: 0, wq: 0, we: 0, kk: [] };
    mtPut_('mt_' + kode, s);
    addLog_(u.n, 'Meeting', 'Membuat rapat ' + kode + ': ' + s.j);
    return { success: true, kode: kode };
  });
}

function meetGabungGAS(token, kode, cid) {
  const u = mtAkun_(token); if (!u) return mtHabis_();
  kode = mtKode_(kode); const s = mtGet_('mt_' + kode);
  if (!s || s.x) return mtGagal_('Kode rapat tidak ditemukan atau rapat sudah berakhir.');
  if (s.kk.indexOf(u.id) >= 0) return mtGagal_('Anda dikeluarkan dari rapat ini oleh host.');
  const mod = mtMod_(s, u); cid = mtCid_(cid, u);
  const now = Date.now(), roster = mtRoster_(kode), ada = mtPeserta_(kode, roster, now);
  const sudah = ada.some(e => e.c === cid);
  if (!sudah && s.kunci && !mod) return mtGagal_('Rapat sedang dikunci oleh host.');
  if (!sudah && ada.length >= MT_MAKS) return mtGagal_('Rapat penuh (maksimal ' + MT_MAKS + ' peserta).');
  mtPut_('mtp_' + kode + '_' + cid, { c: cid, id: u.id, n: u.n, r: u.r, t: now, m: 0, v: 0, sd: '', h: 0, cp: '' }, 120);
  if (roster.indexOf(cid) < 0) { roster.push(cid); mtPut_('mtr_' + kode, roster.slice(-40)); }
  s.sn = now;
  return { success: true, state: s, me: { id: u.id, n: u.n, r: u.r, mod: mod, host: s.h === u.id }, ice: mtIce_(), sn: now };
}

function meetKeluarGAS(token, kode, cid) {
  const u = mtAkun_(token); if (!u) return mtHabis_();
  kode = mtKode_(kode); cid = mtCid_(cid, u);
  mtC_().remove('mtp_' + kode + '_' + cid);
  const s = mtGet_('mt_' + kode);
  if (s && s.ss && s.ss.c === cid) mtKunci_(() => { const t = mtGet_('mt_' + kode); if (t && t.ss && t.ss.c === cid) { t.ss = null; t.v++; mtPut_('mt_' + kode, t); } });
  return { success: true };
}

// ---- Polling (dipanggil tiap ~1 detik oleh semua peserta; TANPA kunci) ----
// Versi cepat: 1 getAll (sesi, akun, ruang, roster, presence sendiri) + 1 getAll (peserta, sinyal masuk,
// sinyal keluar lama) + 1 putAll (presence bila berubah/>4 dtk, sinyal keluar). Sebelumnya 6-8 panggilan berurutan.
function meetKeadaanGAS(token, kode, cid, masuk) {
  token = String(token || ''); if (!token) return mtHabis_();
  kode = mtKode_(kode);
  const c = mtC_(), cid0 = String(cid || '').replace(/[^\w-]/g, '').slice(0, 16);
  const k1 = ['sesi_' + token, 'mtu_' + token, 'mt_' + kode, 'mtr_' + kode];
  if (cid0) k1.push('mtp_' + kode + '_' + cid0);
  const g = c.getAll(k1);
  if (!g['sesi_' + token]) return mtHabis_();
  let u = null; try { u = g['mtu_' + token] ? JSON.parse(g['mtu_' + token]) : null; } catch (e) {}
  if (!u) { u = mtAkun_(token); if (!u) return mtHabis_(); }
  cid = mtCid_(cid, u);
  let s = null; try { s = g['mt_' + kode] ? JSON.parse(g['mt_' + kode]) : null; } catch (e) {}
  if (!s || s.x) return { success: true, ended: true };
  if (s.kk.indexOf(u.id) >= 0) return { success: true, kicked: true };
  let q = {}; try { q = JSON.parse(masuk || '{}') || {}; } catch (e) {}
  const now = Date.now(), tulis = {};

  // presence sendiri: ditulis hanya bila berubah atau sudah >4 detik
  let own = null; try { own = JSON.parse(g['mtp_' + kode + '_' + cid] || 'null'); } catch (e) {}
  const baru = { c: cid, id: u.id, n: u.n, r: u.r, t: now, m: q.m ? 1 : 0, v: q.v ? 1 : 0,
    sd: String(q.sd || '').slice(0, 60), h: q.h ? 1 : 0, cp: String(q.cp || '').slice(0, 140), bg: q.bg ? 1 : 0 };
  const berubah = !own || own.m !== baru.m || own.v !== baru.v || own.sd !== baru.sd || own.h !== baru.h || own.cp !== baru.cp || own.bg !== baru.bg || now - own.t > 4000;
  if (berubah) tulis['mtp_' + kode + '_' + cid] = JSON.stringify(baru);
  const me = berubah ? baru : own;

  let roster = []; try { roster = JSON.parse(g['mtr_' + kode] || '[]'); } catch (e) {} if (!Array.isArray(roster)) roster = [];
  if (roster.indexOf(cid) < 0) { roster.push(cid); roster = roster.slice(-40); mtPut_('mtr_' + kode, roster); }

  // sinyal keluar dari perangkat ini
  const out = Array.isArray(q.out) ? q.out.slice(0, 60) : [], per = {};
  out.forEach(o => { if (o && o.to && o.s && String(o.s).length < 12000) { const t = mtCid_(o.to, u); (per[t] = per[t] || []).push(String(o.s)); } });
  const dari = roster.filter(x => x !== cid), k2 = [];
  dari.forEach(x => { k2.push('mtp_' + kode + '_' + x); k2.push('mts_' + kode + '_' + x + '_' + cid); });
  Object.keys(per).forEach(to => k2.push('mts_' + kode + '_' + cid + '_' + to));
  const g2 = k2.length ? c.getAll(k2) : {};

  Object.keys(per).forEach(to => {
    const k = 'mts_' + kode + '_' + cid + '_' + to; let arr = []; try { arr = JSON.parse(g2[k] || '[]'); } catch (e) {}
    let last = arr.length ? arr[arr.length - 1].i : 0;
    per[to].forEach(sg => { last = Math.max(now, last + 1); arr.push({ i: last, s: sg }); });
    arr = arr.slice(-40); let js = JSON.stringify(arr);
    while (js.length > 85000 && arr.length > 4) { arr.shift(); js = JSON.stringify(arr); }
    tulis[k] = js;
  });
  if (Object.keys(tulis).length) { try { c.putAll(tulis, 300); } catch (e) {} }

  // peserta & sinyal masuk
  const p = [], sig = [], sg = q.sg || {};
  roster.forEach(x => {
    let e = x === cid ? me : null;
    if (x !== cid) { try { e = JSON.parse(g2['mtp_' + kode + '_' + x] || 'null'); } catch (z) {} }
    if (e && now - e.t < mtBatas_(e)) { e.a = now - e.t; p.push(e); }
  });
  if (roster.length > p.length + 3) { const hidup = {}; p.forEach(e => hidup[e.c] = 1); mtPut_('mtr_' + kode, roster.filter(x => hidup[x] || x === cid)); }
  dari.forEach(f => {
    let arr = []; try { arr = JSON.parse(g2['mts_' + kode + '_' + f + '_' + cid] || '[]'); } catch (e) {}
    const since = Number(sg[f]) || 0; arr.forEach(m => { if (m.i > since) sig.push({ f: f, i: m.i, s: m.s }); });
  });

  const res = { success: true, sn: now, state: s, p: p, sig: sig };
  if (s.cq > (Number(q.ci) || 0)) { const ch = mtGet_('mtc_' + kode) || []; res.chat = ch.filter(m => m.i > (Number(q.ci) || 0)); }
  if (s.we !== q.we || s.wq !== q.wi) {
    const w = mtGet_('mtw_' + kode) || { s: [] };
    res.wb = { we: s.we, r: s.we !== q.we ? 1 : 0, s: w.s.filter(x => s.we !== q.we || x.i > (Number(q.wi) || 0)) };
  }
  return res;
}

// ---- Aksi (pakai kunci ringan; mengubah state) ----------------------------
function meetAksiGAS(token, kode, cid, aksi, dJson) {
  const u = mtAkun_(token); if (!u) return mtHabis_();
  kode = mtKode_(kode); cid = mtCid_(cid, u);
  let d = null; try { d = JSON.parse(dJson); } catch (e) {}
  return mtKunci_(() => {
    const s = mtGet_('mt_' + kode); if (!s || s.x) return mtGagal_('Rapat sudah berakhir.');
    const e = mtTerap_(s, u, cid, aksi, d, kode); if (e) return mtGagal_(e);
    s.v++; s.sn = Date.now(); mtPut_('mt_' + kode, s);
    return { success: true, state: s };
  });
}

function mtCmd_(s, a, to, by) { s.cmq++; s.cm.push({ i: s.cmq, a: a, to: to, by: by }); s.cm = s.cm.slice(-30); }

function mtTerap_(s, u, cid, a, d, kode) {
  const mod = mtMod_(s, u), host = s.h === u.id, n = Date.now(), MM = 'Hanya moderator (host / co-host / guru) yang bisa melakukan ini.', MH = 'Hanya host yang bisa melakukan ini.';
  const R = x => x != null ? String(x) : '';
  switch (a) {
    case 'chat': {
      if (!s.ch && !mod) return 'Chat dimatikan oleh host.';
      const x = String(d && d.x || '').trim().slice(0, 500); if (!x) return 'Pesan kosong.';
      const ch = mtGet_('mtc_' + kode) || [], i = (ch.length ? ch[ch.length - 1].i : 0) + 1;
      ch.push({ i: i, c: cid, a: u.id, n: u.n, x: x, t: n }); while (JSON.stringify(ch).length > 80000 || ch.length > 120) ch.shift();
      mtPut_('mtc_' + kode, ch); s.cq = i; break;
    }
    case 'reaksi':
      if (MT_REAKSI.indexOf(d) < 0) return 'Reaksi tidak dikenal.';
      s.re = s.re.filter(r => n - r.t < 6000).concat([{ e: d, n: u.n, c: cid, t: n, k: n.toString(36) + Math.random().toString(36).slice(2, 5) }]).slice(-12); break;
    case 'bagi':
      if (!s.sh && !mod) return 'Berbagi layar hanya untuk moderator.';
      if (s.ss && s.ss.c !== cid && !mod) return s.ss.n + ' sedang berbagi layar.';
      s.ss = { c: cid, n: u.n }; break;
    case 'henti': if (s.ss && (s.ss.c === cid || mod)) s.ss = null; break;
    case 'bisuSemua': if (!mod) return MM; mtCmd_(s, 'mute', '*', cid); break;
    case 'bisu': if (!mod) return MM; mtCmd_(s, 'mute', R(d), cid); break;
    case 'kamera': if (!mod) return MM; mtCmd_(s, 'cam', R(d), cid); break;
    case 'turunTangan': if (!mod) return MM; mtCmd_(s, 'hand', R(d) || '*', cid); break;
    case 'keluarkan': {
      if (!mod) return MM; const t = mtGet_('mtp_' + kode + '_' + R(d && d.c));
      if (!t) return 'Peserta tidak ditemukan.'; if (t.id === s.h) return 'Host tidak bisa dikeluarkan.';
      if (s.kk.indexOf(t.id) < 0) s.kk.push(t.id); mtCmd_(s, 'kick', R(d.c), cid); break;
    }
    case 'jadiCo': if (!host) return MH; d = R(d); if (d !== s.h && s.co.indexOf(d) < 0) s.co.push(d); break;
    case 'cabutCo': if (!host) return MH; s.co = s.co.filter(x => x !== R(d)); break;
    case 'pindahHost': {
      if (!host) return MH; d = R(d); if (!d || d === s.h) return 'Pilih peserta lain.';
      s.co = s.co.filter(x => x !== d); if (s.co.indexOf(s.h) < 0) s.co.push(s.h); s.h = d; break;
    }
    case 'atur':
      if (!mod) return MM; if (!d || ['kunci', 'ch', 'sh', 'wb', 'ml'].indexOf(d.k) < 0) return 'Pengaturan tidak dikenal.';
      s[d.k] = d.v ? 1 : 0; break;
    case 'poll': {
      if (!mod) return MM; const q = teks_(d && d.q, 140), o = (d && d.o || []).map(x => teks_(x, 60)).filter(Boolean).slice(0, 5);
      if (!q || o.length < 2) return 'Isi pertanyaan dan minimal 2 pilihan.';
      s.po = { id: n.toString(36), q: q, on: 1, o: o.map(t => ({ t: t, v: [] })) }; break;
    }
    case 'vote': {
      if (!s.po || !s.po.on) return 'Tidak ada voting yang aktif.'; const i = Number(d) | 0; if (!s.po.o[i]) return 'Pilihan tidak ada.';
      s.po.o.forEach(o => { o.v = o.v.filter(x => x !== u.id); }); s.po.o[i].v.push(u.id); break;
    }
    case 'tutupPoll': if (!mod) return MM; if (s.po) s.po.on = 0; break;
    case 'hapusPoll': if (!mod) return MM; s.po = null; break;
    case 'timer': if (!mod) return MM; { const m = Math.max(1, Math.min(180, Number(d) | 0)); s.tm = { d: m * 60, e: n + m * 60000 }; } break;
    case 'timerStop': if (!mod) return MM; s.tm = null; break;
    case 'catatan': if (!mod) return MM; s.nt = String(d || '').slice(0, 4000); break;
    case 'wb': {
      if (!s.wb && !mod) return 'Papan tulis hanya untuk moderator.';
      if (!d || !Array.isArray(d.p) || d.p.length < 2 || d.p.length > 1500) return 'Coretan tidak valid.';
      const w = mtGet_('mtw_' + kode) || { s: [] }, i = (w.s.length ? w.s[w.s.length - 1].i : 0) + 1;
      w.s.push({ i: i, c: cid, k: String(d.k || '#fff').slice(0, 9), w: Math.max(1, Math.min(40, Number(d.w) || 3)), e: d.e ? 1 : 0, p: d.p.map(x => Math.round(Number(x) || 0)) });
      while (JSON.stringify(w).length > 85000 && w.s.length > 1) w.s.shift();
      mtPut_('mtw_' + kode, w); s.wq = i; break;
    }
    case 'wbUndo': {
      const w = mtGet_('mtw_' + kode) || { s: [] }; let idx = -1;
      for (let i = w.s.length - 1; i >= 0; i--) if (w.s[i].c === cid) { idx = i; break; }
      if (idx < 0) return 'Tidak ada coretan Anda.';
      w.s.splice(idx, 1); mtPut_('mtw_' + kode, w); s.we++; s.wq = w.s.length ? w.s[w.s.length - 1].i : 0; break;
    }
    case 'wbBersih': if (!mod) return MM; mtPut_('mtw_' + kode, { s: [] }); s.we++; s.wq = 0; break;
    case 'akhiri': if (!host) return MH; s.x = 1; addLog_(u.n, 'Meeting', 'Mengakhiri rapat ' + kode); break;
    default: return 'Aksi tidak dikenal.';
  }
  return null;
}

// Simpan notulen ke Spreadsheet (sekali, oleh moderator)
function meetSimpanGAS(token, kode, teksNotulen) {
  const u = mtAkun_(token); if (!u) return mtHabis_();
  kode = mtKode_(kode); const s = mtGet_('mt_' + kode);
  if (!s) return mtGagal_('Rapat tidak ditemukan.');
  if (!mtMod_(s, u)) return mtGagal_('Hanya moderator yang bisa menyimpan notulen.');
  const isi = String(teksNotulen || s.nt || '').slice(0, 20000);
  ensureSheet_(MT_NOTULEN, MT_HDR_N).appendRow([new Date(), kode, s.j, s.hn, isi]);
  return { success: true };
}