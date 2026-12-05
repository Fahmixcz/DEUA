// =====================================================================
// WAYGROUND — server kuis interaktif (Guru membuat, Siswa bermain)
// Dipanggil dari menu "Wayground" di Index.html lewat google.script.run.
// Semua penilaian, waktu, tenggat, batas percobaan, dan hadiah dihitung di sini.
// Data disimpan di 3 sheet (dibuat otomatis): WG_Kuis, WG_Main, WG_Profil.
// Bergantung pada fungsi di Code.gs: akunDariToken_, getSS, ensureSheet_, denganKunci_,
// bacaAkun_, tanggalHariIni_, teks_, BATAS_SISWA.
// =====================================================================

const WG_SHEET_KUIS = 'WG_Kuis';       // kode | guruAbsen | json
const WG_SHEET_MAIN = 'WG_Main';       // id | kode | absen | mode | status | json
const WG_SHEET_PROFIL = 'WG_Profil';   // absen | json
const WG_AVATAR = ['🦊', '🐼', '🐯', '🐸', '🦁', '🐵', '🐧', '🦄', '🐙', '🐳', '🦉', '🐲', '🤖', '👾', '🚀', '⚽'];
const WG_BINGKAI = [
  { id: 'frame-none', nama: 'Polos', ket: 'Tanpa bingkai', harga: 0 },
  { id: 'frame-gold', nama: 'Emas', ket: 'Bingkai emas klasik', harga: 300 },
  { id: 'frame-neon', nama: 'Neon', ket: 'Cahaya neon berpendar', harga: 500 },
  { id: 'frame-fire', nama: 'Api', ket: 'Bingkai api menyala', harga: 800 },
  { id: 'frame-diamond', nama: 'Berlian', ket: 'Kilau berlian langka', harga: 1500 }
];
const WG_SPIN = [10, 20, 30, 50, 75, 100];
const WG_GELAR = ['Pemula', 'Pelajar', 'Cendekia', 'Ahli', 'Master', 'Legenda'];

// ---------------------------------------------------------------------
// Pembantu umum
// ---------------------------------------------------------------------
function wgGagal_(pesan) { return { success: false, message: pesan }; }

function wgSiswa_(token, fn, tulis) {
  const jalan = () => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (akun.tamu || (!akun.guru && akun.absen > BATAS_SISWA)) return wgGagal_('Wayground khusus siswa dan guru.');
    if (akun.guru) return wgGagal_('Menu ini untuk siswa. Guru memakai menu kelola kuis.');
    return fn(akun);
  };
  return tulis ? denganKunci_(jalan) : jalan();
}

function wgGuru_(token, fn, tulis) {
  const jalan = () => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!akun.guru) return wgGagal_('Hanya guru yang dapat mengelola kuis.');
    return fn(akun);
  };
  return tulis ? denganKunci_(jalan) : jalan();
}

function wgSheet_(nama, header) { return ensureSheet_(nama, header); }

function wgSemuaBaris_(sheet, kolom) {
  const n = sheet.getLastRow() - 1;
  if (n < 1) return [];
  return sheet.getRange(2, 1, n, kolom).getValues();
}

function wgParse_(s) { try { return JSON.parse(s); } catch (e) { return null; } }

function wgAcak_(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

function wgNormJawab_(t) { return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

// ---------------------------------------------------------------------
// Penyimpanan: kuis
// ---------------------------------------------------------------------
function wgKuisSemua_(semua) {
  const sh = wgSheet_(WG_SHEET_KUIS, ['kode', 'guruAbsen', 'json']);
  const out = [];
  wgSemuaBaris_(sh, 3).forEach((r, i) => {
    const q = wgParse_(r[2]);
    if (q) { q.kode = String(r[0]); q.guruAbsen = Number(r[1]); q._baris = i + 2; if (semua || !q.arsip) out.push(q); }
  });
  return out;
}

function wgKuisCari_(kode, semua) {
  kode = String(kode || '').trim();
  return wgKuisSemua_(semua).find(q => q.kode === kode) || null;
}

function wgKuisSimpan_(q) {
  const sh = wgSheet_(WG_SHEET_KUIS, ['kode', 'guruAbsen', 'json']);
  const baris = q._baris;
  const salin = Object.assign({}, q);
  delete salin._baris;
  const nilai = [[String(q.kode), Number(q.guruAbsen), JSON.stringify(salin)]];
  if (baris) { sh.getRange(baris, 1, 1, 3).setNumberFormat('@').setValues(nilai); }
  else {
    sh.appendRow(['', '', '']);
    const b = sh.getLastRow();
    sh.getRange(b, 1, 1, 3).setNumberFormat('@').setValues(nilai);
    q._baris = b;
  }
}

function wgKodeBaru_() {
  const ada = {};
  wgKuisSemua_(true).forEach(q => { ada[q.kode] = true; });   // kode kuis di Riwayat tetap dihitung agar tidak bentrok
  for (let i = 0; i < 200; i++) {
    const k = String(Math.floor(100000 + Math.random() * 900000));
    if (!ada[k]) return k;
  }
  return String(Date.now()).slice(-6);
}

function wgBerakhir_(q) { return !!(q.tenggat && Number(q.tenggat) <= Date.now()); }

function wgTandaTangan_(q) {
  return q.soal.length + '|' + q.soal.map(s => s.tipe + ':' + s.kunci).join(';');
}

// ---------------------------------------------------------------------
// Penyimpanan: permainan (attempt)
// ---------------------------------------------------------------------
function wgMainSemua_(saring) {
  const sh = wgSheet_(WG_SHEET_MAIN, ['id', 'kode', 'absen', 'mode', 'status', 'json']);
  const out = [];
  wgSemuaBaris_(sh, 6).forEach((r, i) => {
    const meta = { id: String(r[0]), kode: String(r[1]), absen: Number(r[2]), mode: String(r[3]), status: String(r[4]) };
    if (saring && !saring(meta)) return;
    const a = wgParse_(r[5]);
    if (a) { a.id = meta.id; a.kode = meta.kode; a.absen = meta.absen; a.mode = meta.mode; a.status = meta.status; a._baris = i + 2; out.push(a); }
  });
  return out;
}

function wgMainSimpan_(a) {
  const sh = wgSheet_(WG_SHEET_MAIN, ['id', 'kode', 'absen', 'mode', 'status', 'json']);
  const salin = Object.assign({}, a);
  ['_baris', 'id', 'kode', 'absen', 'mode', 'status'].forEach(k => delete salin[k]);
  const nilai = [[a.id, String(a.kode), Number(a.absen), a.mode, a.status, JSON.stringify(salin)]];
  if (a._baris) sh.getRange(a._baris, 1, 1, 6).setNumberFormat('@').setValues(nilai);
  else {
    sh.appendRow(['', '', '', '', '', '']);
    const b = sh.getLastRow();
    sh.getRange(b, 1, 1, 6).setNumberFormat('@').setValues(nilai);
    a._baris = b;
  }
}

function wgMainHapusKode_(kode) {
  const sh = wgSheet_(WG_SHEET_MAIN, ['id', 'kode', 'absen', 'mode', 'status', 'json']);
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const kodeKol = sh.getRange(2, 2, n, 1).getValues();
  for (let i = n - 1; i >= 0; i--) if (String(kodeKol[i][0]) === String(kode)) sh.deleteRow(i + 2);
}

// ---------------------------------------------------------------------
// Penyimpanan: profil siswa
// ---------------------------------------------------------------------
function wgProfilBaru_() {
  return { avatar: WG_AVATAR[0], bingkai: 'frame-none', dimiliki: ['frame-none'], koin: 0, xp: 0, misiTgl: '', misiKlaimTgl: '', putarTgl: '', hadiahHari: { tgl: '', k: {} } };
}

function wgProfilBaca_(absen) {
  const sh = wgSheet_(WG_SHEET_PROFIL, ['absen', 'json']);
  const rows = wgSemuaBaris_(sh, 2);
  for (let i = 0; i < rows.length; i++) {
    if (Number(rows[i][0]) === Number(absen)) {
      const p = Object.assign(wgProfilBaru_(), wgParse_(rows[i][1]) || {});
      p._baris = i + 2;
      return p;
    }
  }
  return wgProfilBaru_();
}

function wgProfilPeta_() {
  const rows = wgSemuaBaris_(wgSheet_(WG_SHEET_PROFIL, ['absen', 'json']), 2), peta = {};
  rows.forEach(r => { peta[Number(r[0])] = Object.assign(wgProfilBaru_(), wgParse_(r[1]) || {}); });
  return peta;
}

function wgProfilSimpan_(absen, p) {
  const sh = wgSheet_(WG_SHEET_PROFIL, ['absen', 'json']);
  const salin = Object.assign({}, p);
  delete salin._baris;
  const nilai = [[Number(absen), JSON.stringify(salin)]];
  if (p._baris) sh.getRange(p._baris, 1, 1, 2).setValues(nilai);
  else { sh.appendRow(nilai[0]); p._baris = sh.getLastRow(); }
}

function wgProfilTampil_(p) {
  const hari = tanggalHariIni_();
  const lv = 1 + Math.floor(Math.sqrt(p.xp / 60));
  const awal = 60 * (lv - 1) * (lv - 1), akhir = 60 * lv * lv;
  return {
    avatar: p.avatar, bingkai: p.bingkai, dimiliki: p.dimiliki.slice(), koin: p.koin, xp: p.xp,
    level: lv, gelar: WG_GELAR[Math.min(WG_GELAR.length - 1, Math.floor((lv - 1) / 2))],
    persenLevel: Math.max(0, Math.min(100, Math.round((p.xp - awal) / (akhir - awal) * 100))),
    sudahPutar: p.putarTgl === hari, misiSelesai: p.misiTgl === hari, misiKlaim: p.misiKlaimTgl === hari
  };
}

// ---------------------------------------------------------------------
// SISWA — beranda, cari, mulai, lanjut
// ---------------------------------------------------------------------
function wgInfoKuis_(q, absen, semuaMain) {
  const main = (semuaMain || wgMainSemua_(m => m.absen === absen && m.kode === q.kode)).filter(a => a.absen === absen && a.kode === q.kode);
  const pakai = main.filter(a => a.mode === 'live' && a.status !== 'tinggal').length;
  const selesaiLive = main.filter(a => a.mode === 'live' && a.status === 'selesai' && a.hasil);
  let terbaik = null;
  selesaiLive.forEach(a => { if (!terbaik || a.hasil.skor > terbaik.skor) terbaik = { skor: a.hasil.skor, akurasi: a.hasil.akurasi }; });
  const lanjut = main.filter(a => a.status === 'main').sort((x, y) => (y.mulai || 0) - (x.mulai || 0))[0] || null;
  return {
    kode: q.kode, judul: q.judul, deskripsi: q.deskripsi || '', guru: q.guru, jumlahSoal: q.soal.length, waktu: q.waktu, powerup: !!q.powerup,
    tenggat: q.tenggat || 0, berakhir: wgBerakhir_(q), percobaan: q.percobaan || 0, pakai: pakai, terbaik: terbaik,
    lanjut: lanjut ? { id: lanjut.id, mode: lanjut.mode, i: lanjut.i } : null
  };
}

function wgBerandaSiswa_(token) {
  return wgSiswa_(token, akun => {
    const p = wgProfilBaca_(akun.absen);
    const main = wgMainSemua_(m => m.absen === akun.absen);
    const kuis = wgKuisSemua_();
    const terbuka = kuis.filter(q => q.buka && !wgBerakhir_(q) && q.akses !== 'kode')   // akses 'kode' tidak tampil di daftar, siswa masuk lewat kode
      .sort((a, b) => (b.dibuat || 0) - (a.dibuat || 0))
      .map(q => wgInfoKuis_(q, akun.absen, main));
    const g = main.filter(a => a.status === 'main').sort((x, y) => (y.mulai || 0) - (x.mulai || 0))[0];
    let lanjut = null;
    if (g) {
      const q = kuis.find(k => k.kode === g.kode);
      if (q && wgTandaTangan_(q) === g.ver) lanjut = { id: g.id, judul: q.judul, i: g.i, total: g.urutan.length, mode: g.mode };
    }
    return { success: true, profil: wgProfilTampil_(p), avatar: WG_AVATAR, bingkai: WG_BINGKAI, lanjut: lanjut, kuis: terbuka };
  });
}

function waygroundCariGAS(token, kode) {
  return wgSiswa_(token, akun => {
    kode = String(kode || '').replace(/\D/g, '');
    const q = wgKuisCari_(kode);
    if (!q || !q.buka) return wgGagal_('Kode tidak ditemukan atau ruang sedang ditutup.');
    if (wgBerakhir_(q)) return wgGagal_('Kuis ini sudah melewati tenggat.');
    return { success: true, kuis: wgInfoKuis_(q, akun.absen) };
  });
}

function wgSoalKlien_(q, urutan) {
  return urutan.map(idx => {
    const s = q.soal[idx], opsi = {};
    if (s.tipe !== 'blank') ['A', 'B', 'C', 'D'].forEach(o => { if (s[o]) opsi[o] = s[o]; });
    return { tipe: s.tipe, teks: s.teks, gambar: s.gambar || '', opsi: opsi };
  });
}

function wgSisaMs_(a, q) {
  const total = (q.waktu + (a.aktif && a.aktif.freeze ? 5 : 0)) * 1000;
  return total - (Date.now() - a.tMulai);
}

function wgBalasMain_(a, q, dilanjut) {
  return {
    success: true, attemptId: a.id, mode: a.mode, dilanjut: !!dilanjut,
    kuis: { kode: q.kode, judul: q.judul, waktu: q.waktu, powerup: !!q.powerup },
    soal: wgSoalKlien_(q, a.urutan),
    status: {
      i: a.i, skor: a.skor, streak: a.streak, maks: a.maks, pu: a.pu, aktif: a.aktif || {}, sembunyi: a.sembunyi || [],
      fase: a.fase, tebusP: a.tebusP == null ? -1 : a.tebusP, sisaMs: Math.max(0, wgSisaMs_(a, q))
    }
  };
}

function waygroundMulaiGAS(token, kode, mode) {
  return wgSiswa_(token, akun => {
    mode = mode === 'solo' ? 'solo' : 'live';
    const q = wgKuisCari_(String(kode || '').replace(/\D/g, ''));
    if (!q || !q.buka) return wgGagal_('Kode tidak ditemukan atau ruang sedang ditutup.');
    if (wgBerakhir_(q)) return wgGagal_('Kuis ini sudah melewati tenggat.');
    const main = wgMainSemua_(m => m.absen === akun.absen && m.kode === q.kode);
    const ada = main.filter(a => a.mode === mode && a.status === 'main' && a.ver === wgTandaTangan_(q))[0];
    if (ada) return wgBalasMain_(ada, q, true);
    main.filter(a => a.status === 'main').forEach(a => { a.status = 'tinggal'; wgMainSimpan_(a); });   // sisa permainan lama (mis. kuis berubah)
    if (mode === 'live' && q.percobaan && main.filter(a => a.mode === 'live' && a.status !== 'tinggal').length >= q.percobaan)
      return wgGagal_('Percobaan Live untuk kuis ini sudah habis. Coba Mode Latihan.');
    let urutan = q.soal.map((s, i) => i);
    if (q.acak) wgAcak_(urutan);
    const a = {
      id: 'a' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), kode: q.kode, absen: akun.absen, mode: mode, status: 'main',
      ver: wgTandaTangan_(q), mulai: Date.now(), urutan: urutan, i: 0, skor: 0, streak: 0, maks: 0, fase: 'soal', tebusP: null,
      pu: { double: false, fifty: false, freeze: false, shield: false }, aktif: {}, sembunyi: [], tMulai: Date.now(), jawab: {}
    };
    wgMainSimpan_(a);
    return wgBalasMain_(a, q, false);
  }, true);
}

function waygroundLanjutGAS(token, id) {
  return wgSiswa_(token, akun => {
    const a = wgMainSemua_(m => m.id === String(id) && m.absen === akun.absen)[0];
    if (!a || a.status !== 'main') return wgGagal_('Permainan tidak ditemukan atau sudah selesai.');
    const q = wgKuisCari_(a.kode);
    if (!q || wgTandaTangan_(q) !== a.ver) { a.status = 'tinggal'; wgMainSimpan_(a); return wgGagal_('Kuis diubah oleh guru. Mulai ulang dari awal.'); }
    return wgBalasMain_(a, q, true);
  }, true);
}

function waygroundTinggalkanGAS(token, id) {
  return wgSiswa_(token, akun => {
    const a = wgMainSemua_(m => m.id === String(id) && m.absen === akun.absen)[0];
    if (a && a.status === 'main' && a.mode === 'solo') { a.status = 'tinggal'; wgMainSimpan_(a); }
    return { success: true };
  }, true);
}

// ---------------------------------------------------------------------
// SISWA — power-up dan menjawab
// ---------------------------------------------------------------------
function waygroundPowerGAS(token, id, jenis) {
  return wgSiswa_(token, akun => {
    const a = wgMainSemua_(m => m.id === String(id) && m.absen === akun.absen)[0];
    const q = a && wgKuisCari_(a.kode);
    if (!a || a.status !== 'main' || !q) return wgGagal_('Permainan tidak ditemukan.');
    if (!q.powerup) return wgGagal_('Power-up dimatikan guru untuk kuis ini.');
    if (['double', 'fifty', 'freeze', 'shield'].indexOf(jenis) < 0) return wgGagal_('Power-up tidak dikenal.');
    if (a.fase !== 'soal' || a.jawab[a.i]) return wgGagal_('Power-up hanya bisa dipakai saat menjawab soal.');
    if (a.pu[jenis]) return wgGagal_('Power-up ini sudah kamu pakai.');
    if (jenis === 'freeze' && a.mode !== 'live') return wgGagal_('Tambahan waktu hanya untuk Mode Live.');
    a.aktif = a.aktif || {};
    let sembunyi = a.sembunyi || [];
    if (jenis === 'fifty') {
      const s = q.soal[a.urutan[a.i]];
      if (s.tipe === 'blank') return wgGagal_('50:50 tidak berlaku untuk isian singkat.');
      const kunci = String(s.kunci).split(',');
      const salah = ['A', 'B', 'C', 'D'].filter(o => s[o] && kunci.indexOf(o) < 0);
      sembunyi = wgAcak_(salah).slice(0, Math.min(2, Math.max(0, salah.length - (s.tipe === 'multi' ? 0 : 1))));
      a.sembunyi = sembunyi;
    } else a.aktif[jenis] = true;
    a.pu[jenis] = true;
    wgMainSimpan_(a);
    return { success: true, sembunyi: sembunyi };
  }, true);
}

function wgBenar_(s, val) {
  if (val == null || val === '') return false;
  if (s.tipe === 'blank') {
    const v = wgNormJawab_(val);
    return String(s.kunci).split('|').some(k => wgNormJawab_(k) === v);
  }
  const pilih = String(val).toUpperCase().split(',').filter(Boolean).sort().join(',');
  return pilih === String(s.kunci).split(',').sort().join(',');
}

function waygroundJawabGAS(token, id, index, val, penebusan) {
  return wgSiswa_(token, akun => {
    const a = wgMainSemua_(m => m.id === String(id) && m.absen === akun.absen)[0];
    if (!a || a.status !== 'main') return wgGagal_('Permainan sudah berakhir. Kembali ke beranda.');
    const q = wgKuisCari_(a.kode);
    if (!q || wgTandaTangan_(q) !== a.ver) { a.status = 'tinggal'; wgMainSimpan_(a); return wgGagal_('Kuis diubah oleh guru. Mulai ulang dari awal.'); }
    index = Number(index);
    const n = a.urutan.length;
    penebusan = !!penebusan;
    if (penebusan) {
      if (a.fase !== 'tebus' || index !== a.tebusP) return a.jawab['t' + index] ? a.jawab['t' + index] : wgGagal_('Penebusan tidak valid.');
    } else {
      if (a.jawab[index]) return a.jawab[index];   // kiriman ulang karena koneksi putus: kembalikan hasil yang sama
      if (a.fase !== 'soal' || index !== a.i) return wgGagal_('Urutan soal tidak sesuai. Muat ulang kuis.');
    }
    const s = q.soal[a.urutan[index]];
    if (!s) return wgGagal_('Soal tidak ditemukan.');
    // bersihkan jawaban
    let jawab = val == null ? null : String(val).trim().slice(0, 120);
    if (jawab && s.tipe !== 'blank') {
      const huruf = jawab.toUpperCase().split(',').filter(o => s[o] && 'ABCD'.indexOf(o) > -1);
      if (s.tipe === 'single') jawab = huruf.length === 1 ? huruf[0] : null;
      else jawab = huruf.length ? huruf.filter((o, k) => huruf.indexOf(o) === k).sort().join(',') : null;
    }
    if (jawab === '') jawab = null;
    let waktuHabis = false, rasio = 0;
    if (!penebusan && a.mode === 'live') {
      const total = (q.waktu + (a.aktif && a.aktif.freeze ? 5 : 0)) * 1000;
      const sisa = total - (Date.now() - a.tMulai);
      if (sisa < -4000) { jawab = null; }   // terlambat melewati batas toleransi jaringan
      rasio = Math.max(0, Math.min(1, sisa / total));
      if (jawab == null) waktuHabis = true;
    } else if (jawab == null) waktuHabis = !penebusan;
    const benar = jawab != null && wgBenar_(s, jawab);
    const kunciTampil = s.tipe === 'blank' ? String(s.kunci).replace(/\|/g, ' / ') : s.kunci;
    let poin = 0, perisai = false;
    if (benar) {
      if (penebusan) poin = 150;
      else {
        a.streak++;
        poin = a.mode === 'live' ? Math.round(500 + 500 * rasio) : 400;
        if (a.streak >= 3) poin = Math.round(poin * 1.2);
        if (a.aktif && a.aktif.double) poin *= 2;
      }
      a.skor += poin;
      a.maks = Math.max(a.maks, a.streak);
    } else if (!penebusan) {
      if (a.aktif && a.aktif.shield) perisai = true; else a.streak = 0;
    }
    const fb = { success: true, benar: benar, poin: poin, kunci: kunciTampil, skor: a.skor, streak: a.streak, maksStreak: a.maks, perisai: perisai, waktuHabis: waktuHabis };
    const catat = { jawab: jawab, benar: benar, waktuHabis: waktuHabis };
    if (penebusan) {
      a.fase = 'selesai';
      fb.lanjut = 'selesai';
      a.jawab['t' + index] = fb;
    } else {
      a.jawab[index] = Object.assign({}, fb, { catat: catat, ditebus: false });
      if (index >= n - 1) {
        const salah = [];
        for (let k = 0; k < n; k++) if (!(a.jawab[k] && a.jawab[k].benar)) salah.push(k);
        if (salah.length) { a.fase = 'tebus'; a.tebusP = salah[Math.floor(Math.random() * salah.length)]; fb.lanjut = 'tebus'; fb.tebusP = a.tebusP; }
        else { a.fase = 'selesai'; fb.lanjut = 'selesai'; }
        a.i = n;
      } else {
        a.i = index + 1; fb.lanjut = 'next';
        a.aktif = {}; a.sembunyi = []; a.tMulai = Date.now() + 1900;   // klien menampilkan soal berikutnya ~1,9 dtk lagi
      }
      a.jawab[index].lanjut = fb.lanjut; a.jawab[index].tebusP = fb.tebusP;
    }
    wgMainSimpan_(a);
    return fb;
  }, true);
}

// ---------------------------------------------------------------------
// SISWA — selesai, peringkat, hadiah
// ---------------------------------------------------------------------
function wgPapan_(q, absenSaya) {
  const live = wgMainSemua_(m => m.kode === q.kode && m.mode === 'live' && m.status === 'selesai');
  const terbaik = {};
  live.forEach(a => {
    if (!a.hasil) return;
    const b = terbaik[a.absen];
    if (!b || a.hasil.skor > b.hasil.skor || (a.hasil.skor === b.hasil.skor && (a.selesaiAt || 0) < (b.selesaiAt || 0))) terbaik[a.absen] = a;
  });
  const peta = {};
  wgAkunSiswa_().forEach(s => { peta[s.absen] = s; });
  const urut = Object.keys(terbaik).map(k => terbaik[k]).sort((x, y) => y.hasil.skor - x.hasil.skor || (x.selesaiAt || 0) - (y.selesaiAt || 0));
  const pp = wgProfilPeta_();
  const baris = urut.map((a, i) => {
    const p = pp[a.absen] || wgProfilBaru_();
    return {
      peringkat: i + 1, absen: a.absen, nama: peta[a.absen] ? peta[a.absen].nama : 'Siswa ' + a.absen, avatar: p.avatar, bingkai: p.bingkai,
      skor: a.hasil.skor, benar: a.hasil.benar, total: a.hasil.total, akurasi: a.hasil.akurasi, saya: a.absen === absenSaya
    };
  });
  return { papan: baris.slice(0, 10), saya: baris.filter(b => b.saya)[0] || null, jumlah: baris.length };
}

function wgAkunSiswa_() { return bacaAkun_().filter(s => s.absen <= BATAS_SISWA && !s.guru); }

function wgBuatHasil_(a, q, akun) {
  const n = a.urutan.length;
  let benarAwal = 0;
  const ulasan = [];
  for (let k = 0; k < n; k++) {
    const j = a.jawab[k] || {}, s = q.soal[a.urutan[k]];
    if (j.benar) benarAwal++;
    const ditebus = !!(a.jawab['t' + k] && a.jawab['t' + k].benar);
    ulasan.push({ teks: s.teks, jawab: j.catat ? j.catat.jawab : null, kunci: s.tipe === 'blank' ? s.kunci : s.kunci, benar: !!j.benar, ditebus: ditebus });
  }
  const benar = benarAwal + ulasan.filter(u => u.ditebus).length;
  return { skor: a.skor, benar: benarAwal, total: n, akurasi: n ? Math.round(benarAwal / n * 100) : 0, maksStreak: a.maks, ulasan: ulasan };
}

function waygroundSelesaiGAS(token, id) {
  return wgSiswa_(token, akun => {
    const a = wgMainSemua_(m => m.id === String(id) && m.absen === akun.absen)[0];
    if (!a) return wgGagal_('Permainan tidak ditemukan.');
    const q = wgKuisCari_(a.kode);
    if (!q) return wgGagal_('Kuis sudah dihapus guru.');
    const p = wgProfilBaca_(akun.absen);
    if (a.status !== 'selesai') {
      if (a.status !== 'main' || a.fase !== 'selesai') return wgGagal_('Kuis belum selesai dijawab.');
      a.hasil = wgBuatHasil_(a, q, akun);
      a.status = 'selesai';
      a.selesaiAt = Date.now();
      const hari = tanggalHariIni_();
      if (p.hadiahHari.tgl !== hari) p.hadiahHari = { tgl: hari, k: {} };
      const kunciH = a.kode + ':' + a.mode, sudah = Number(p.hadiahHari.k[kunciH] || 0);
      const batas = a.mode === 'live' ? 3 : 1;
      let xp = 0, koin = 0;
      if (sudah < batas) {
        const b = a.hasil.benar;
        if (a.mode === 'live') { xp = 20 + b * 10; koin = 5 + b * 3 + (a.hasil.akurasi === 100 ? 20 : 0); }
        else { xp = b * 3; koin = b; }
        p.hadiahHari.k[kunciH] = sudah + 1;
        p.xp += xp; p.koin += koin;
      }
      a.hasil.hadiah = { xp: xp, koin: koin };
      p.misiTgl = hari;
      wgProfilSimpan_(akun.absen, p);
      wgMainSimpan_(a);
    }
    const h = a.hasil;
    const pc = { maks: q.percobaan || 0, pakai: wgMainSemua_(m => m.absen === akun.absen && m.kode === q.kode).filter(x => x.mode === 'live' && x.status !== 'tinggal').length };
    let papan = [], saya = null, jumlah = 0;
    if (a.mode === 'live' && q.papan) { const r = wgPapan_(q, akun.absen); papan = r.papan; saya = r.saya; jumlah = r.jumlah; }
    return {
      success: true, mode: a.mode, skor: h.skor, benar: h.benar, total: h.total, akurasi: h.akurasi, maksStreak: h.maksStreak,
      hadiah: h.hadiah, percobaan: pc, profil: wgProfilTampil_(wgProfilBaca_(akun.absen)),
      papanTampil: !!q.papan, papan: papan, saya: saya, jumlahPeserta: jumlah, ulasan: h.ulasan
    };
  }, true);
}

// ---------------------------------------------------------------------
// SISWA — toko, avatar, misi, spin
// ---------------------------------------------------------------------
function waygroundBeliBingkaiGAS(token, id) {
  return wgSiswa_(token, akun => {
    const b = WG_BINGKAI.find(x => x.id === id);
    if (!b) return wgGagal_('Bingkai tidak ditemukan.');
    const p = wgProfilBaca_(akun.absen);
    if (p.dimiliki.indexOf(b.id) > -1) return wgGagal_('Bingkai ini sudah kamu miliki.');
    if (p.koin < b.harga) return wgGagal_('Koinmu belum cukup.');
    p.koin -= b.harga; p.dimiliki.push(b.id); p.bingkai = b.id;
    wgProfilSimpan_(akun.absen, p);
    return { success: true, profil: wgProfilTampil_(p) };
  }, true);
}

function waygroundPasangBingkaiGAS(token, id) {
  return wgSiswa_(token, akun => {
    const p = wgProfilBaca_(akun.absen);
    if (p.dimiliki.indexOf(id) < 0) return wgGagal_('Bingkai ini belum kamu miliki.');
    p.bingkai = id;
    wgProfilSimpan_(akun.absen, p);
    return { success: true, profil: wgProfilTampil_(p) };
  }, true);
}

function waygroundAvatarGAS(token, avatar) {
  return wgSiswa_(token, akun => {
    if (WG_AVATAR.indexOf(avatar) < 0) return wgGagal_('Avatar tidak tersedia.');
    const p = wgProfilBaca_(akun.absen);
    p.avatar = avatar;
    wgProfilSimpan_(akun.absen, p);
    return { success: true, profil: wgProfilTampil_(p) };
  }, true);
}

function waygroundKlaimMisiGAS(token) {
  return wgSiswa_(token, akun => {
    const p = wgProfilBaca_(akun.absen), hari = tanggalHariIni_();
    if (p.misiTgl !== hari) return wgGagal_('Selesaikan satu kuis dulu hari ini.');
    if (p.misiKlaimTgl === hari) return wgGagal_('Hadiah hari ini sudah diklaim.');
    p.misiKlaimTgl = hari; p.koin += 100; p.xp += 150;
    wgProfilSimpan_(akun.absen, p);
    return { success: true, profil: wgProfilTampil_(p) };
  }, true);
}

function waygroundPutarGAS(token) {
  return wgSiswa_(token, akun => {
    const p = wgProfilBaca_(akun.absen), hari = tanggalHariIni_();
    if (p.putarTgl === hari) return wgGagal_('Spin hari ini sudah dipakai. Coba lagi besok.');
    const bobot = [30, 25, 20, 12, 8, 5], total = bobot.reduce((x, y) => x + y, 0);
    let r = Math.random() * total, hadiah = WG_SPIN[0];
    for (let i = 0; i < bobot.length; i++) { r -= bobot[i]; if (r <= 0) { hadiah = WG_SPIN[i]; break; } }
    p.putarTgl = hari; p.koin += hadiah;
    wgProfilSimpan_(akun.absen, p);
    return { success: true, hadiah: hadiah, hadiahDaftar: WG_SPIN, profil: wgProfilTampil_(p) };
  }, true);
}

// ---------------------------------------------------------------------
// GURU — kelola kuis
// ---------------------------------------------------------------------
function waygroundBerandaGuruDariBeranda_(akun) {
  const main = wgMainSemua_();
  const kuis = wgKuisSemua_().filter(q => q.guruAbsen === akun.absen).sort((a, b) => (b.dibuat || 0) - (a.dibuat || 0));
  return {
    success: true,
    kuis: kuis.map(q => {
      const sel = {};
      main.forEach(a => { if (a.kode === q.kode && a.status === 'selesai') sel[a.absen] = true; });
      return {
        kode: q.kode, judul: q.judul, jumlahSoal: q.soal.length, waktu: q.waktu, peserta: Object.keys(sel).length, akses: q.akses === 'kode' ? 'kode' : 'terbuka',
        buka: !!q.buka, tenggat: q.tenggat || 0, berakhir: wgBerakhir_(q), percobaan: q.percobaan || 0
      };
    })
  };
}

// Satu pintu untuk siswa dan guru: waygroundBerandaGAS memilih tampilan sesuai peran
function waygroundBerandaGAS(token) {
  const akun = akunDariToken_(token);
  if (akun && akun.guru) return wgGuru_(token, waygroundBerandaGuruDariBeranda_, false);
  return wgBerandaSiswa_(token);
}

function wgRapikanKuis_(data) {
  data = data || {};
  const judul = teks_(data.judul, 80);
  if (!judul) return { error: 'Judul kuis wajib diisi.' };
  const waktu = Math.max(5, Math.min(120, Math.round(Number(data.waktu) || 15)));
  const percobaan = Math.max(0, Math.min(10, Math.round(Number(data.percobaan) || 0)));
  let tenggat = Number(data.tenggat) || 0;
  if (tenggat && tenggat < Date.now() - 60000) return { error: 'Tenggat sudah lewat. Pilih waktu di masa depan.' };
  if (!(tenggat > 0)) tenggat = 0;
  const mentah = Array.isArray(data.soal) ? data.soal : [];
  if (!mentah.length) return { error: 'Tambahkan minimal satu soal.' };
  if (mentah.length > 50) return { error: 'Maksimal 50 soal.' };
  const soal = [];
  for (let i = 0; i < mentah.length; i++) {
    const m = mentah[i] || {}, no = 'Soal ' + (i + 1) + ': ';
    const tipe = ['single', 'multi', 'blank'].indexOf(m.tipe) > -1 ? m.tipe : 'single';
    const s = { tipe: tipe, teks: teks_(m.teks, 300), gambar: String(m.gambar || '').trim().slice(0, 500), A: '', B: '', C: '', D: '', kunci: '' };
    if (!s.teks) return { error: no + 'pertanyaan belum diisi.' };
    if (s.gambar && !/^https:\/\//i.test(s.gambar)) return { error: no + 'alamat gambar harus diawali https://' };
    if (tipe === 'blank') {
      s.kunci = String(m.kunci || '').split('|').map(k => teks_(k, 100)).filter(Boolean).join('|');
      if (!s.kunci) return { error: no + 'jawaban benar belum diisi.' };
    } else {
      ['A', 'B', 'C', 'D'].forEach(o => { s[o] = teks_(m[o], 100); });
      const terisi = ['A', 'B', 'C', 'D'].filter(o => s[o]);
      if (terisi.length < 2) return { error: no + 'isi minimal dua pilihan.' };
      const kunci = String(m.kunci || '').toUpperCase().split(',').filter((o, k, arr) => o && arr.indexOf(o) === k);
      if (!kunci.length) return { error: no + 'tandai kunci jawaban.' };
      if (kunci.some(o => !s[o])) return { error: no + 'kunci jawaban menunjuk pilihan yang kosong.' };
      if (tipe === 'single' && kunci.length !== 1) return { error: no + 'pilihan ganda hanya boleh satu kunci.' };
      s.kunci = kunci.sort().join(',');
    }
    soal.push(s);
  }
  return {
    judul: judul, deskripsi: teks_(data.deskripsi, 200), waktu: waktu, acak: !!data.acak, powerup: !!data.powerup, papan: !!data.papan,
    tenggat: tenggat, percobaan: percobaan, akses: data.akses === 'kode' ? 'kode' : 'terbuka', soal: soal
  };
}

function waygroundBuatGAS(token, data) {
  return wgGuru_(token, akun => {
    const r = wgRapikanKuis_(data);
    if (r.error) return wgGagal_(r.error);
    if (wgKuisSemua_().filter(q => q.guruAbsen === akun.absen).length >= 100) return wgGagal_('Batas 100 kuis per guru tercapai. Hapus kuis lama dulu.');
    const q = Object.assign({ kode: wgKodeBaru_(), guruAbsen: akun.absen, guru: akun.nama, buka: true, dibuat: Date.now(), diubah: Date.now() }, r);
    wgKuisSimpan_(q);
    return { success: true, kode: q.kode };
  }, true);
}

function wgKuisGuru_(akun, kode) {
  const q = wgKuisCari_(String(kode || '').replace(/\D/g, ''));
  if (!q || q.guruAbsen !== akun.absen) return null;
  return q;
}

function waygroundDetailGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    const jumlahHasil = wgMainSemua_(m => m.kode === q.kode && m.status === 'selesai').length;
    return {
      success: true, kode: q.kode, judul: q.judul, deskripsi: q.deskripsi || '', waktu: q.waktu, acak: !!q.acak, powerup: !!q.powerup, papan: !!q.papan,
      tenggat: q.tenggat || 0, percobaan: q.percobaan || 0, akses: q.akses === 'kode' ? 'kode' : 'terbuka', jumlahHasil: jumlahHasil, soal: q.soal
    };
  }, false);
}

function waygroundUbahGAS(token, kode, data) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    const r = wgRapikanKuis_(data);
    if (r.error) return wgGagal_(r.error);
    Object.assign(q, r);
    q.diubah = Date.now();
    wgKuisSimpan_(q);
    return { success: true, kode: q.kode };
  }, true);
}

function waygroundSalinGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    const baru = Object.assign({}, q, { kode: wgKodeBaru_(), judul: teks_(q.judul + ' (salinan)', 80), buka: false, dibuat: Date.now(), diubah: Date.now() });
    delete baru._baris;
    wgKuisSimpan_(baru);
    return { success: true, kode: baru.kode };
  }, true);
}

function waygroundBukaTutupGAS(token, kode, buka) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    q.buka = !!buka;
    wgKuisSimpan_(q);
    return { success: true };
  }, true);
}

// Hapus = pindah ke Riwayat. Kuis dan SEMUA hasil siswa tetap tersimpan sampai guru menghapus permanen dari Riwayat.
function waygroundHapusGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    q.arsip = Date.now(); q.buka = false;
    wgKuisSimpan_(q);
    return { success: true };
  }, true);
}

function wgKuisArsip_(akun, kode) {
  const q = wgKuisCari_(String(kode || '').replace(/\D/g, ''), true);
  return q && q.guruAbsen === akun.absen && q.arsip ? q : null;
}

function waygroundRiwayatGAS(token) {
  return wgGuru_(token, akun => {
    const hitung = {};
    wgMainSemua_(m => m.status === 'selesai').forEach(a => { hitung[a.kode] = (hitung[a.kode] || 0) + 1; });
    const daftar = wgKuisSemua_(true).filter(q => q.guruAbsen === akun.absen && q.arsip).sort((a, b) => b.arsip - a.arsip)
      .map(q => ({ kode: q.kode, judul: q.judul, jumlahSoal: q.soal.length, hasil: hitung[q.kode] || 0, arsip: q.arsip }));
    return { success: true, kuis: daftar };
  }, false);
}

function waygroundPulihkanGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisArsip_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ada di Riwayat.');
    q.arsip = 0;   // tetap tertutup; guru membukanya sendiri
    wgKuisSimpan_(q);
    return { success: true };
  }, true);
}

function waygroundHapusPermanenGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisArsip_(akun, kode);
    if (!q) return wgGagal_('Hanya kuis di Riwayat yang bisa dihapus permanen.');
    wgSheet_(WG_SHEET_KUIS, ['kode', 'guruAbsen', 'json']).deleteRow(q._baris);
    wgMainHapusKode_(q.kode);
    return { success: true };
  }, true);
}

function waygroundResetGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    wgMainHapusKode_(q.kode);
    return { success: true };
  }, true);
}

function waygroundAnalitikGAS(token, kode) {
  return wgGuru_(token, akun => {
    const q = wgKuisGuru_(akun, kode);
    if (!q) return wgGagal_('Kuis tidak ditemukan.');
    const siswa = wgAkunSiswa_();
    const main = wgMainSemua_(m => m.kode === q.kode && m.mode === 'live');
    const selesai = main.filter(a => a.status === 'selesai' && a.hasil);
    const terbaik = {}, hitung = {};
    main.forEach(a => { if (a.status !== 'tinggal') hitung[a.absen] = (hitung[a.absen] || 0) + 1; });
    selesai.forEach(a => { const b = terbaik[a.absen]; if (!b || a.hasil.skor > b.hasil.skor) terbaik[a.absen] = a; });
    const urut = Object.keys(terbaik).map(k => terbaik[k]).sort((x, y) => y.hasil.skor - x.hasil.skor);
    const peta = {};
    siswa.forEach(s => { peta[s.absen] = s; });

    // statistik per soal (dari percobaan terbaik tiap siswa)
    const perSoal = q.soal.map((s, idx) => {
      const sebar = { A: 0, B: 0, C: 0, D: 0 }, salah = {};
      let benar = 0, ikut = 0, kosong = 0;
      urut.forEach(a => {
        const k = a.urutan.indexOf(idx);
        const j = k > -1 ? a.jawab[k] : null;
        if (!j) return;
        ikut++;
        if (j.benar) benar++;
        const jw = j.catat ? j.catat.jawab : null;
        if (jw == null) kosong++;
        else if (s.tipe === 'blank') { if (!j.benar) { const t = wgNormJawab_(jw); salah[t] = (salah[t] || 0) + 1; } }
        else String(jw).split(',').forEach(o => { if (sebar[o] != null) sebar[o]++; });
      });
      const item = { no: idx + 1, teks: s.teks, persen: ikut ? Math.round(benar / ikut * 100) : null, kunci: s.kunci };
      if (s.tipe === 'blank') {
        item.salahTeratas = Object.keys(salah).map(t => ({ j: t, n: salah[t] })).sort((x, y) => y.n - x.n).slice(0, 3);
      } else {
        item.opsi = { A: s.A, B: s.B, C: s.C, D: s.D }; item.sebar = sebar; item.kosong = kosong;
      }
      return item;
    });

    const pp = wgProfilPeta_();
    const hasil = urut.map((a, i) => {
      const rinci = {};
      a.urutan.forEach((idx, k) => {
        const j = a.jawab[k];
        rinci[idx + 1] = !j ? 0 : j.benar ? 1 : (j.catat && j.catat.jawab == null) ? '-' : (j.catat ? j.catat.jawab : 0);
      });
      const p = pp[a.absen] || wgProfilBaru_();
      return {
        peringkat: i + 1, absen: a.absen, nama: peta[a.absen] ? peta[a.absen].nama : 'Siswa ' + a.absen, avatar: p.avatar,
        skor: a.hasil.skor, benar: a.hasil.benar, total: a.hasil.total, akurasi: a.hasil.akurasi, percobaan: hitung[a.absen] || 1, rinci: rinci
      };
    });
    const sudah = {};
    hasil.forEach(h => { sudah[h.absen] = true; });
    const jml = hasil.length;
    return {
      success: true, kode: q.kode, judul: q.judul, jumlahSoal: q.soal.length, buka: !!q.buka, tenggat: q.tenggat || 0, percobaan: q.percobaan || 0, papan: !!q.papan,
      ringkas: {
        peserta: jml, jumlahSiswa: siswa.length,
        rataSkor: jml ? Math.round(hasil.reduce((t, h) => t + h.skor, 0) / jml) : 0,
        rataAkurasi: jml ? Math.round(hasil.reduce((t, h) => t + h.akurasi, 0) / jml) : 0,
        tertinggi: jml ? hasil[0].skor : 0
      },
      perSoal: perSoal, hasil: hasil,
      belum: siswa.filter(s => !sudah[s.absen]).map(s => ({ absen: s.absen, nama: s.nama }))
    };
  }, false);
}

// =====================================================================
// MUSIK LATAR WAYGROUND
// Diunggah Ketua Kelas / guru, diputar untuk semua pengguna Wayground (bisa dimute di perangkat masing-masing).
// File audio disimpan sebagai base64 di sheet WG_Musik: B2 = info (JSON), B3 dst = potongan 45.000 karakter per sel.
// =====================================================================
const WG_SHEET_MUSIK = 'WG_Musik';
const WG_MUSIK_POTONG = 45000;      // batas isi 1 sel Spreadsheet = 50.000 karakter
const WG_MUSIK_PER_PANGGIL = 8;     // sel per panggilan unggah (8 x 45.000 = 360.000 karakter)
const WG_MUSIK_BACA = 16;           // sel per panggilan unduh
const WG_MUSIK_MAKS = 4500000;      // maks karakter base64 (sekitar 3,3 MB file)
const WG_MUSIK_MIME = ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/x-m4a'];

function wgMusikSheet_() { return wgSheet_(WG_SHEET_MUSIK, ['Kunci', 'Data']); }

function wgMusikInfo_() {
  const sh = getSS().getSheetByName(WG_SHEET_MUSIK);
  if (!sh || sh.getLastRow() < 2) return { ada: false };
  const m = wgParse_(String(sh.getRange(2, 2).getValue() || ''));
  if (!m || !m.ada) return { ada: false };
  const baris = Math.ceil(m.panjang / WG_MUSIK_POTONG);
  return { ada: true, nama: m.nama, mime: m.mime, panjang: m.panjang, versi: m.versi, bagian: Math.ceil(baris / WG_MUSIK_BACA) };
}

function wgMusikAkun_(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { galat: { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' } };
  if (akun.tamu || (!akun.guru && akun.absen > BATAS_SISWA)) return { galat: wgGagal_('Wayground khusus siswa dan guru.') };
  return { akun: akun };
}

function wgMusikAdmin_(token) {
  const cek = wgMusikAkun_(token);
  if (cek.galat) return cek;
  if (!ketuaAtauGuru_(cek.akun)) return { galat: wgGagal_('Hanya Ketua Kelas atau guru yang bisa mengatur musik.') };
  return cek;
}

// semua pengguna Wayground: info musik saat ini
function waygroundMusikInfoGAS(token) {
  const cek = wgMusikAkun_(token);
  if (cek.galat) return cek.galat;
  return { success: true, info: wgMusikInfo_() };
}

// semua pengguna Wayground: unduh musik per bagian (data base64)
function waygroundMusikBagianGAS(token, i) {
  const cek = wgMusikAkun_(token);
  if (cek.galat) return cek.galat;
  const info = wgMusikInfo_();
  if (!info.ada) return wgGagal_('Belum ada musik.');
  i = Math.max(0, Math.floor(Number(i) || 0));
  if (i >= info.bagian) return wgGagal_('Bagian musik tidak ada.');
  const sh = getSS().getSheetByName(WG_SHEET_MUSIK);
  const semuaBaris = Math.ceil(info.panjang / WG_MUSIK_POTONG);
  const mulai = i * WG_MUSIK_BACA;
  const n = Math.min(WG_MUSIK_BACA, semuaBaris - mulai);
  const data = sh.getRange(3 + mulai, 2, n, 1).getValues().map(r => String(r[0])).join('');
  return { success: true, data: data, total: info.bagian, versi: info.versi };
}

// admin: unggah satu bagian (bagian 0 = mulai baru; musik lama dimatikan sementara)
function waygroundMusikUnggahGAS(token, indeks, data, panjang) {
  return denganKunci_(() => {
    const cek = wgMusikAdmin_(token);
    if (cek.galat) return cek.galat;
    indeks = Number(indeks); panjang = Number(panjang);
    data = String(data || '');
    if (!(indeks >= 0) || indeks !== Math.floor(indeks)) return wgGagal_('Nomor bagian tidak valid.');
    if (!(panjang > 0 && panjang <= WG_MUSIK_MAKS)) return wgGagal_('Ukuran musik terlalu besar (maksimal sekitar 3 MB).');
    if (!data || data.length > WG_MUSIK_POTONG * WG_MUSIK_PER_PANGGIL || !/^[A-Za-z0-9+\/]+=*$/.test(data)) return wgGagal_('Data musik tidak valid.');
    if (indeks * WG_MUSIK_POTONG * WG_MUSIK_PER_PANGGIL + data.length > panjang) return wgGagal_('Ukuran data tidak cocok.');
    const sh = wgMusikSheet_();
    pastikanUkuran_(sh, 2, 2);
    if (indeks === 0) sh.getRange(2, 1, 1, 2).setValues([['info', JSON.stringify({ ada: false })]]);
    const potong = [];
    for (let p = 0; p < data.length; p += WG_MUSIK_POTONG) potong.push([data.slice(p, p + WG_MUSIK_POTONG)]);
    const mulai = 3 + indeks * WG_MUSIK_PER_PANGGIL;
    pastikanUkuran_(sh, mulai + potong.length - 1, 2);
    const rg = sh.getRange(mulai, 2, potong.length, 1);
    rg.setNumberFormat('@');
    rg.setValues(potong);
    return { success: true };
  });
}

// admin: semua bagian sudah terkirim -> aktifkan musik
function waygroundMusikSelesaiGAS(token, nama, mime, panjang) {
  return denganKunci_(() => {
    const cek = wgMusikAdmin_(token);
    if (cek.galat) return cek.galat;
    panjang = Number(panjang);
    mime = String(mime || '').toLowerCase();
    if (WG_MUSIK_MIME.indexOf(mime) < 0) return wgGagal_('Format musik tidak didukung. Pakai MP3, M4A, OGG, atau WAV.');
    if (!(panjang > 0 && panjang <= WG_MUSIK_MAKS)) return wgGagal_('Ukuran musik tidak valid.');
    const sh = wgMusikSheet_();
    const baris = Math.ceil(panjang / WG_MUSIK_POTONG);
    pastikanUkuran_(sh, 2 + baris, 2);
    if (!String(sh.getRange(2 + baris, 2).getValue() || '')) return wgGagal_('Unggahan belum lengkap, coba lagi.');
    const m = { ada: true, nama: teks_(nama, 80) || 'Musik Wayground', mime: mime, panjang: panjang, versi: Date.now() };
    sh.getRange(2, 1, 1, 2).setValues([['info', JSON.stringify(m)]]);
    const akhir = sh.getLastRow();
    if (akhir > 2 + baris) sh.getRange(3 + baris, 1, akhir - 2 - baris, 2).clearContent();   // sisa musik lama
    addLog_(cek.akun.nama, 'Musik Wayground', 'Mengunggah musik: ' + m.nama);
    return { success: true, info: wgMusikInfo_() };
  });
}

// admin: hapus musik
function waygroundMusikHapusGAS(token) {
  return denganKunci_(() => {
    const cek = wgMusikAdmin_(token);
    if (cek.galat) return cek.galat;
    const sh = wgMusikSheet_();
    pastikanUkuran_(sh, 2, 2);
    sh.getRange(2, 1, 1, 2).setValues([['info', JSON.stringify({ ada: false })]]);
    const akhir = sh.getLastRow();
    if (akhir > 2) sh.getRange(3, 1, akhir - 2, 2).clearContent();
    addLog_(cek.akun.nama, 'Musik Wayground', 'Musik dihapus');
    return { success: true, info: { ada: false } };
  });
}