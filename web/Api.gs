// =====================================================================
// Api.gs - API JSON untuk pembungkus cPanel (index.php di deua.my.id)
//
// Dipanggil SERVER-KE-SERVER oleh index.php:  <URL /exec>?api=1&aksi=ringkas
// Hanya membaca, tanpa sandi. Karena link DEUA dibagikan ke luar kelas, API ini SENGAJA hanya
// mengeluarkan angka dari data yang memang sudah publik: jumlah siswa, menfess, kenangan.
// Tidak membaca sheet Tugas, Info, Kas, Absensi, Log, atau akun; tidak ada nama, isi menfess, sandi, atau NISN.
// =====================================================================
const API_VERSI = '1';
const API_CACHE_DETIK = 300;          // hasil disimpan 5 menit di CacheService
const API_KUNCI_CACHE = 'api_ringkas_v1';
const API_MAKS_MISS_PER_MENIT = 60;   // pelindung: pembacaan Spreadsheet tanpa cache maksimal 60x/menit

function apiGet_(e) {
  const aksi = String((e && e.parameter && e.parameter.aksi) || 'ringkas').toLowerCase();
  try {
    if (aksi === 'ping') return apiOk_({ pong: true }, 'NA');
    if (aksi === 'ringkas') {
      const r = apiRingkasCache_(false);
      return apiOk_(r.data, r.cache);
    }
    return apiError_('AKSI_TIDAK_ADA', 'Aksi tidak dikenal. Pakai: ping, ringkas.');
  } catch (err) {
    if (err && err.kode === 'TERLALU_SERING') return apiError_('TERLALU_SERING', 'Terlalu banyak permintaan, coba lagi sebentar.');
    return apiError_('SERVER', 'API gagal memproses permintaan.');
  }
}

// POST belum dipakai API ini; sengaja ditolak supaya tidak ada pintu tulis dari luar.
function apiPost_(e) {
  return apiError_('METODE', 'API ini hanya menerima GET.');
}

function apiOk_(data, cache) {
  return apiKeluar_({ ok: true, data: data, meta: { versi: API_VERSI, waktu: new Date().toISOString(), cache: cache || 'NA' } });
}

function apiError_(kode, pesan) {
  return apiKeluar_({ ok: false, error: { kode: kode, pesan: pesan } });
}

function apiKeluar_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- ringkasan ----------
function apiRingkasCache_(paksa) {
  const cache = CacheService.getScriptCache();
  if (!paksa) {
    try {
      const hit = cache.get(API_KUNCI_CACHE);
      if (hit) return { data: JSON.parse(hit), cache: 'HIT' };
    } catch (e) {}
    apiBatasiMiss_(cache);
  }
  const data = apiHitungRingkas_();
  try { cache.put(API_KUNCI_CACHE, JSON.stringify(data), API_CACHE_DETIK); } catch (e) {}
  return { data: data, cache: paksa ? 'REFRESH' : 'MISS' };
}

function apiBatasiMiss_(cache) {
  const menit = Math.floor(Date.now() / 60000);
  const kunci = 'api_miss_' + menit;
  let n = 0;
  try { n = Number(cache.get(kunci) || 0) + 1; cache.put(kunci, String(n), 90); } catch (e) {}
  if (n > API_MAKS_MISS_PER_MENIT) { const err = new Error('rate'); err.kode = 'TERLALU_SERING'; throw err; }
}

function apiBaris_(nama) {
  const sheet = getSS().getSheetByName(nama);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();   // hanya kolom ID: isi sheet tidak ikut dibaca
}

function apiHitungRingkas_() {
  let siswa = 0;
  try { siswa = bacaAkun_().filter(a => a.absen <= BATAS_SISWA).length; } catch (e) {}
  if (!siswa) {
    const sh = getSS().getSheetByName(SHEET_NAMES.SISWA);
    if (sh && sh.getLastRow() > 1) siswa = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().filter(r => Number(r[0]) >= 1 && Number(r[0]) <= BATAS_SISWA).length;
  }
  return {
    siswa: siswa,
    menfess: apiBaris_(SHEET_NAMES.MENFESS).filter(r => r[0] !== '').length,
    kenangan: apiBaris_(SHEET_NAMES.KENANGAN).filter(r => r[0] !== '').length,
    versiWeb: apiVersiWeb_(),
    diperbarui: new Date().toISOString()
  };
}

function apiVersiWeb_() {
  try { return appVersi_(); } catch (e) { return ''; }
}

// Judul tab untuk ?page=... (dipakai doGet di Code.gs); id sama dengan index.php & Index.html
const JUDUL_HALAMAN = {
  login: 'Masuk Portal DEUA', menfess: 'Menfess DEUA', identitas: 'Identitas Kelas', tim: 'Struktur Kelas', favorit: 'Favorit Kelas',
  kenangan: 'Kenangan', beranda: 'Beranda', share: 'Share & Favorit', teman: 'Teman', kelompok: 'Kelompok', jadwal: 'Jadwal',
  motivasi: 'Motivasi', wayground: 'Wayground', presentasi: 'Presentasi', deuamusik: 'Deua Music', piket: 'Piket & MBG',
  tugas: 'Tugas', info: 'Info', tertib: 'Tata Tertib', absensi: 'Absensi', kas: 'Kas', poster: 'Poster Hari Besar',
  koordinator: 'Koordinator Mapel', struktur: 'Struktur & Admin', log: 'Log Aktivitas', kunjungan: 'Log Kunjungan',
  tampilan: 'Edit Tampilan', setting: 'Setting', profil: 'Profil'
};

function judulHalaman_(page) {
  const j = JUDUL_HALAMAN[page];
  if (!j) return 'DEUA';
  return (page === 'login' || page === 'menfess') ? j : j + ' · DEUA';
}
