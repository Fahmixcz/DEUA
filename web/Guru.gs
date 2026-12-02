// =====================================================================
// GURU.gs  -  Akun Guru + halaman "Motivasi"  (file terpisah, tempel di proyek Apps Script)
//
// 1. AKUN GURU
//    - Nama guru diambil dari JADWAL PELAJARAN (store "jadwalPelajaran") + daftar bawaan di bawah.
//      Guru baru yang ditambahkan ke jadwal ikut dibuatkan akun otomatis.
//    - Masuk lewat tab "Login Guru" (loginGuruGAS), terpisah dari 40 siswa. ID guru mulai 9001.
//    - Sandi awal: [panggilan]dkv2  (huruf kecil, tanpa spasi), contoh: yanadkv2.
//      Guru bisa menggantinya sendiri (changePasswordGAS, tersimpan sebagai hash).
//    - Hak akses = setara Super Admin (lihat punyaIzin_ di Code.gs). Menfess disembunyikan.
//
// 2. MOTIVASI (jadwal public speaking, urut Nomor Absen 1-40)
//    - Sheet "Motivasi" (Absen | Nama | Tanggal | Tema | Waktu Acak | Diacak Oleh)
//    - Pengaturan (tanggal mulai, pool tema, kunci acak) di ScriptProperties "MOTIVASI_CFG"
// =====================================================================

const GURU_ABSEN_AWAL = 9001;          // ID guru: 9001, 9002, ... (tidak bentrok dengan siswa 1-40 / tamu 41+)
const SHEET_GURU = 'Guru';
const GURU_SUFIKS_SANDI = 'dkv2';      // sandi awal = panggilan + 'dkv2'

// Diambil dari jadwal pelajaran kelas. "PABP (PPL 1)" bukan nama guru sehingga tidak dibuatkan akun.
const GURU_BAWAAN = [
  { nama: 'Yana Husnah Ruhyana, S.Pd.',     panggilan: 'yana',   peran: 'Wali Kelas',          mapel: 'DDPK' },
  { nama: 'Rully Suzeta, S.Pd.',            panggilan: 'rully',  peran: 'Guru Mata Pelajaran', mapel: 'Seni Rupa' },
  { nama: 'Sani Sanjaya, S.Pd.',            panggilan: 'sani',   peran: 'Guru Mata Pelajaran', mapel: 'PJOK' },
  { nama: 'Yeni Ratmelia, M.Pd',            panggilan: 'yeni',   peran: 'Guru Mata Pelajaran', mapel: 'Sejarah' },
  { nama: 'Muhamad Yogi H, M.Pd.',          panggilan: 'yogi',   peran: 'Guru Mata Pelajaran', mapel: 'Bahasa Sunda' },
  { nama: 'Andri Renaldy, S.Pd.',           panggilan: 'andri',  peran: 'Guru Mata Pelajaran', mapel: 'Bahasa Inggris' },
  { nama: 'Ismi Farkhati, S.Pd.',           panggilan: 'ismi',   peran: 'Guru Mata Pelajaran', mapel: 'Matematika' },
  { nama: 'Riki Kustarina, S.Pd.',          panggilan: 'riki',   peran: 'Guru Mata Pelajaran', mapel: 'Bahasa Indonesia' },
  { nama: 'Farida Laila',                   panggilan: 'farida', peran: 'Guru Mata Pelajaran', mapel: 'Informatika' },
  { nama: 'Nanda Makmur Sapari, S.Pd.',     panggilan: 'nanda',  peran: 'Guru Mata Pelajaran', mapel: 'PIPAS' },
  { nama: 'Idfi Nurfajar, S.Pd.',           panggilan: 'idfi',   peran: 'Guru Mata Pelajaran', mapel: 'Pancasila' },
  { nama: 'Celmi Ermala, S.Pd.',            panggilan: 'celmi',  peran: 'Guru Mata Pelajaran', mapel: 'PIPAS' },
  { nama: 'Ighsal Akbar Ramadhan, S.Psi.',  panggilan: 'ighsal', peran: 'Guru BK',             mapel: 'BK' }
];

// ---------------------------------------------------------------------
// Nama & panggilan
// ---------------------------------------------------------------------
function namaTanpaGelar_(nama) {
  return String(nama || '').split(',')[0].replace(/\s+/g, ' ').trim();
}

function kunciGuru_(nama) {
  return namaTanpaGelar_(nama).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function bersihPanggilan_(p) {
  return String(p || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
}

// Panggilan pendek untuk guru baru: kata pertama (dilewati kalau "Muhamad/Moh/M.") tanpa gelar
function panggilanDari_(nama) {
  const kata = namaTanpaGelar_(nama).split(' ').filter(Boolean);
  const awalan = ['muhamad', 'muhammad', 'mohamad', 'mohammad', 'moh', 'm', 'muh', 'dr', 'drs', 'hj', 'h'];
  let i = 0;
  while (i < kata.length - 1 && awalan.indexOf(kata[i].toLowerCase().replace(/[^a-z]/g, '')) > -1) i++;
  return bersihPanggilan_(kata[i] || 'guru') || 'guru';
}

function objekGuru_(g, id, baris, sandiTersimpan) {
  const pan = bersihPanggilan_(g.panggilan) || panggilanDari_(g.nama);
  return {
    absen: id, baris: baris, guru: true, tamu: false,
    nama: String(g.nama), panggilan: pan,
    jabatan: String(g.peran || 'Guru Mata Pelajaran'), mapel: String(g.mapel || ''),
    password: sandiTersimpan || (pan + GURU_SUFIKS_SANDI),   // belum diganti -> sandi awal
    bawaan: !sandiTersimpan
  };
}

// ---------------------------------------------------------------------
// Sheet "Guru": ID | Nama | Panggilan | Peran | Mapel | Sandi | Dibuat
// ---------------------------------------------------------------------
function bacaGuru_() {
  const sh = getSS().getSheetByName(SHEET_GURU);
  if (!sh || sh.getLastRow() < 2) {
    return GURU_BAWAAN.map((g, i) => objekGuru_(g, GURU_ABSEN_AWAL + i, 0, ''));
  }
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  const list = [];
  rows.forEach((r, i) => {
    const id = Number(r[0]);
    if (!(id >= GURU_ABSEN_AWAL) || !String(r[1] || '').trim()) return;
    list.push(objekGuru_({ nama: r[1], panggilan: r[2], peran: r[3], mapel: r[4] }, id, i + 2, String(r[5] || '').trim()));
  });
  return list;
}

function cariGuru_(id) {
  id = Number(id);
  return bacaGuru_().find(g => g.absen === id) || null;
}

// Nama guru yang tertulis di jadwal pelajaran (admin bisa menambah guru baru di sana)
function guruDariJadwal_() {
  const hasil = {};
  let jadwal = {};
  try { jadwal = bacaStore_().jadwalPelajaran || {}; } catch (e) {}
  Object.keys(jadwal).forEach(hari => {
    (Array.isArray(jadwal[hari]) ? jadwal[hari] : []).forEach(it => {
      const nama = String((it && it.guru) || '').trim();
      if (nama.length < 3 || /\bppl\b|^[-–—_.\s]+$|^tbd$|^belum/i.test(nama)) return;
      const k = kunciGuru_(nama);
      if (!k) return;
      if (!hasil[k]) hasil[k] = { nama: nama, mapel: String(it.mapel || '') };
    });
  });
  return Object.keys(hasil).map(k => hasil[k]);
}

// Membuat sheet + mengisi guru bawaan, lalu menambah guru baru dari jadwal. Panggil hanya dari dalam kunci.
function siapkanSheetGuru_() {
  const sh = ensureSheet_(SHEET_GURU, ['ID', 'Nama', 'Panggilan', 'Peran', 'Mapel', 'Sandi', 'Dibuat']);
  if (sh.getLastRow() < 2) {
    const dibuat = tanggalHariIni_();
    const baris = GURU_BAWAAN.map((g, i) => [GURU_ABSEN_AWAL + i, g.nama, g.panggilan, g.peran, g.mapel, '', dibuat]);
    pastikanUkuran_(sh, 1 + baris.length, 7);
    sh.getRange(2, 1, baris.length, 7).setNumberFormat('@').setValues(baris);
  }
  // guru baru dari jadwal
  const ada = {};
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
  let maks = GURU_ABSEN_AWAL - 1;
  const dipakai = {};
  rows.forEach(r => { ada[kunciGuru_(r[1])] = true; maks = Math.max(maks, Number(r[0]) || 0); dipakai[bersihPanggilan_(r[2])] = true; });
  const baru = [];
  guruDariJadwal_().forEach(g => {
    const k = kunciGuru_(g.nama);
    if (ada[k]) return;
    let pan = panggilanDari_(g.nama), n = 2;
    while (dipakai[pan]) pan = panggilanDari_(g.nama) + (n++);
    dipakai[pan] = true; ada[k] = true;
    baru.push([++maks, g.nama, pan, 'Guru Mata Pelajaran', g.mapel, '', tanggalHariIni_()]);
  });
  if (baru.length) {
    const awal = sh.getLastRow() + 1;
    pastikanUkuran_(sh, awal + baru.length - 1, 7);
    sh.getRange(awal, 1, baru.length, 7).setNumberFormat('@').setValues(baru);
  }
  return sh;
}

function tulisSandiGuru_(id, sandiBaru) {
  const sh = siapkanSheetGuru_();
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (Number(ids[i][0]) === Number(id)) {
      const sel = sh.getRange(i + 2, 6);
      sel.setNumberFormat('@');
      sel.setValue(sandiBaru || '');
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------
// Login Guru
// ---------------------------------------------------------------------
// Publik (sebelum login): hanya nama & mapel, tanpa sandi
function daftarGuruGAS() {
  try {
    const cache = CacheService.getScriptCache();
    if (!cache.get('guru_sync')) {
      denganKunci_(() => { siapkanSheetGuru_(); });
      cache.put('guru_sync', '1', 600);
    }
  } catch (e) {}
  return {
    success: true,
    guru: bacaGuru_().map(g => ({ id: g.absen, nama: g.nama, panggilan: g.panggilan, peran: g.jabatan, mapel: g.mapel }))
  };
}

function loginGuruGAS(id, password) {
  id = Number(id);
  const gagalMsg = { success: false, message: 'Guru atau kata sandi salah. Periksa kembali!' };
  if (!(id >= GURU_ABSEN_AWAL)) return gagalMsg;
  const cache = CacheService.getScriptCache();
  const kunciGagal = 'gagal_' + id;
  const gagal = Number(cache.get(kunciGagal) || 0);
  if (gagal >= MAKS_GAGAL) return { success: false, message: 'Terlalu banyak percobaan. Coba lagi 5 menit lagi.' };
  const akun = cariGuru_(id);
  const sandi = String(password || '').trim();
  if (!akun || !sandi || !cocokSandi_(akun.password, sandi)) {
    cache.put(kunciGagal, String(gagal + 1), KUNCI_DETIK);
    return gagalMsg;
  }
  cache.remove(kunciGagal);
  const token = Utilities.getUuid();
  cache.put('sesi_' + token, String(akun.absen), SESI_DETIK);
  addLog_(akun.nama, 'Login Guru', 'ID ' + akun.absen);
  return { success: true, token: token, user: userSesi_(akun), sandiAwal: akun.bawaan, showcase: false };
}

// Guru / Ketua Kelas: kembalikan sandi seorang guru ke sandi awal ([panggilan]dkv2)
function resetSandiGuruGAS(token, id) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!ketuaAtauGuru_(akun)) return { success: false, message: 'Hanya Guru atau Ketua Kelas.' };
    const g = cariGuru_(id);
    if (!g) return { success: false, message: 'Guru tidak ditemukan.' };
    if (!tulisSandiGuru_(g.absen, '')) return { success: false, message: 'Guru tidak ditemukan.' };
    CacheService.getScriptCache().remove('gagal_' + g.absen);
    addLog_(akun.nama, 'Reset Sandi Guru', g.nama);
    return { success: true, message: 'Sandi ' + g.nama + ' dikembalikan ke sandi awal (' + g.panggilan + GURU_SUFIKS_SANDI + ').' };
  });
}

// Khusus guru/Ketua: daftar akun guru + status sandi (tanpa menampilkan sandi)
function getDaftarGuruAdminGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!ketuaAtauGuru_(akun)) return { success: false, message: 'Hanya Guru atau Ketua Kelas.' };
  return {
    success: true,
    guru: bacaGuru_().map(g => ({ id: g.absen, nama: g.nama, panggilan: g.panggilan, peran: g.jabatan, mapel: g.mapel, sandiAwal: g.bawaan }))
  };
}

// =====================================================================
// MOTIVASI
// =====================================================================
const SHEET_MOTIVASI = 'Motivasi';
const MOTIVASI_CFG_KEY = 'MOTIVASI_CFG';
const MOTIVASI_JUMLAH = BATAS_SISWA;   // absen 1..40
const MOTIVASI_TEMA_BAWAAN = [
  'Percaya Diri', 'Disiplin', 'Kerja Keras', 'Pantang Menyerah', 'Kejujuran', 'Tanggung Jawab',
  'Kreativitas', 'Kepemimpinan', 'Rasa Syukur', 'Persahabatan', 'Mimpi dan Cita-cita', 'Manajemen Waktu',
  'Keberanian', 'Belajar dari Kegagalan', 'Berani Berbeda', 'Menghargai Orang Lain', 'Konsistensi',
  'Berpikir Positif', 'Kolaborasi', 'Masa Depan di Dunia DKV'
];

function bolehKelolaMotivasi_(akun) {
  return !!akun && !akun.tamu && (!!akun.guru || punyaIzin_(akun, 'editor'));
}

function cfgMotivasiBawaan_() {
  return { mulai: '', perHari: 1, libur: [], pool: MOTIVASI_TEMA_BAWAAN.slice(), acakBuka: true, v: 1 };
}

function bacaCfgMotivasi_() {
  const mentah = PropertiesService.getScriptProperties().getProperty(MOTIVASI_CFG_KEY);
  const cfg = cfgMotivasiBawaan_();
  if (mentah) {
    try {
      const p = JSON.parse(mentah);
      if (tanggalValid_(p.mulai)) cfg.mulai = p.mulai;
      if (p.perHari >= 1 && p.perHari <= 5) cfg.perHari = Math.floor(p.perHari);
      if (Array.isArray(p.libur)) cfg.libur = p.libur.filter(tanggalValid_).slice(0, 120);
      if (Array.isArray(p.pool)) cfg.pool = p.pool.map(t => String(t)).filter(Boolean).slice(0, 60);
      if (typeof p.acakBuka === 'boolean') cfg.acakBuka = p.acakBuka;
      cfg.v = Number(p.v) || 1;
      cfg.ada = true;
    } catch (e) {}
  }
  return cfg;
}

// Panggil dari dalam kunci
function simpanCfgMotivasi_(cfg) {
  cfg.v = (Number(cfg.v) || 0) + 1;
  const bersih = { mulai: cfg.mulai, perHari: cfg.perHari, libur: cfg.libur, pool: cfg.pool, acakBuka: cfg.acakBuka, v: cfg.v };
  PropertiesService.getScriptProperties().setProperty(MOTIVASI_CFG_KEY, JSON.stringify(bersih));
}

// --- tanggal (UTC murni, tanpa zona waktu) ---
function tglKeUtc_(iso) {
  const p = String(iso).split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2]));
}
function utcKeTgl_(d) { return d.toISOString().slice(0, 10); }
function hariKerja_(iso, libur) {
  const d = tglKeUtc_(iso).getUTCDay();
  return d !== 0 && d !== 6 && (libur || []).indexOf(iso) < 0;
}
function hariKerjaBerikut_(iso, libur) {   // iso itu sendiri bila hari kerja
  let d = tglKeUtc_(iso);
  for (let i = 0; i < 400; i++) {
    const t = utcKeTgl_(d);
    if (hariKerja_(t, libur)) return t;
    d = new Date(d.getTime() + 86400000);
  }
  return iso;
}

// Tanggal bawaan setiap absen: hari kerja berurutan sejak "mulai", sebanyak perHari siswa per hari
function tanggalBawaanMotivasi_(cfg) {
  const hasil = {};
  if (!tanggalValid_(cfg.mulai)) return hasil;
  let t = hariKerjaBerikut_(cfg.mulai, cfg.libur);
  let sisa = cfg.perHari;
  for (let a = 1; a <= MOTIVASI_JUMLAH; a++) {
    hasil[a] = t;
    if (--sisa === 0) {
      sisa = cfg.perHari;
      t = hariKerjaBerikut_(utcKeTgl_(new Date(tglKeUtc_(t).getTime() + 86400000)), cfg.libur);
    }
  }
  return hasil;
}

// --- sheet ---
function tglSel_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd');
  const s = String(v || '').trim();
  return tanggalValid_(s) ? s : '';
}

function siapkanSheetMotivasi_() {
  const sh = ensureSheet_(SHEET_MOTIVASI, ['Absen', 'Nama', 'Tanggal', 'Tema', 'Waktu Acak', 'Diacak Oleh']);
  pastikanUkuran_(sh, 1 + MOTIVASI_JUMLAH, 6);
  const nama = {};
  siswaKelas_().forEach(s => { nama[s.absen] = s.nama; });
  const lama = sh.getLastRow() > 1 ? sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, MOTIVASI_JUMLAH), 6).getValues() : [];
  const rows = [];
  for (let a = 1; a <= MOTIVASI_JUMLAH; a++) {
    const r = lama[a - 1];
    const sama = r && Number(r[0]) === a;
    rows.push([a, nama[a] || (sama ? r[1] : ''), sama ? tglSel_(r[2]) : '', sama ? String(r[3] || '') : '', sama ? String(r[4] || '') : '', sama ? String(r[5] || '') : '']);
  }
  sh.getRange(2, 1, MOTIVASI_JUMLAH, 6).setNumberFormat('@').setValues(rows);
  return sh;
}

function bacaBarisMotivasi_() {
  const sh = getSS().getSheetByName(SHEET_MOTIVASI);
  const peta = {};
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, MOTIVASI_JUMLAH + 20), 6).getValues().forEach(r => {
      const a = Number(r[0]);
      if (a >= 1 && a <= MOTIVASI_JUMLAH) peta[a] = { tanggal: tglSel_(r[2]), tema: String(r[3] || '').trim(), waktu: String(r[4] || ''), oleh: String(r[5] || '') };
    });
  }
  return peta;
}

function susunMotivasi_(akun) {
  const cfg = bacaCfgMotivasi_();
  const baris = bacaBarisMotivasi_();
  const bawaan = tanggalBawaanMotivasi_(cfg);
  const nama = {};
  siswaKelas_().forEach(s => { nama[s.absen] = s.nama; });
  const items = [];
  for (let a = 1; a <= MOTIVASI_JUMLAH; a++) {
    const b = baris[a] || {};
    items.push({
      absen: a, nama: nama[a] || ('Absen ' + a),
      tanggal: b.tanggal || bawaan[a] || '', manual: !!b.tanggal,
      tema: b.tema || '', waktu: b.waktu || '', oleh: b.oleh || ''
    });
  }
  return {
    success: true, versi: cfg.v, tanggal: tanggalHariIni_(),
    mulai: cfg.mulai, perHari: cfg.perHari, libur: cfg.libur, pool: cfg.pool, acakBuka: cfg.acakBuka,
    bisaKelola: bolehKelolaMotivasi_(akun),
    absenSaya: akun && !akun.guru && !akun.tamu && akun.absen <= BATAS_SISWA ? akun.absen : 0,
    items: items
  };
}

function cekAkunMotivasi_(token, kelola) {
  const akun = akunDariToken_(token);
  if (!akun) return { galat: { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' } };
  if (kelola && !bolehKelolaMotivasi_(akun)) return { galat: { success: false, message: 'Hanya Guru dan admin yang bisa mengatur Motivasi.' } };
  return { akun: akun };
}

// Sekali pakai saat pertama dibuka: tanggal mulai = hari kerja terdekat, sheet dibuat
function siapMotivasiTanpaKunci_() {
  const c = bacaCfgMotivasi_();
  if (!c.ada) { c.mulai = hariKerjaBerikut_(tanggalHariIni_(), c.libur); simpanCfgMotivasi_(c); }
  if (!getSS().getSheetByName(SHEET_MOTIVASI)) siapkanSheetMotivasi_();
}

function pastikanMotivasiSiap_() {   // untuk pemanggil di LUAR kunci
  if (bacaCfgMotivasi_().ada && getSS().getSheetByName(SHEET_MOTIVASI)) return;
  denganKunci_(siapMotivasiTanpaKunci_);
}

// versiKlien sama -> kirim jawaban ringan saja (dipakai polling)
function getMotivasiGAS(token, versiKlien) {
  const c = cekAkunMotivasi_(token, false);
  if (c.galat) return c.galat;
  pastikanMotivasiSiap_();
  const cfg = bacaCfgMotivasi_();
  if (versiKlien && Number(versiKlien) === cfg.v) return { success: true, sama: true, versi: cfg.v, tanggal: tanggalHariIni_() };
  return susunMotivasi_(c.akun);
}

function tulisBarisMotivasi_(absen, patch) {
  const sh = getSS().getSheetByName(SHEET_MOTIVASI) || siapkanSheetMotivasi_();
  const r = absen + 1;
  if (patch.tanggal !== undefined) sh.getRange(r, 3).setNumberFormat('@').setValue(patch.tanggal);
  if (patch.tema !== undefined) sh.getRange(r, 4).setNumberFormat('@').setValue(patch.tema);
  if (patch.waktu !== undefined) sh.getRange(r, 5).setNumberFormat('@').setValue(patch.waktu);
  if (patch.oleh !== undefined) sh.getRange(r, 6).setNumberFormat('@').setValue(patch.oleh);
}

function temaAman_(t) {
  return String(t || '').replace(/[\r\n\t]+/g, ' ').replace(/^[=+\-@'\s]+/, '').trim().slice(0, 80);
}

function absenMotivasiValid_(a) {
  a = Number(a);
  return a >= 1 && a <= MOTIVASI_JUMLAH && Math.floor(a) === a ? a : 0;
}

// Siswa mengacak tema miliknya sendiri; Guru/admin boleh mengacak untuk siapa saja.
// Hasil dipilih DI SERVER (adil, tidak bisa dicurangi dari browser) dan langsung disimpan.
function acakTemaMotivasiGAS(token, absen) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, false);
    if (c.galat) return c.galat;
    const akun = c.akun;
    absen = absenMotivasiValid_(absen);
    if (!absen) return { success: false, message: 'Absen tidak valid.' };
    const kelola = bolehKelolaMotivasi_(akun);
    if (!kelola && akun.absen !== absen) return { success: false, message: 'Kamu hanya bisa mengacak tema milikmu sendiri.' };
    const cfg = bacaCfgMotivasi_();
    if (!kelola && !cfg.acakBuka) return { success: false, message: 'Pengacakan tema sedang dikunci oleh guru.' };
    const baris = bacaBarisMotivasi_();
    const ini = baris[absen] || {};
    if (ini.tema) return { success: false, message: 'Tema sudah ada. Minta guru atau admin mereset dulu.', tema: ini.tema };
    if (!cfg.pool.length) return { success: false, message: 'Daftar tema masih kosong.' };
    // utamakan tema yang paling jarang terpakai, supaya sebaran merata
    const pakai = {};
    cfg.pool.forEach(t => { pakai[t] = 0; });
    Object.keys(baris).forEach(a => { if (baris[a].tema && pakai[baris[a].tema] !== undefined) pakai[baris[a].tema]++; });
    const min = Math.min.apply(null, cfg.pool.map(t => pakai[t]));
    const kandidat = cfg.pool.filter(t => pakai[t] === min);
    const tema = kandidat[Math.floor(Math.random() * kandidat.length)];
    const waktu = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm');
    tulisBarisMotivasi_(absen, { tema: tema, waktu: waktu, oleh: akun.nama });
    simpanCfgMotivasi_(cfg);
    addLog_(akun.nama, 'Acak Tema Motivasi', 'Absen ' + absen + ': ' + tema);
    return { success: true, absen: absen, tema: tema, waktu: waktu, versi: cfg.v };
  });
}

// Guru/admin: tema manual. tema kosong = reset (siswa bisa mengacak lagi)
function aturTemaMotivasiGAS(token, absen, tema) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, true);
    if (c.galat) return c.galat;
    absen = absenMotivasiValid_(absen);
    if (!absen) return { success: false, message: 'Absen tidak valid.' };
    const cfg = bacaCfgMotivasi_();
    const t = temaAman_(tema);
    const waktu = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm');
    tulisBarisMotivasi_(absen, t ? { tema: t, waktu: waktu, oleh: c.akun.nama + ' (manual)' } : { tema: '', waktu: '', oleh: '' });
    simpanCfgMotivasi_(cfg);
    addLog_(c.akun.nama, t ? 'Atur Tema Motivasi' : 'Reset Tema Motivasi', 'Absen ' + absen + (t ? ': ' + t : ''));
    return { success: true, versi: cfg.v };
  });
}

// Guru/admin: ubah tanggal satu siswa. tanggal kosong = kembali ke urutan bawaan
function aturTanggalMotivasiGAS(token, absen, tanggal) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, true);
    if (c.galat) return c.galat;
    absen = absenMotivasiValid_(absen);
    if (!absen) return { success: false, message: 'Absen tidak valid.' };
    tanggal = String(tanggal || '').trim();
    if (tanggal && !tanggalValid_(tanggal)) return { success: false, message: 'Format tanggal tidak valid.' };
    const cfg = bacaCfgMotivasi_();
    tulisBarisMotivasi_(absen, { tanggal: tanggal });
    simpanCfgMotivasi_(cfg);
    addLog_(c.akun.nama, 'Atur Tanggal Motivasi', 'Absen ' + absen + ': ' + (tanggal || 'urutan bawaan'));
    return { success: true, versi: cfg.v };
  });
}

// Guru/admin: tukar jadwal dua siswa (mengurutkan ulang tanggal)
function tukarTanggalMotivasiGAS(token, absenA, absenB) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, true);
    if (c.galat) return c.galat;
    const a = absenMotivasiValid_(absenA), b = absenMotivasiValid_(absenB);
    if (!a || !b || a === b) return { success: false, message: 'Pilih dua siswa yang berbeda.' };
    const cfg = bacaCfgMotivasi_();
    const bawaan = tanggalBawaanMotivasi_(cfg), baris = bacaBarisMotivasi_();
    const ta = (baris[a] && baris[a].tanggal) || bawaan[a] || '';
    const tb = (baris[b] && baris[b].tanggal) || bawaan[b] || '';
    tulisBarisMotivasi_(a, { tanggal: tb });
    tulisBarisMotivasi_(b, { tanggal: ta });
    simpanCfgMotivasi_(cfg);
    addLog_(c.akun.nama, 'Tukar Jadwal Motivasi', 'Absen ' + a + ' <-> ' + b);
    return { success: true, versi: cfg.v };
  });
}

// Guru/admin: daftar tema (pool)
function simpanPoolMotivasiGAS(token, pool) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, true);
    if (c.galat) return c.galat;
    const lihat = {}, bersih = [];
    (Array.isArray(pool) ? pool : []).forEach(t => {
      const x = temaAman_(t);
      if (x && !lihat[x.toLowerCase()]) { lihat[x.toLowerCase()] = true; bersih.push(x); }
    });
    if (bersih.length < 3) return { success: false, message: 'Minimal 3 tema berbeda.' };
    if (bersih.length > 60) return { success: false, message: 'Maksimal 60 tema.' };
    const cfg = bacaCfgMotivasi_();
    cfg.pool = bersih;
    simpanCfgMotivasi_(cfg);
    addLog_(c.akun.nama, 'Ubah Daftar Tema Motivasi', bersih.length + ' tema');
    return { success: true, versi: cfg.v, pool: bersih };
  });
}

// Guru/admin: tanggal mulai, siswa per hari, hari libur, kunci acak. terapkan=true -> hapus semua tanggal manual
function simpanJadwalMotivasiGAS(token, input) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, true);
    if (c.galat) return c.galat;
    input = input || {};
    const cfg = bacaCfgMotivasi_();
    if (input.mulai !== undefined) {
      if (!tanggalValid_(input.mulai)) return { success: false, message: 'Tanggal mulai tidak valid.' };
      cfg.mulai = input.mulai;
    }
    if (input.perHari !== undefined) {
      const n = Math.floor(Number(input.perHari));
      if (!(n >= 1 && n <= 5)) return { success: false, message: 'Siswa per hari harus 1-5.' };
      cfg.perHari = n;
    }
    if (input.libur !== undefined) {
      cfg.libur = (Array.isArray(input.libur) ? input.libur : []).filter(tanggalValid_).slice(0, 120);
    }
    if (input.acakBuka !== undefined) cfg.acakBuka = input.acakBuka === true;
    if (input.terapkan === true) {
      const sh = getSS().getSheetByName(SHEET_MOTIVASI) || siapkanSheetMotivasi_();
      sh.getRange(2, 3, MOTIVASI_JUMLAH, 1).setNumberFormat('@').setValue('');
    }
    simpanCfgMotivasi_(cfg);
    addLog_(c.akun.nama, 'Ubah Jadwal Motivasi', 'mulai ' + cfg.mulai + ', ' + cfg.perHari + '/hari, acak ' + (cfg.acakBuka ? 'buka' : 'kunci'));
    return { success: true, versi: cfg.v };
  });
}

// Guru/admin: mode 'tema' | 'tanggal' | 'semua'
function resetMotivasiGAS(token, mode) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, true);
    if (c.galat) return c.galat;
    if (['tema', 'tanggal', 'semua'].indexOf(mode) < 0) return { success: false, message: 'Mode tidak dikenal.' };
    const cfg = bacaCfgMotivasi_();
    const sh = getSS().getSheetByName(SHEET_MOTIVASI) || siapkanSheetMotivasi_();
    if (mode === 'tema' || mode === 'semua') sh.getRange(2, 4, MOTIVASI_JUMLAH, 3).setNumberFormat('@').setValue('');
    if (mode === 'tanggal' || mode === 'semua') sh.getRange(2, 3, MOTIVASI_JUMLAH, 1).setNumberFormat('@').setValue('');
    simpanCfgMotivasi_(cfg);
    addLog_(c.akun.nama, 'Reset Motivasi', mode);
    return { success: true, versi: cfg.v };
  });
}
