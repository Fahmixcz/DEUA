const SHEET_NAMES = {
  SISWA: 'Siswa',
  STRUKTUR: 'Struktur_Kelas',
  KOORDINATOR: 'Koordinator_Mapel',
  PIKET: 'Piket',
  TUGAS: 'Tugas',
  INFO: 'Info',
  ABSENSI: 'Absensi',
  MBG: 'Piket_MBG_Data',
  KAS_PERIODE: 'Kas_Periode',
  KAS_TRANSAKSI: 'Kas_Transaksi',
  KENANGAN: 'Kenangan_Foto',
  MENFESS: 'Menfess',
  BIODATA: 'Biodata_Siswa',
  LOG: 'Log_Aktivitas'
};

// Data akun siswa & guru dibaca dari sheet "Siswa" dan "Guru" (sandi sama persis dengan isi Spreadsheet).
// DEFAULT_SISWA (DataSiswa.gs) hanya cadangan untuk sheet kosong dan TIDAK boleh masuk GitHub; file itu boleh tidak ada.
function defaultSiswa_() {
  return (typeof DEFAULT_SISWA !== 'undefined' && Array.isArray(DEFAULT_SISWA)) ? DEFAULT_SISWA : [];
}

function doGet(e) {
  const page = String((e && e.parameter && e.parameter.page) || '').toLowerCase();
  const judul = page === 'menfess' ? 'Menfess DEUA' : (page === 'login' ? 'Masuk Portal DEUA' : 'DEUA');
  const out = HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(judul)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
  // Nomor versi halaman yang sedang dibuka. Browser membandingkannya dengan versi terbaru di server;
  // kalau berbeda (website sudah diperbarui), halaman otomatis dimuat ulang.
  let urlApp = '';
  try { urlApp = ScriptApp.getService().getUrl() || ''; } catch (err) {}
  out.append('<script>window.__DEUA_BUILD=' + JSON.stringify(appVersi_(true)) + ';window.__DEUA_URL=' + JSON.stringify(urlApp) + ';</script>');
  return out;
}

// =====================================================================
// VERSI WEBSITE (untuk muat ulang otomatis saat website diperbarui)
// Berubah SENDIRI setiap isi Index.html berubah lalu di-deploy ulang.
// Kalau yang diubah hanya Code.gs / Sosial.gs (Index.html tetap), naikkan VERSI_KODE di bawah
// supaya pengunjung yang sedang membuka website tetap diminta memuat ulang.
// =====================================================================
const VERSI_KODE = '3';
function appVersi_(segar) {
  const cache = CacheService.getScriptCache();
  if (!segar) {
    try { const hit = cache.get('appVersi'); if (hit) return hit; } catch (e) {}
  }
  let sidik = 'x';
  try {
    const isi = HtmlService.createHtmlOutputFromFile('Index').getContent();
    sidik = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, isi, Utilities.Charset.UTF_8)).replace(/=+$/, '').slice(0, 12);
  } catch (e) {}
  const v = sidik + '.' + VERSI_KODE;
  try { cache.put('appVersi', v, 60); } catch (e) {}
  return v;
}

// Video pengenalan nama & logo (pop-up di halaman publik).
// Video MP4 (base64) dipecah ke file HTML kecil: VideoData1 ... VideoData5.
const JUMLAH_BAGIAN_VIDEO = 5;
function getVideoPengenalan(i) {
  const n = Math.max(0, Math.min(Number(i) || 0, JUMLAH_BAGIAN_VIDEO - 1));
  const data = HtmlService.createHtmlOutputFromFile('VideoData' + (n + 1)).getContent();
  return { data: data, total: JUMLAH_BAGIAN_VIDEO };
}

function getSS() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(name, headers) {
  const ss = getSS();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) sheet.appendRow(headers);
  }
  return sheet;
}

// getRange() gagal kalau melewati jumlah baris/kolom sheet, jadi tambahkan dulu bila kurang
function pastikanUkuran_(sheet, baris, kolom) {
  const b = sheet.getMaxRows(), k = sheet.getMaxColumns();
  if (b < baris) sheet.insertRowsAfter(b, baris - b);
  if (kolom && k < kolom) sheet.insertColumnsAfter(k, kolom - k);
}

function addLog_(pelaku, aksi, detail) {
  try {
    const sheet = ensureSheet_(SHEET_NAMES.LOG, ['Timestamp', 'Pelaku', 'Aksi', 'Detail']);
    const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    // Teks dari pengguna tidak boleh dibaca Spreadsheet sebagai rumus
    const aman = v => String(v).replace(/^(?=[=+\-@])/, "'");
    sheet.appendRow([now, aman(pelaku || 'Sistem'), aman(aksi || ''), aman(detail || '')]);
  } catch (e) {}
}

function getInitialData_() {
  const ss = getSS();

  // 1. Siswa (tanpa mengirim NISN ke tampilan UI publik)
  let siswaList = [];
  const siswaSheet = ss.getSheetByName(SHEET_NAMES.SISWA);
  if (siswaSheet && siswaSheet.getLastRow() > 1) {
    const rows = siswaSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][2]) continue;
      const absen = Number(rows[i][0]) || i;
      if (absen > BATAS_SISWA) continue;   // ID 41+ = pengguna eksternal, bukan siswa kelas
      const internalId = String(rows[i][1] || absen).trim();
      const nama = String(rows[i][2]).trim();
      const jabatan = String(rows[i][3] || 'Anggota Kelas').trim();
      siswaList.push({ absen, id: internalId, nama, jabatan });
    }
  } else {
    siswaList = defaultSiswa_().map(({ password, ...rest }) => rest);
  }

  // 2. Struktur Kelas
  let struktur = [];
  const strSheet = ss.getSheetByName(SHEET_NAMES.STRUKTUR);
  if (strSheet && strSheet.getLastRow() > 1) {
    const rows = strSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][1]) continue;
      let anggota = [];
      try { anggota = JSON.parse(rows[i][2]); } catch (e) { anggota = [String(rows[i][2])]; }
      struktur.push({ id: String(rows[i][0]), jabatan: String(rows[i][1]), anggota });
    }
  }

  // 3. Koordinator Mapel
  let koordinator = [];
  const koorSheet = ss.getSheetByName(SHEET_NAMES.KOORDINATOR);
  if (koorSheet && koorSheet.getLastRow() > 1) {
    const rows = koorSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][1]) continue;
      let list = [];
      try { list = JSON.parse(rows[i][2]); } catch (e) { list = [String(rows[i][2])]; }
      koordinator.push({ id: String(rows[i][0]), mapel: String(rows[i][1]), anggota: list });
    }
  }

  // 4. Piket
  let piket = [];
  const piketSheet = ss.getSheetByName(SHEET_NAMES.PIKET);
  if (piketSheet && piketSheet.getLastRow() > 1) {
    const rows = piketSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      let bersih = [], mbg1 = [], mbg2 = [];
      try { bersih = JSON.parse(rows[i][1]); } catch (e) {}
      try { mbg1 = JSON.parse(rows[i][2]); } catch (e) {}
      try { mbg2 = JSON.parse(rows[i][3]); } catch (e) {}
      piket.push({ hari: String(rows[i][0]), bersih, mbg1, mbg2 });
    }
  }

  // 5. Tugas
  let tugas = [];
  const tugasSheet = ss.getSheetByName(SHEET_NAMES.TUGAS);
  if (tugasSheet && tugasSheet.getLastRow() > 1) {
    const rows = tugasSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      tugas.push({
        id: String(rows[i][0]),
        mapel: String(rows[i][1]),
        judul: String(rows[i][2]),
        deskripsi: String(rows[i][3]),
        deadline: rows[i][4] instanceof Date ? Utilities.formatDate(rows[i][4], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][4]),
        status: String(rows[i][5] || 'Aktif'),
        updatedBy: String(rows[i][6] || '')
      });
    }
  }

  // 6. Info
  let info = [];
  const infoSheet = ss.getSheetByName(SHEET_NAMES.INFO);
  if (infoSheet && infoSheet.getLastRow() > 1) {
    const rows = infoSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      info.push({
        id: String(rows[i][0]),
        kategori: String(rows[i][1]),
        judul: String(rows[i][2]),
        isi: String(rows[i][3]),
        tanggal: rows[i][4] instanceof Date ? Utilities.formatDate(rows[i][4], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][4]),
        pinned: String(rows[i][5]).toLowerCase() === 'true'
      });
    }
  }

  // 7. Absensi (ambil baris terbaru per tanggal)
  let absensi = {};
  const absSheet = ss.getSheetByName(SHEET_NAMES.ABSENSI);
  if (absSheet && absSheet.getLastRow() > 1) {
    const rows = absSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      const tgl = rows[i][0] instanceof Date ? Utilities.formatDate(rows[i][0], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][0]).trim();
      try { absensi[tgl] = JSON.parse(rows[i][1] || '{}'); } catch (e) {}
    }
  }

  // 8. Piket MBG
  let mbgData = {};
  const mbgSheet = ss.getSheetByName(SHEET_NAMES.MBG);
  if (mbgSheet && mbgSheet.getLastRow() > 1) {
    const rows = mbgSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      const tgl = rows[i][0] instanceof Date ? Utilities.formatDate(rows[i][0], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][0]).trim();
      try { mbgData[tgl] = JSON.parse(rows[i][1] || '{}'); } catch (e) {}
    }
  }

  // 9. Kas Periode & Transaksi
  let kasPeriode = [];
  const kpSheet = ss.getSheetByName(SHEET_NAMES.KAS_PERIODE);
  if (kpSheet && kpSheet.getLastRow() > 1) {
    const rows = kpSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      let paid = [];
      try { paid = JSON.parse(rows[i][3] || '[]'); } catch (e) {}
      kasPeriode.push({
        id: String(rows[i][0]),
        namaPeriode: String(rows[i][1]),
        nominal: Number(rows[i][2]) || 0,
        paidIds: paid
      });
    }
  }

  let kasTransaksi = [];
  const ktSheet = ss.getSheetByName(SHEET_NAMES.KAS_TRANSAKSI);
  if (ktSheet && ktSheet.getLastRow() > 1) {
    const rows = ktSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      kasTransaksi.push({
        id: String(rows[i][0]),
        tanggal: rows[i][1] instanceof Date ? Utilities.formatDate(rows[i][1], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][1]),
        tipe: String(rows[i][2]),
        keterangan: String(rows[i][3]),
        nominal: Number(rows[i][4]) || 0
      });
    }
  }

  // 10. Kenangan Foto
  let kenangan = [];
  const kenSheet = ss.getSheetByName(SHEET_NAMES.KENANGAN);
  if (kenSheet && kenSheet.getLastRow() > 1) {
    const rows = kenSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      kenangan.push({
        id: String(rows[i][0]),
        namaPengirim: String(rows[i][1]),
        caption: String(rows[i][2]),
        imageData: String(rows[i][3]),
        timestamp: String(rows[i][4])
      });
    }
  }

  // 11. Menfess
  let menfess = [];
  const menSheet = ss.getSheetByName(SHEET_NAMES.MENFESS);
  if (menSheet && menSheet.getLastRow() > 1) {
    const rows = menSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      menfess.push({
        id: String(rows[i][0]),
        untuk: String(rows[i][1]),
        pesan: String(rows[i][2]),
        timestamp: String(rows[i][3])
      });
    }
  }

  // 12. Biodata & Favorit Siswa DEUA
  let biodata = [];
  const bioSheet = ss.getSheetByName(SHEET_NAMES.BIODATA);
  if (bioSheet && bioSheet.getLastRow() > 1) {
    const rows = bioSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][1]) continue;
      biodata.push({
        absen: Number(rows[i][0]) || 0,
        nama: String(rows[i][1]).trim(),
        panggilan: String(rows[i][2] || '').trim(),
        hobi: String(rows[i][3] || '').trim(),
        minatDkv: String(rows[i][4] || '').trim(),
        favorit: String(rows[i][5] || '').trim(),
        instagram: String(rows[i][6] || '').trim(),
        bio: String(rows[i][7] || '').trim(),
        updatedAt: String(rows[i][8] || '').trim()
      });
    }
  }

  return {
    siswa: siswaList,
    struktur,
    koordinator,
    piket,
    tugas,
    info,
    absensi,
    mbgData,
    kasPeriode,
    kasTransaksi,
    kenangan: kenangan.reverse(),
    menfess: menfess.reverse(),
    biodata
  };
}

// =====================================================================
// LOGIN: Pilih Nama + Kata Sandi (dicek di server, tanpa NISN)
// =====================================================================
const KETUA_ABSEN = 21; // akun Ketua Kelas
const BATAS_SISWA = 40;        // ID 1-40 = siswa DEUA (login nama + sandi)
const ABSEN_TAMU_AWAL = 41;    // ID 41+ = non-siswa / tamu (daftar & masuk mandiri: Nama Lengkap + Kata Sandi)
const PERAN_TAMU = 'Non-Siswa / Tamu';
const TIM_OPERASIONAL = [21, 7, 1, 35, 26];   // Fahmi, Destiana, Amanina, Sherin, Putri Al: jadwal, piket, MBG, pengumuman, tugas
const PEMBUAT_ABSEN = 21;   // akun Fahmi (pembuat website): profil tampilnya dipakai di "Tentang Website"
const SESI_DETIK = 21600;      // sesi login 6 jam (batas CacheService)
const MAKS_GAGAL = 5;          // salah sandi 5x -> dikunci sementara
const KUNCI_DETIK = 300;
const SHOWCASE_SETELAH_LOGIN = true;   // pop-up showcase setelah login: true = tampil, false = mati

// Fungsi berakhiran "_" tidak bisa dipanggil dari browser.
function bacaAkun_() {
  const sheet = getSS().getSheetByName(SHEET_NAMES.SISWA);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    const list = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][2]) continue;
      const absen = Number(rows[i][0]) || i;
      const tamu = absen > BATAS_SISWA;
      list.push({
        baris: i + 1,
        absen: absen,
        nama: String(rows[i][2] || '').trim(),
        jabatan: String(rows[i][3] || (tamu ? PERAN_TAMU : 'Anggota Kelas')).trim(),
        password: String(rows[i][4] || '').trim(),   // tamu: 'h1$garam$hash' (SHA-256); siswa: teks biasa
        tamu: tamu,
        menunggu: tamu && String(rows[i][8] || '').trim().toLowerCase() === 'menunggu'   // kolom I: menunggu persetujuan Ketua Kelas
      });
    }
    return list;
  }
  return defaultSiswa_().map(s => ({ absen: s.absen, nama: s.nama, jabatan: s.jabatan, password: s.password }));
}

// Data aman untuk browser: tanpa NISN dan tanpa sandi
function siswaAman_(s) {
  if (s.guru) return { key: 'G' + s.absen, absen: s.absen, nama: s.nama, jabatan: s.jabatan, guru: true, panggilan: s.panggilan, mapel: s.mapel, permissions: ['full_admin'] };
  const data = { key: 'S' + s.absen, absen: s.absen, nama: s.nama, jabatan: s.jabatan };
  if (s.absen > BATAS_SISWA) data.tamu = true;
  if (s.absen === KETUA_ABSEN) data.permissions = ['full_admin'];
  return data;
}

function cariAkun_(absen) {
  absen = Number(absen);
  if (absen >= GURU_ABSEN_AWAL) return cariGuru_(absen) || undefined;   // akun Guru (Guru.gs) ada di sheet terpisah
  return bacaAkun_().find(s => s.absen === absen);
}

// Ketua Kelas atau Guru (Guru memiliki kendali setara Super Admin)
function ketuaAtauGuru_(akun) {
  return !!akun && (akun.absen === KETUA_ABSEN || !!akun.guru);
}

function akunDariToken_(token) {
  if (!token) return null;
  const absen = CacheService.getScriptCache().get('sesi_' + String(token));
  return absen ? cariAkun_(absen) || null : null;
}

// Link yang langsung membuka halaman menfess saja: <URL Web App>?page=menfess
function linkMenfess_() {
  try {
    const url = ScriptApp.getService().getUrl();
    return url ? url + '?page=menfess' : '';
  } catch (e) {
    return '';
  }
}

function getPublicData() {
  const versi = versiPublik_(); // dibaca lebih dulu supaya perubahan yang masuk saat memuat tidak terlewat
  const akunSemua = bacaAkun_();
  const shares = bacaFavorit_(), memories = bacaGaleri_();
  return {
    siswa: akunSemua.filter(a => a.absen <= BATAS_SISWA).map(siswaAman_), tambahan: [], shares: shares, tampilan: bacaTampilan_(), memories: memories,
    kartu: bacaKartu_(penulisPublik_(akunSemua, shares, memories, [])), // menfess tidak ikut data publik
    versi: versi,
    appVersi: appVersi_(),
    pembuat: PEMBUAT_ABSEN,
    linkMenfess: linkMenfess_()
  };
}

// ---------------------------------------------------------------------
// INFO APLIKASI (Android / Windows / iOS)
// Satu-satunya tempat alamat repo rilis diatur. Halaman web membaca daftar unduhan dari sini,
// jadi kalau repo rilis pindah cukup ubah RILIS_REPO lalu deploy versi baru.
// Hasil disimpan 10 menit supaya tidak kena batas GitHub. Gagal -> web memakai tautan cadangan.
// ---------------------------------------------------------------------
const RILIS_REPO = 'Fahmixcz/DEUA';

function infoAplikasiGAS() {
  const cache = CacheService.getScriptCache();
  try {
    const tersimpan = cache.get('info_aplikasi');
    if (tersimpan) return JSON.parse(tersimpan);
  } catch (e) {}
  const hasil = { success: false, repo: RILIS_REPO, halaman: 'https://github.com/' + RILIS_REPO + '/releases', android: null, windows: null, ios: null };
  try {
    const res = UrlFetchApp.fetch('https://api.github.com/repos/' + RILIS_REPO + '/releases?per_page=40', {
      muteHttpExceptions: true,
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DEUA-Web' }
    });
    if (res.getResponseCode() !== 200) return hasil;
    const daftar = JSON.parse(res.getContentText()).filter(function (r) { return !r.draft; });
    const terbaru = function (awalan, tes) {
      const r = daftar.filter(function (x) { return String(x.tag_name).indexOf(awalan) === 0; })
        .sort(function (a, b) { return new Date(b.published_at) - new Date(a.published_at); })[0];
      if (!r) return null;
      const berkas = function (re) {
        const a = (r.assets || []).filter(function (x) { return re.test(x.name); })[0];
        return a ? a.browser_download_url : '';
      };
      return { versi: String(r.tag_name).slice(awalan.length), url: r.html_url, berkas: berkas };
    };
    const an = terbaru('v', /\.apk$/i), win = terbaru('win-v', /\.exe$/i), io = terbaru('ios-v', /\.ipa$/i);
    if (an) hasil.android = { versi: an.versi, url: an.berkas(/\.apk$/i) };
    if (win) hasil.windows = { versi: win.versi, setup: win.berkas(/Setup.*\.exe$/i), portable: win.berkas(/Portable.*\.exe$/i) };
    if (io) hasil.ios = { versi: io.versi, url: io.berkas(/\.ipa$/i) };
    hasil.success = !!(hasil.android || hasil.windows || hasil.ios);
    if (hasil.success) cache.put('info_aplikasi', JSON.stringify(hasil), 600);
  } catch (e) {}
  return hasil;
}

// Ringan: pengunjung tanpa login memakai ini untuk tahu apakah ada perubahan
function cekVersiPublikGAS() {
  return { success: true, versi: versiPublik_(), appVersi: appVersi_() };
}

// Sama seperti siswaAman_, ditambah hak akses yang diberikan Ketua Kelas (hanya untuk pemilik sesi)
function userSesi_(akun) {
  const data = siswaAman_(akun);
  if (akun.guru) return data;   // Guru: full_admin, tanpa Menfess
  if (akun.tamu) data.permissions = [];   // akun Non-Siswa / Tamu: view-only
  else if (!ketuaAtauGuru_(akun)) data.permissions = bacaIzin_()[akun.absen] || [];
  return data;
}

function loginUserGAS(absen, password) {
  absen = Number(absen);
  if (!(absen >= 1)) return { success: false, message: 'Nama atau kata sandi salah. Periksa kembali!' };
  const cache = CacheService.getScriptCache();
  const kunciGagal = 'gagal_' + Number(absen);
  const gagal = Number(cache.get(kunciGagal) || 0);
  if (gagal >= MAKS_GAGAL) {
    return { success: false, message: 'Terlalu banyak percobaan. Coba lagi 5 menit lagi.' };
  }
  const akun = cariAkun_(absen);
  if (akun && akun.guru) return { success: false, message: 'Akun Guru masuk lewat tab "Login Guru".' };
  if (akun && akun.tamu) return { success: false, message: 'Akun Non-Siswa masuk lewat "Daftar / Masuk Non-Siswa (Tamu)".' };
  const sandi = String(password || '').trim();
  if (!akun || !sandi || !cocokSandi_(akun.password, sandi)) {
    cache.put(kunciGagal, String(gagal + 1), KUNCI_DETIK);
    return { success: false, message: 'Nama atau kata sandi salah. Periksa kembali!' };
  }
  if (adalahAdmin_(akun)) return { success: false, message: 'Akun admin masuk lewat tab "Admin".' };
  cache.remove(kunciGagal);
  const token = Utilities.getUuid();
  cache.put('sesi_' + token, String(akun.absen), SESI_DETIK);
  return { success: true, token: token, user: userSesi_(akun), showcase: SHOWCASE_SETELAH_LOGIN };
}

// ---------------------------------------------------------------------
// LOGIN ADMIN KELAS: khusus akun berhak full_admin (Ketua Kelas + yang diberi izin Admin Penuh).
// Daftar nama admin boleh dilihat publik (Ketua memang tampil di struktur kelas); sandi tetap dicek di server.
// ---------------------------------------------------------------------
function daftarAdminGAS() {
  const peta = bacaIzin_();
  return { success: true, admin: bacaAkun_().filter(a => !a.tamu && adalahAdmin_(a, peta)).map(a => ({ absen: a.absen, nama: a.nama, jabatan: a.jabatan })) };
}

function loginAdminGAS(absen, password) {
  absen = Number(absen);
  const salah = { success: false, message: 'Admin atau kata sandi salah. Periksa kembali!' };
  const cache = CacheService.getScriptCache();
  const kunciGagal = 'gagal_' + absen;
  const gagal = Number(cache.get(kunciGagal) || 0);
  if (gagal >= MAKS_GAGAL) return { success: false, message: 'Terlalu banyak percobaan. Coba lagi 5 menit lagi.' };
  const akun = absen >= 1 && absen <= BATAS_SISWA ? cariAkun_(absen) : null;
  const sandi = String(password || '').trim();
  if (!akun || !sandi || !cocokSandi_(akun.password, sandi) || !adalahAdmin_(akun)) {
    cache.put(kunciGagal, String(gagal + 1), KUNCI_DETIK);
    return salah;
  }
  cache.remove(kunciGagal);
  addLog_(akun.nama, 'Login Admin', 'ID ' + akun.absen);
  return sesiBaru_(akun);
}

function resumeSessionGAS(token) {
  const akun = akunDariToken_(token);
  return akun ? { success: true, token: token, user: userSesi_(akun) } : { success: false };
}

function logoutGAS(token) {
  if (token) CacheService.getScriptCache().remove('sesi_' + String(token));
  return { success: true };
}


// =====================================================================
// NON-SISWA / TAMU (ID 41+): daftar & masuk mandiri dengan Nama Lengkap + Kata Sandi
// Tanpa Google Cloud / OAuth. Akun tamu view-only dan tidak masuk daftar siswa.
// =====================================================================
const KUNCI_TAMU_GAGAL = 'gagal_tamu_';
const MAKS_DAFTAR_TAMU = 5;   // maksimal pendaftaran tamu baru per jam (anti-spam, seluruh web)

function siapkanKolomTamu_(sheet) {
  if (sheet.getLastColumn() < 8) sheet.getRange(1, 6, 1, 3).setValues([['Email (lama)', 'Peran', 'Dibuat']]);
  if (String(sheet.getRange(1, 9).getValue() || '') !== 'Status') sheet.getRange(1, 9).setValue('Status');
  return sheet;
}

function sesiBaru_(akun) {
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('sesi_' + token, String(akun.absen), SESI_DETIK);
  return { success: true, token: token, user: userSesi_(akun), showcase: SHOWCASE_SETELAH_LOGIN };
}

function namaValid_(n) {
  n = String(n || '').replace(/\s+/g, ' ').trim();
  if (n.length < 3 || n.length > 60) return '';
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’\-]*$/u.test(n)) return '';
  if ((n.match(/\p{L}/gu) || []).length < 3) return '';
  return n;
}

function kunciNama_(n) {
  return String(n || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function sandiTamuValid_(p) {
  p = String(p || '').trim();
  return p.length >= 4 && p.length <= 50 && !/^[=+\-@']/.test(p);
}

function hashSandi_(sandi, garam) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, garam + '|' + sandi, Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function buatHashSandi_(sandi) {
  const garam = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  return 'h1$' + garam + '$' + hashSandi_(sandi, garam);
}

// Mendukung hash 'h1$garam$hex' dan teks biasa (data lama / diisi manual di sheet)
function cocokSandi_(tersimpan, sandi) {
  tersimpan = String(tersimpan || '');
  sandi = String(sandi || '').trim();
  if (!tersimpan || !sandi) return false;
  if (tersimpan.indexOf('h1$') === 0) {
    const p = tersimpan.split('$');
    return p.length === 3 && hashSandi_(sandi, p[1]) === p[2];
  }
  return tersimpan === sandi;
}

function cariTamuNama_(nama) {
  const k = kunciNama_(nama);
  return bacaAkun_().find(a => a.tamu && kunciNama_(a.nama) === k) || null;
}

// Daftar Baru: simpan di ID berikutnya (41, 42, ...) lalu langsung masuk
function daftarTamuGAS(namaLengkap, sandi) {
  const nama = namaValid_(namaLengkap);
  if (!nama) return { success: false, message: 'Nama Lengkap minimal 3 huruf dan hanya berisi huruf/spasi.' };
  if (!sandiTamuValid_(sandi)) return { success: false, message: "Kata sandi harus 4-50 karakter dan tidak diawali = + - @ atau '" };
  const cache = CacheService.getScriptCache();
  const jumlah = Number(cache.get('daftar_tamu') || 0);
  if (jumlah >= MAKS_DAFTAR_TAMU) return { success: false, message: 'Terlalu banyak pendaftaran. Coba lagi nanti.' };
  return denganKunci_(() => {
    const semua = bacaAkun_();
    const k = kunciNama_(nama);
    if (semua.some(a => kunciNama_(a.nama) === k)) {
      return { success: false, message: 'Nama ini sudah terdaftar. Gunakan tab "Masuk Akun Tamu" atau pakai nama lain.' };
    }
    const sheet = siapkanKolomTamu_(siapkanSheetSiswa_());
    const props = PropertiesService.getScriptProperties();
    const terakhir = Number(props.getProperty('id_tamu_terakhir')) || 0;   // ID yang pernah dipakai tidak dipakai ulang
    const maks = semua.reduce((m, a) => Math.max(m, a.absen), BATAS_SISWA);
    const absen = Math.max(maks + 1, terakhir + 1, ABSEN_TAMU_AWAL);
    props.setProperty('id_tamu_terakhir', String(absen));
    const baris = sheet.getLastRow() + 1;
    pastikanUkuran_(sheet, baris, 9);
    sheet.getRange(baris, 1, 1, 9).setNumberFormat('@').setValues([[absen, '', nama, PERAN_TAMU, buatHashSandi_(sandi), '', PERAN_TAMU, new Date().toISOString(), 'menunggu']]);
    sheet.getRange(baris, 1).setNumberFormat('0').setValue(absen);
    SpreadsheetApp.flush();
    cache.put('daftar_tamu', String(jumlah + 1), 3600);
    addLog_(nama, 'Daftar Akun', 'ID ' + absen + ' menunggu persetujuan');
    return { success: true, menunggu: true, message: 'Pendaftaran terkirim. Akun aktif setelah disetujui Ketua Kelas.' };
  });
}

// Masuk Akun Tamu: Nama Lengkap + Kata Sandi
function masukTamuGAS(namaLengkap, sandi) {
  const nama = String(namaLengkap || '').replace(/\s+/g, ' ').trim();
  const pesan = 'Nama Lengkap atau kata sandi salah.';
  if (nama.length < 3 || nama.length > 60) return { success: false, message: pesan };
  const cache = CacheService.getScriptCache();
  const kunciGagal = KUNCI_TAMU_GAGAL + Utilities.base64EncodeWebSafe(kunciNama_(nama)).slice(0, 60);
  const gagal = Number(cache.get(kunciGagal) || 0);
  if (gagal >= MAKS_GAGAL) return { success: false, message: 'Terlalu banyak percobaan. Coba lagi 5 menit lagi.' };
  const akun = cariTamuNama_(nama);
  if (!akun || !cocokSandi_(akun.password, sandi)) {
    cache.put(kunciGagal, String(gagal + 1), KUNCI_DETIK);
    return { success: false, message: pesan };
  }
  if (akun.menunggu) return { success: false, message: 'Akunmu masih menunggu persetujuan Ketua Kelas.' };
  cache.remove(kunciGagal);
  addLog_(akun.nama, 'Login Tamu', 'ID ' + akun.absen);
  return sesiBaru_(akun);
}

// Khusus admin (Ketua Kelas): daftar pengguna Non-Siswa ID 41+, terpisah dari siswa 1-40
// Persetujuan akun baru (khusus admin)
function getPendaftarGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
  return { success: true, daftar: bacaAkun_().filter(a => a.menunggu).map(a => ({ absen: a.absen, nama: a.nama })) };
}

function putusanAkun_(token, targetAbsen, setuju) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
    const target = cariAkun_(targetAbsen);
    if (!target || !target.menunggu || !target.baris) return { success: false, message: 'Pendaftaran tidak ditemukan atau sudah diproses.' };
    const sheet = getSS().getSheetByName(SHEET_NAMES.SISWA);
    if (setuju) sheet.getRange(target.baris, 9).setNumberFormat('@').setValue('aktif');
    else sheet.deleteRow(target.baris);
    addLog_(akun.nama, setuju ? 'Setujui Akun' : 'Tolak Akun', 'ID ' + target.absen + ' ' + target.nama);
    return { success: true, message: setuju ? 'Akun disetujui.' : 'Pendaftaran ditolak.' };
  });
}
function setujuiAkunGAS(token, targetAbsen) { return putusanAkun_(token, targetAbsen, true); }
function tolakAkunGAS(token, targetAbsen) { return putusanAkun_(token, targetAbsen, false); }

function getAkunEksternalGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
  return { success: true, daftar: bacaAkun_().filter(a => a.tamu).map(a => ({ absen: a.absen, nama: a.nama, peran: a.jabatan, sumber: 'Mandiri' })) };
}

// Membuat sheet "Siswa" dari DEFAULT_SISWA saat pertama kali dibutuhkan
function siapkanSheetSiswa_() {
  const sheet = ensureSheet_(SHEET_NAMES.SISWA, ['Absen', 'ID', 'Nama', 'Jabatan', 'Password']);
  if (sheet.getLastRow() > 1) return sheet;
  if (sheet.getLastRow() === 0) sheet.appendRow(['Absen', 'ID', 'Nama', 'Jabatan', 'Password']);
  const data = defaultSiswa_().map(s => [s.absen, s.id, s.nama, s.jabatan, s.password]);
  // format teks supaya angka 0 di depan tidak hilang
  sheet.getRange(2, 2, data.length, 1).setNumberFormat('@');
  sheet.getRange(2, 5, data.length, 1).setNumberFormat('@');
  sheet.getRange(2, 1, data.length, 5).setValues(data);
  return sheet;
}

// Jalankan MANUAL dari editor Apps Script (hanya pemilik project):
// mengisi ulang sheet "Siswa" sesuai DEFAULT_SISWA. Sheet lama disimpan sebagai cadangan.
function isiUlangDataSiswa() {
  const aktif = Session.getActiveUser().getEmail();
  if (!aktif || aktif !== Session.getEffectiveUser().getEmail()) {
    throw new Error('Hanya pemilik project yang boleh menjalankan fungsi ini.');
  }
  return denganKunci_(() => {
    const ss = getSS();
    const lama = ss.getSheetByName(SHEET_NAMES.SISWA);
    let tamu = [];
    if (lama && lama.getLastRow() > 1) {
      tamu = lama.getRange(2, 1, lama.getLastRow() - 1, Math.max(8, lama.getLastColumn())).getValues()
        .filter(r => Number(r[0]) > BATAS_SISWA);
    }
    if (lama) lama.setName('Siswa_Cadangan_' + Date.now());
    const baru = siapkanSheetSiswa_();
    if (tamu.length) {
      pastikanUkuran_(baru, 1 + defaultSiswa_().length + tamu.length, 8);
      baru.getRange(2 + defaultSiswa_().length, 1, tamu.length, 8).setNumberFormat('@').setValues(tamu.map(r => r.slice(0, 8)));
    }
    return 'Sheet Siswa terisi ' + defaultSiswa_().length + ' siswa, ' + tamu.length + ' akun tamu dipertahankan.';
  });
}

function tulisSandi_(absen, sandiBaru) {
  if (Number(absen) >= GURU_ABSEN_AWAL) return tulisSandiGuru_(absen, sandiBaru);
  siapkanSheetSiswa_();
  const akun = cariAkun_(absen);
  if (!akun) return false;
  const sel = getSS().getSheetByName(SHEET_NAMES.SISWA).getRange(akun.baris, 5);
  sel.setNumberFormat('@');
  sel.setValue(sandiBaru);
  return true;
}

// Ganti sandi sendiri (sandi lama wajib untuk akun sendiri), atau reset sandi akun lain (khusus Ketua Kelas)
function changePasswordGAS(token, sandiBaru, targetAbsen, sandiLama) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    const target = targetAbsen ? Number(targetAbsen) : akun.absen;
    if (target !== akun.absen && !ketuaAtauGuru_(akun)) {
      return { success: false, message: 'Hanya Ketua Kelas atau Guru yang bisa mereset sandi akun lain.' };
    }
    const tAkun = cariAkun_(target);
    if (!tAkun) return { success: false, message: 'Akun tidak ditemukan.' };
    if (target === akun.absen && !cocokSandi_(tAkun.password, sandiLama)) {
      return { success: false, message: 'Kata sandi lama salah.' };
    }
    const sandi = String(sandiBaru || '').trim();
    if (sandi.length < 4 || sandi.length > 50 || /^[=+\-@']/.test(sandi)) {
      return { success: false, message: "Sandi harus 4-50 karakter dan tidak diawali = + - @ atau '" };
    }
    if (!tulisSandi_(target, buatHashSandi_(sandi))) return { success: false, message: 'Akun tidak ditemukan.' };
    addLog_(akun.nama, 'Ubah Kata Sandi', 'Absen ' + target);
    return { success: true, message: 'Kata sandi berhasil diperbarui!' };
  });
}

// Reset instan oleh Ketua Kelas: membuat sandi sementara acak, ditampilkan SEKALI kepada admin
function resetSandiInstanGAS(token, targetAbsen) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!ketuaAtauGuru_(akun)) return { success: false, message: 'Hanya Ketua Kelas yang bisa mereset sandi.' };
    const target = Number(targetAbsen);
    const tAkun = cariAkun_(target);
    if (!tAkun) return { success: false, message: 'Akun tidak ditemukan.' };
    const huruf = 'abcdefghjkmnpqrstuvwxyz23456789';
    let sementara = '';
    for (let i = 0; i < 8; i++) sementara += huruf.charAt(Math.floor(Math.random() * huruf.length));
    if (!tulisSandi_(target, buatHashSandi_(sementara))) return { success: false, message: 'Akun tidak ditemukan.' };
    CacheService.getScriptCache().remove('gagal_' + target);
    addLog_(akun.nama, 'Reset Sandi Instan', 'ID ' + target);
    return { success: true, nama: tAkun.nama, absen: target, sandiSementara: sementara, message: 'Sandi sementara dibuat. Sampaikan ke pemilik akun lalu minta diganti.' };
  });
}

// Khusus Ketua Kelas: semua akun 1-40 dan 41+ (tanpa sandi), dipisah menurut jenisnya
function getDaftarAkunGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
  const semua = bacaAkun_().map(a => ({ absen: a.absen, nama: a.nama, peran: a.jabatan, jenis: a.tamu ? 'Non-Siswa / Tamu' : 'Siswa' }));
  return { success: true, siswa: semua.filter(a => a.absen <= BATAS_SISWA), tamu: semua.filter(a => a.absen > BATAS_SISWA) };
}

// Khusus Ketua Kelas: ubah nama / peran akun (peran akun tamu selalu tetap Non-Siswa / Tamu)
function ubahAkunGAS(token, targetAbsen, input) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
    const target = cariAkun_(targetAbsen);
    if (!target || !target.baris) return { success: false, message: 'Akun tidak ditemukan.' };
    input = input || {};
    const sheet = getSS().getSheetByName(SHEET_NAMES.SISWA);
    if (input.nama !== undefined) {
      const nama = namaValid_(input.nama);
      if (!nama) return { success: false, message: 'Nama minimal 3 huruf dan hanya huruf/spasi.' };
      const k = kunciNama_(nama);
      if (bacaAkun_().some(a => a.absen !== target.absen && kunciNama_(a.nama) === k)) return { success: false, message: 'Nama sudah dipakai akun lain.' };
      sheet.getRange(target.baris, 3).setNumberFormat('@').setValue(target.absen <= BATAS_SISWA ? nama.toUpperCase() : nama);
    }
    if (input.jabatan !== undefined && !target.tamu) {
      const jabatan = amankanSel_(input.jabatan, 60);
      if (!jabatan) return { success: false, message: 'Jabatan tidak boleh kosong.' };
      sheet.getRange(target.baris, 4).setNumberFormat('@').setValue(jabatan);
    }
    addLog_(akun.nama, 'Ubah Akun', 'ID ' + target.absen);
    return { success: true, message: 'Akun diperbarui.' };
  });
}

// Khusus Ketua Kelas: hapus akun Non-Siswa / Tamu (ID 41+). Akun siswa 1-40 tidak bisa dihapus di sini.
function hapusAkunTamuGAS(token, targetAbsen) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
    const target = cariAkun_(targetAbsen);
    if (!target || !target.tamu || !target.baris) return { success: false, message: 'Hanya akun Non-Siswa / Tamu (ID 41+) yang bisa dihapus.' };
    getSS().getSheetByName(SHEET_NAMES.SISWA).deleteRow(target.baris);
    addLog_(akun.nama, 'Hapus Akun Tamu', 'ID ' + target.absen + ' ' + target.nama);
    return { success: true, message: 'Akun tamu dihapus.' };
  });
}

// =====================================================================
// RUANG FAVORIT: semua orang bisa membaca, mengisi wajib login
// =====================================================================
const SHEET_FAVORIT = 'Ruang_Favorit';
const KATEGORI_FAVORIT = ['Lagu', 'Film', 'Karya', 'Game', 'Quotes', 'Rekomendasi'];

function denganKunci_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const hasil = fn();
    SpreadsheetApp.flush();
    return hasil;
  } finally {
    lock.releaseLock();
  }
}

function teks_(nilai, maks) {
  return String(nilai || '').trim().slice(0, maks);
}

function bacaFavorit_() {
  const sheet = getSS().getSheetByName(SHEET_FAVORIT);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  const list = [];
  rows.forEach(r => {
    try { list.push(JSON.parse(r[1])); } catch (e) {}
  });
  return list.reverse(); // terbaru di atas
}

// Menjalankan aksi hanya jika sesi login valid, lalu mengirim daftar terbaru
function aksiFavorit_(token, fn) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (akun.tamu) return { success: false, message: 'Akun Non-Siswa / Tamu hanya bisa melihat.' };
    const sheet = ensureSheet_(SHEET_FAVORIT, ['ID', 'DataJSON']);
    const pesanGagal = fn(akun, sheet);
    if (pesanGagal) return { success: false, message: pesanGagal };
    SpreadsheetApp.flush();
    naikVersi_('shares');
    return { success: true, shares: bacaFavorit_() };
  });
}

function ubahPost_(sheet, id, fn) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      const post = JSON.parse(rows[i][1]);
      const pesanGagal = fn(post, i + 1);
      if (pesanGagal !== 'DIHAPUS' && !pesanGagal) sheet.getRange(i + 1, 2).setValue(JSON.stringify(post));
      return pesanGagal === 'DIHAPUS' ? '' : pesanGagal;
    }
  }
  return 'Postingan tidak ditemukan.';
}

// ---------------------------------------------------------------------
// OLAH LINK: dijalankan sekali saat postingan dibuat (di luar kunci).
// 1) Link pendek (TikTok/Spotify/Instagram share) diikuti sampai alamat aslinya,
//    supaya bisa ditampilkan sebagai pemutar.
// 2) Link biasa diambil judul, deskripsi & gambarnya (Open Graph) untuk kartu pratinjau.
// Gagal/timeout apa pun -> postingan tetap tersimpan, hanya tanpa pratinjau.
// Catatan: butuh izin UrlFetchApp (muncul sekali saat deploy ulang).
// ---------------------------------------------------------------------
const UA_PRATINJAU = 'Mozilla/5.0 (compatible; DEUA-LinkPreview/1.0)';
const HOST_EMBED = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|tiktok\.com|instagram\.com|spotify\.com|spotify\.link|apple\.com|soundcloud\.com|vimeo\.com|drive\.google\.com)$/i;

function hostDari_(url) {
  const m = /^https?:\/\/([^\/:?#]+)(?::(\d+))?/i.exec(String(url));
  if (!m) return '';
  if (m[2] && m[2] !== '80' && m[2] !== '443') return '';
  return m[1].toLowerCase();
}

// Tolak alamat internal / IP mentah
function hostAman_(host) {
  if (!host || host.indexOf('.') < 0) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  if (/(^|\.)(localhost|local|internal|lan|home)$/i.test(host)) return false;
  return true;
}

function perluIkutiRedirect_(url) {
  const host = hostDari_(url).replace(/^www\./, '');
  if (/^(vm|vt)\.tiktok\.com$/.test(host) || host === 'spotify.link' || host === 'spotify.app.link') return true;
  if (host === 'tiktok.com' && /^https?:\/\/[^\/]+\/t\//i.test(url)) return true;
  if (host === 'instagram.com' && /^https?:\/\/[^\/]+\/share\//i.test(url)) return true;
  return false;
}

function ikutiRedirect_(url) {
  let cur = url;
  for (let i = 0; i < 4 && perluIkutiRedirect_(cur); i++) {
    const r = UrlFetchApp.fetch(cur, { followRedirects: false, muteHttpExceptions: true, headers: { 'User-Agent': UA_PRATINJAU } });
    const kode = r.getResponseCode();
    if (kode < 300 || kode >= 400) break;
    const h = r.getHeaders();
    let loc = String(h['Location'] || h['location'] || '');
    if (!loc) break;
    if (loc.charAt(0) === '/') loc = cur.match(/^https?:\/\/[^\/]+/)[0] + loc;
    if (!/^https:\/\//i.test(loc) || !hostAman_(hostDari_(loc))) break;
    cur = loc;
  }
  return cur;
}

function decodeHtml_(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
}

function metaOg_(html, nama) {
  const n = nama.replace(/[:.]/g, '\\$&');
  const a = new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]*?content=["\']([^"\']*)["\']', 'i').exec(html);
  if (a) return decodeHtml_(a[1]);
  const b = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*?(?:property|name)=["\']' + n + '["\']', 'i').exec(html);
  return b ? decodeHtml_(b[1]) : '';
}

function ambilPratinjau_(url) {
  const r = UrlFetchApp.fetch(url, { followRedirects: true, muteHttpExceptions: true, headers: { 'User-Agent': UA_PRATINJAU, 'Accept-Language': 'id,en;q=0.8' } });
  if (r.getResponseCode() !== 200) return null;
  const tipe = String((r.getHeaders()['Content-Type'] || r.getHeaders()['content-type'] || '')).toLowerCase();
  if (tipe && tipe.indexOf('html') < 0) return null;
  const html = r.getContentText().slice(0, 250000);
  const head = html.slice(0, 120000);
  let judul = metaOg_(head, 'og:title') || metaOg_(head, 'twitter:title');
  if (!judul) {
    const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head);
    judul = t ? decodeHtml_(t[1]) : '';
  }
  const desc = metaOg_(head, 'og:description') || metaOg_(head, 'twitter:description') || metaOg_(head, 'description');
  let gambar = metaOg_(head, 'og:image') || metaOg_(head, 'twitter:image');
  if (gambar.indexOf('//') === 0) gambar = 'https:' + gambar;
  else if (gambar.charAt(0) === '/') gambar = url.match(/^https?:\/\/[^\/]+/)[0] + gambar;
  if (!/^https:\/\/[^\s"'<>]+$/i.test(gambar) || gambar.length > 500) gambar = '';
  const situs = metaOg_(head, 'og:site_name');
  if (!judul && !desc && !gambar) return null;
  return { title: judul.slice(0, 150), desc: desc.slice(0, 220), image: gambar, site: situs.slice(0, 40) };
}

function olahLink_(link) {
  const hasil = { link: link, preview: null };
  if (!link || !/^https?:\/\//i.test(link) || !hostAman_(hostDari_(link))) return hasil;
  try {
    const akhir = ikutiRedirect_(link);
    if (akhir.length <= 500) hasil.link = akhir;
  } catch (e) {}
  try {
    if (!HOST_EMBED.test(hostDari_(hasil.link))) hasil.preview = ambilPratinjau_(hasil.link);
  } catch (e) {}
  return hasil;
}

function addShareGAS(token, input) {
  input = input || {};
  const linkMentah = teks_(input.link, 500);
  // pengambilan link dilakukan sebelum mengunci spreadsheet, hanya untuk pengguna yang sudah login
  const pengirim = linkMentah ? akunDariToken_(token) : null;
  const olah = pengirim && !pengirim.tamu ? olahLink_(linkMentah) : { link: linkMentah, preview: null };
  return aksiFavorit_(token, (akun, sheet) => {
    const judul = teks_(input.title, 100);
    const isi = teks_(input.desc, 600);
    const link = olah.link;
    if (!judul || !isi) return 'Judul dan cerita wajib diisi.';
    if (link && !/^https?:\/\//i.test(link)) return 'Link harus diawali http:// atau https://';
    const post = {
      id: 'sh_' + Utilities.getUuid(),
      authorNisn: 'S' + akun.absen, // berisi kode siswa, BUKAN NISN
      authorName: akun.nama,
      authorAbsen: akun.absen,
      authorJabatan: akun.jabatan,
      category: KATEGORI_FAVORIT.indexOf(input.category) > -1 ? input.category : 'Lagu',
      title: judul,
      desc: isi,
      link: link,
      preview: olah.preview,
      mood: teks_(input.mood, 30),
      createdAt: new Date().toISOString(),
      likes: [],
      comments: []
    };
    sheet.appendRow([post.id, JSON.stringify(post)]);
    addLog_(akun.nama, 'Share Favorit', post.category);
    return '';
  });
}

function toggleLikeShareGAS(token, id) {
  return aksiFavorit_(token, (akun, sheet) => ubahPost_(sheet, id, post => {
    const kunci = 'S' + akun.absen;
    const i = post.likes.indexOf(kunci);
    if (i > -1) post.likes.splice(i, 1); else post.likes.push(kunci);
    return '';
  }));
}

function addCommentShareGAS(token, id, isiKomentar) {
  return aksiFavorit_(token, (akun, sheet) => ubahPost_(sheet, id, post => {
    const isi = teks_(isiKomentar, 200);
    if (!isi) return 'Komentar masih kosong.';
    if (post.comments.length >= 60) return 'Komentar di postingan ini sudah penuh.';
    post.comments.push({ authorName: akun.nama, authorAbsen: akun.absen, text: isi });
    return '';
  }));
}

function deleteShareGAS(token, id) {
  return aksiFavorit_(token, (akun, sheet) => ubahPost_(sheet, id, (post, baris) => {
    if (post.authorAbsen !== akun.absen && !ketuaAtauGuru_(akun)) return 'Kamu tidak bisa menghapus postingan ini.';
    sheet.deleteRow(baris);
    addLog_(akun.nama, 'Hapus Favorit', String(id));
    return 'DIHAPUS';
  }));
}

function saveBiodata_(item) {
  const sheet = ensureSheet_(SHEET_NAMES.BIODATA, [
    'Absen', 'Nama', 'Panggilan', 'Hobi', 'MinatDKV', 'Favorit', 'Instagram', 'Bio', 'UpdatedAt'
  ]);
  const rows = sheet.getDataRange().getValues();
  const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd MMM yyyy, HH.mm');
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1]).trim().toUpperCase() === String(item.nama).trim().toUpperCase()) {
      sheet.getRange(i + 1, 3, 1, 7).setValues([[
        item.panggilan, item.hobi, item.minatDkv, item.favorit, item.instagram, item.bio, now
      ]]);
      addLog_(item.nama, 'Update Biodata', 'Memperbarui biodata & favorit');
      return { success: true };
    }
  }
  sheet.appendRow([
    item.absen, item.nama, item.panggilan, item.hobi, item.minatDkv, item.favorit, item.instagram, item.bio, now
  ]);
  addLog_(item.nama, 'Isi Biodata', 'Menambahkan biodata & favorit');
  return { success: true };
}

function saveAbsensi_(tanggal, dataObj, pelaku) {
  const sheet = ensureSheet_(SHEET_NAMES.ABSENSI, ['Tanggal', 'DataJSON']);
  const rows = sheet.getDataRange().getValues();
  const jsonStr = JSON.stringify(dataObj || {});
  let updated = false;
  for (let i = 1; i < rows.length; i++) {
    const tgl = rows[i][0] instanceof Date ? Utilities.formatDate(rows[i][0], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][0]).trim();
    if (tgl === tanggal) {
      sheet.getRange(i + 1, 2).setValue(jsonStr);
      updated = true;
      break;
    }
  }
  if (!updated) sheet.appendRow([tanggal, jsonStr]);
  addLog_(pelaku, 'Simpan Absensi', 'Tanggal ' + tanggal);
  return { success: true };
}

function saveMbgData_(tanggal, dataObj, pelaku) {
  const sheet = ensureSheet_(SHEET_NAMES.MBG, ['Tanggal', 'DataJSON']);
  const rows = sheet.getDataRange().getValues();
  const jsonStr = JSON.stringify(dataObj || {});
  let updated = false;
  for (let i = 1; i < rows.length; i++) {
    const tgl = rows[i][0] instanceof Date ? Utilities.formatDate(rows[i][0], 'Asia/Jakarta', 'yyyy-MM-dd') : String(rows[i][0]).trim();
    if (tgl === tanggal) {
      sheet.getRange(i + 1, 2).setValue(jsonStr);
      updated = true;
      break;
    }
  }
  if (!updated) sheet.appendRow([tanggal, jsonStr]);
  addLog_(pelaku, 'Pendataan MBG', 'Tanggal ' + tanggal);
  return { success: true };
}

function saveTugas_(item, pelaku) {
  const sheet = ensureSheet_(SHEET_NAMES.TUGAS, ['ID', 'Mapel', 'Judul', 'Deskripsi', 'Deadline', 'Status', 'UpdatedBy']);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(item.id)) {
      sheet.getRange(i + 1, 2, 1, 6).setValues([[item.mapel, item.judul, item.deskripsi, item.deadline, item.status, pelaku]]);
      addLog_(pelaku, 'Edit Tugas', item.judul);
      return { success: true };
    }
  }
  sheet.appendRow([item.id, item.mapel, item.judul, item.deskripsi, item.deadline, item.status || 'Aktif', pelaku]);
  addLog_(pelaku, 'Tambah Tugas', item.judul);
  return { success: true };
}

function deleteTugas_(id, pelaku) {
  const sheet = getSS().getSheetByName(SHEET_NAMES.TUGAS);
  if (!sheet) return { success: false };
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      addLog_(pelaku, 'Hapus Tugas', id);
      return { success: true };
    }
  }
  return { success: false };
}

function saveInfo_(item, pelaku) {
  const sheet = ensureSheet_(SHEET_NAMES.INFO, ['ID', 'Kategori', 'Judul', 'Isi', 'Tanggal', 'Pinned']);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(item.id)) {
      sheet.getRange(i + 1, 2, 1, 5).setValues([[item.kategori, item.judul, item.isi, item.tanggal, item.pinned ? 'TRUE' : 'FALSE']]);
      addLog_(pelaku, 'Edit Info', item.judul);
      return { success: true };
    }
  }
  sheet.appendRow([item.id, item.kategori, item.judul, item.isi, item.tanggal, item.pinned ? 'TRUE' : 'FALSE']);
  addLog_(pelaku, 'Tambah Info', item.judul);
  return { success: true };
}

function deleteInfo_(id, pelaku) {
  const sheet = getSS().getSheetByName(SHEET_NAMES.INFO);
  if (!sheet) return { success: false };
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      addLog_(pelaku, 'Hapus Info', id);
      return { success: true };
    }
  }
  return { success: false };
}

function saveKasPeriode_(item, pelaku) {
  const sheet = ensureSheet_(SHEET_NAMES.KAS_PERIODE, ['ID', 'NamaPeriode', 'Nominal', 'PaidNISNJSON']);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(item.id)) {
      sheet.getRange(i + 1, 2, 1, 3).setValues([[item.namaPeriode, item.nominal, JSON.stringify(item.paidIds || [])]]);
      addLog_(pelaku, 'Update Kas Periode', item.namaPeriode);
      return { success: true };
    }
  }
  sheet.appendRow([item.id, item.namaPeriode, item.nominal, JSON.stringify(item.paidIds || [])]);
  addLog_(pelaku, 'Tambah Kas Periode', item.namaPeriode);
  return { success: true };
}

function resetKasData_(pelaku) {
  const kpSheet = getSS().getSheetByName(SHEET_NAMES.KAS_PERIODE);
  if (kpSheet && kpSheet.getLastRow() > 1) {
    kpSheet.deleteRows(2, kpSheet.getLastRow() - 1);
  }
  const ktSheet = getSS().getSheetByName(SHEET_NAMES.KAS_TRANSAKSI);
  if (ktSheet && ktSheet.getLastRow() > 1) {
    ktSheet.deleteRows(2, ktSheet.getLastRow() - 1);
  }
  addLog_(pelaku, 'Reset Kas', 'Seluruh data kas direset');
  return { success: true };
}

function saveKasTransaksi_(item, pelaku) {
  const sheet = ensureSheet_(SHEET_NAMES.KAS_TRANSAKSI, ['ID', 'Tanggal', 'Tipe', 'Keterangan', 'Nominal']);
  sheet.appendRow([item.id, item.tanggal, item.tipe, item.keterangan, item.nominal]);
  addLog_(pelaku, 'Transaksi Kas', item.tipe + ': ' + item.keterangan);
  return { success: true };
}

function addKenangan_(item) {
  const sheet = ensureSheet_(SHEET_NAMES.KENANGAN, ['ID', 'NamaPengirim', 'Caption', 'ImageData', 'Timestamp']);
  sheet.appendRow([item.id, item.namaPengirim, item.caption, item.imageData, item.timestamp]);
  addLog_(item.namaPengirim, 'Posting Foto Kenangan', item.caption);
  return { success: true };
}

function deleteKenangan_(id, pelaku) {
  const sheet = getSS().getSheetByName(SHEET_NAMES.KENANGAN);
  if (!sheet) return { success: false };
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      addLog_(pelaku, 'Hapus Foto Kenangan', id);
      return { success: true };
    }
  }
  return { success: false };
}

function addMenfess_(item) {
  const sheet = ensureSheet_(SHEET_NAMES.MENFESS, ['ID', 'Untuk', 'Pesan', 'Timestamp']);
  sheet.appendRow([item.id, item.untuk, item.pesan, item.timestamp]);
  return { success: true };
}

function deleteMenfess_(id, pelaku) {
  const sheet = getSS().getSheetByName(SHEET_NAMES.MENFESS);
  if (!sheet) return { success: false };
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      addLog_(pelaku, 'Hapus Menfess', id);
      return { success: true };
    }
  }
  return { success: false };
}
// =====================================================================
// TAMPILAN HALAMAN DEPAN (teks & logo, hanya Ketua Kelas yang bisa ubah)
// =====================================================================
const SHEET_TAMPILAN = 'Tampilan';
const BATAS_TEKS = {
  brandTitle: 60, brandSub: 80, heroBadge: 80, heroTitle: 60,
  heroHighlight: 30, heroDesc: 300, favIntro: 250, favTitle: 60
};
const MAKS_LOGO = 45000; // batas isi 1 sel Spreadsheet = 50.000 karakter

function bacaTampilan_() {
  const sheet = getSS().getSheetByName(SHEET_TAMPILAN);
  const hasil = { teks: {}, logo: '', latar: bacaLatarMeta_() };
  if (!sheet || sheet.getLastRow() < 2) return hasil;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(r => {
    if (r[0] === 'teks') {
      try { hasil.teks = JSON.parse(r[1]); } catch (e) {}
    }
    if (r[0] === 'logo') hasil.logo = String(r[1] || '');
  });
  return hasil;
}

function saveTampilanGAS(token, input) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!ketuaAtauGuru_(akun)) {
      return { success: false, message: 'Hanya Ketua Kelas yang bisa mengubah tampilan.' };
    }
    input = input || {};
    const teks = {};
    Object.keys(BATAS_TEKS).forEach(k => {
      teks[k] = teks_(input.teks && input.teks[k], BATAS_TEKS[k]);
    });
    const logo = String(input.logo || '');
    if (logo && (logo.length > MAKS_LOGO || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/]+=*$/.test(logo))) {
      return { success: false, message: 'Gambar logo tidak valid atau terlalu besar.' };
    }
    const sheet = ensureSheet_(SHEET_TAMPILAN, ['Kunci', 'Isi']);
    sheet.getRange(2, 1, 2, 2).setValues([['teks', JSON.stringify(teks)], ['logo', logo]]);
    naikVersi_('tampilan');
    addLog_(akun.nama, 'Ubah Tampilan', 'Teks / logo halaman depan');
    return { success: true, tampilan: bacaTampilan_() };
  });
}

// =====================================================================
// LATAR BELAKANG FOTO: 3 foto berputar di seluruh halaman, hanya Ketua Kelas yang mengatur
// Sheet "Latar": baris 2 = pengaturan (JSON), baris 3-5 = foto 1-3
// Kolom: Kunci | Isi | P1 | P2 | P3 | P4  (foto dipotong per 45.000 karakter di kolom P1-P4)
// =====================================================================
const SHEET_LATAR = 'Latar';
const HEADER_LATAR = ['Kunci', 'Isi', 'P1', 'P2', 'P3', 'P4'];
const LATAR_JUMLAH = 3;
const LATAR_POTONG = 45000;      // batas isi 1 sel Spreadsheet = 50.000 karakter
const LATAR_KOLOM = 4;
const LATAR_MAKS_FOTO = 140000;  // 4 sel x 45.000 > 140.000, jadi pasti muat
const LATAR_KUNCI = ['pengaturan', 'foto1', 'foto2', 'foto3', 'video'];

function batasAngka_(n, min, max, cadangan) {
  n = Number(n);
  if (!isFinite(n)) return cadangan;
  return Math.max(min, Math.min(max, Math.round(n)));
}

// Pastikan sheet & baris-barisnya ada (baris 2-5 selalu dipakai tetap)
function siapkanLatar_() {
  const sheet = ensureSheet_(SHEET_LATAR, HEADER_LATAR);
  if (sheet.getMaxColumns() < HEADER_LATAR.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), HEADER_LATAR.length - sheet.getMaxColumns());
  }
  const kolomA = sheet.getRange(2, 1, LATAR_KUNCI.length, 1);
  const ada = kolomA.getValues().map(r => String(r[0] || ''));
  if (LATAR_KUNCI.some((k, i) => ada[i] !== k)) kolomA.setValues(LATAR_KUNCI.map(k => [k]));
  return sheet;
}

// Warna latar belakang (polos / gradien) pilihan Ketua Kelas
function warnaLatarBersih_(w) {
  w = w || {};
  const hx = (v, d) => /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v).toLowerCase() : d;
  const c1 = hx(w.c1, '#ffffff');
  const arah = [0, 45, 90, 135, 180, 225, 270, 315].indexOf(Number(w.arah)) > -1 ? Number(w.arah) : 180;
  return { mode: w.mode === 'gradien' ? 'gradien' : 'polos', c1: c1, c2: hx(w.c2, c1), arah: arah };
}

function latarPengaturanBersih_(p) {
  p = p || {};
  return {
    aktif: p.aktif === true,
    opacity: batasAngka_(p.opacity, 20, 90, 65),   // seberapa jelas foto terlihat (%)
    detik: batasAngka_(p.detik, 4, 60, 8),         // lama tiap foto tampil
    versi: Number(p.versi) || 0,
    warna: warnaLatarBersih_(p.warna)
  };
}

// Ringan: hanya membaca kolom A-B (tanpa isi foto). Ikut dikirim bersama data publik.
function bacaLatarMeta_() {
  const hasil = { aktif: false, opacity: 65, detik: 8, versi: 0, jumlah: 0, warna: warnaLatarBersih_(null), video: null };
  const sheet = getSS().getSheetByName(SHEET_LATAR);
  if (!sheet || sheet.getLastRow() < 2) return hasil;
  const baris = sheet.getRange(2, 1, Math.min(LATAR_KUNCI.length, sheet.getLastRow() - 1), 2).getValues();
  baris.forEach(r => {
    if (r[0] === 'pengaturan') {
      try { Object.assign(hasil, latarPengaturanBersih_(JSON.parse(String(r[1] || '{}')))); } catch (e) {}
    } else if (/^foto[1-3]$/.test(String(r[0])) && String(r[1] || '') === 'ada') {
      hasil.jumlah++;
    } else if (r[0] === 'video') {
      try {
        const v = JSON.parse(String(r[1] || '{}'));
        if (v && /^[A-Za-z0-9_-]{10,80}$/.test(String(v.id || ''))) hasil.video = { id: String(v.id), versi: Number(v.versi) || 0 };
      } catch (e) {}
    }
  });
  return hasil;
}

function bacaLatarFoto_() {
  const fotos = ['', '', ''];
  const sheet = getSS().getSheetByName(SHEET_LATAR);
  if (!sheet || sheet.getLastRow() < 3) return fotos;
  const n = Math.min(LATAR_JUMLAH, sheet.getLastRow() - 2);
  sheet.getRange(3, 3, n, LATAR_KOLOM).getValues().forEach((r, i) => {
    fotos[i] = r.map(x => String(x || '')).join('');
  });
  return fotos;
}

// Publik & murah: dipakai browser untuk mengecek apakah latar berubah
function getLatarMetaGAS() {
  try { return { success: true, latar: bacaLatarMeta_() }; }
  catch (e) { return { success: false, message: 'Gagal memeriksa latar.' }; }
}

// Foto hanya dikirim kalau latar sedang aktif. Ketua Kelas selalu mendapat semuanya (untuk diatur).
function getLatarGAS(token) {
  try {
    const meta = bacaLatarMeta_();
    const akun = token ? akunDariToken_(token) : null;
    const ketua = ketuaAtauGuru_(akun);
    if (!meta.aktif && !ketua) return { success: true, meta: meta, fotos: ['', '', ''] };
    return { success: true, meta: meta, fotos: bacaLatarFoto_() };
  } catch (e) {
    return { success: false, message: 'Gagal memuat latar belakang.' };
  }
}

function cekKetuaLatar_(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { galat: { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' } };
  if (!ketuaAtauGuru_(akun)) return { galat: { success: false, message: 'Hanya Ketua Kelas yang bisa mengatur latar belakang.' } };
  return { akun: akun };
}

function saveLatarGAS(token, input) {
  return denganKunci_(() => {
    const cek = cekKetuaLatar_(token);
    if (cek.galat) return cek.galat;
    input = input || {};
    const sheet = siapkanLatar_();
    const lama = bacaLatarMeta_();
    const p = latarPengaturanBersih_({
      aktif: input.aktif === true, opacity: input.opacity, detik: input.detik,
      warna: input.warna !== undefined ? input.warna : lama.warna   // warna tetap kalau tidak dikirim
    });
    p.versi = Date.now();
    sheet.getRange(2, 2).setValue(JSON.stringify(p));
    naikVersi_('tampilan');
    addLog_(cek.akun.nama, 'Ubah Latar', input.warna !== undefined ? 'Warna latar belakang diubah' : (p.aktif ? 'Latar foto diaktifkan' : 'Latar foto dimatikan'));
    return { success: true, meta: bacaLatarMeta_() };
  });
}

// slot 1-3; data '' = hapus foto; data = JPEG (data URL) = ganti foto
// ---- Video latar (admin, maks 24 MB): disimpan di Google Drive, diunggah per potongan (resumable upload) ----
const VIDEO_MAKS = 24 * 1024 * 1024;
const VIDEO_POTONG = 6 * 262144;   // 1,5 MB; potongan non-akhir wajib kelipatan 256 KB
const VIDEO_TIPE = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

function cekAdminVideo_(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { galat: { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' } };
  if (!adalahAdmin_(akun)) return { galat: { success: false, message: 'Hanya admin yang bisa mengatur video latar.' } };
  return { akun: akun };
}

function videoMulaiGAS(token, tipe, ukuran) {
  const cek = cekAdminVideo_(token);
  if (cek.galat) return cek.galat;
  ukuran = Number(ukuran); tipe = String(tipe || '');
  if (!VIDEO_TIPE[tipe]) return { success: false, message: 'Format video harus MP4 atau WebM.' };
  if (!(ukuran > 0) || ukuran > VIDEO_MAKS) return { success: false, message: 'Ukuran video maksimal 24 MB.' };
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': tipe, 'X-Upload-Content-Length': String(ukuran) },
    payload: JSON.stringify({ name: 'deua-latar-' + Date.now() + '.' + VIDEO_TIPE[tipe] })
  });
  const h = res.getAllHeaders();
  const lokasi = h.Location || h.location;
  if (res.getResponseCode() !== 200 || !lokasi) return { success: false, message: 'Drive menolak unggahan (' + res.getResponseCode() + ').' };
  CacheService.getScriptCache().put('vid_' + cek.akun.absen, JSON.stringify({ url: String(lokasi), ukuran: ukuran, tipe: tipe, kirim: 0 }), 21600);
  return { success: true, potong: VIDEO_POTONG };
}

function videoPotongGAS(token, awal, b64) {
  const cek = cekAdminVideo_(token);
  if (cek.galat) return cek.galat;
  const cache = CacheService.getScriptCache();
  let st = null;
  try { st = JSON.parse(cache.get('vid_' + cek.akun.absen) || 'null'); } catch (e) {}
  if (!st) return { success: false, message: 'Sesi unggah habis. Mulai lagi.' };
  awal = Number(awal);
  if (awal !== st.kirim) return { success: false, message: 'Urutan potongan salah. Mulai lagi.' };
  const bytes = Utilities.base64Decode(String(b64 || ''));
  const akhir = awal + bytes.length;
  if (!bytes.length || akhir > st.ukuran || (akhir < st.ukuran && bytes.length % 262144 !== 0)) return { success: false, message: 'Potongan tidak valid.' };
  const res = UrlFetchApp.fetch(st.url, {
    method: 'put', contentType: st.tipe, muteHttpExceptions: true, payload: bytes,
    headers: { 'Content-Range': 'bytes ' + awal + '-' + (akhir - 1) + '/' + st.ukuran }
  });
  const kode = res.getResponseCode();
  if (kode === 308) {
    st.kirim = akhir;
    cache.put('vid_' + cek.akun.absen, JSON.stringify(st), 21600);
    return { success: true, selesai: false, kirim: akhir };
  }
  if (kode !== 200 && kode !== 201) return { success: false, message: 'Unggah ke Drive gagal (' + kode + ').' };
  let id = '';
  try { id = String(JSON.parse(res.getContentText()).id || ''); } catch (e) {}
  if (!id) return { success: false, message: 'Drive tidak mengembalikan berkas.' };
  cache.remove('vid_' + cek.akun.absen);
  return denganKunci_(() => {
    DriveApp.getFileById(id).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const lama = bacaLatarMeta_().video;
    const sheet = siapkanLatar_();
    sheet.getRange(6, 2).setNumberFormat('@').setValue(JSON.stringify({ id: id, versi: Date.now() }));
    if (lama && lama.id !== id) { try { DriveApp.getFileById(lama.id).setTrashed(true); } catch (e) {} }
    const p = latarPengaturanBersih_(bacaLatarMeta_());
    p.versi = Date.now();
    sheet.getRange(2, 2).setValue(JSON.stringify(p));
    naikVersi_('tampilan');
    addLog_(cek.akun.nama, 'Ubah Latar', 'Mengunggah video latar');
    return { success: true, selesai: true, meta: bacaLatarMeta_() };
  });
}

function videoHapusGAS(token) {
  const cek = cekAdminVideo_(token);
  if (cek.galat) return cek.galat;
  return denganKunci_(() => {
    const lama = bacaLatarMeta_().video;
    const sheet = siapkanLatar_();
    sheet.getRange(6, 2).setValue('');
    if (lama) { try { DriveApp.getFileById(lama.id).setTrashed(true); } catch (e) {} }
    const p = latarPengaturanBersih_(bacaLatarMeta_());
    p.versi = Date.now();
    sheet.getRange(2, 2).setValue(JSON.stringify(p));
    naikVersi_('tampilan');
    addLog_(cek.akun.nama, 'Ubah Latar', 'Menghapus video latar');
    return { success: true, meta: bacaLatarMeta_() };
  });
}

function saveLatarFotoGAS(token, slot, data) {
  return denganKunci_(() => {
    const cek = cekKetuaLatar_(token);
    if (cek.galat) return cek.galat;
    slot = Number(slot);
    if (!(slot >= 1 && slot <= LATAR_JUMLAH) || slot !== Math.floor(slot)) return { success: false, message: 'Nomor foto tidak valid.' };
    data = String(data || '');
    if (data && (data.length > LATAR_MAKS_FOTO || !/^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/.test(data))) {
      return { success: false, message: 'Foto tidak valid atau terlalu besar.' };
    }
    const sheet = siapkanLatar_();
    const potongan = [];
    for (let i = 0; i < LATAR_KOLOM; i++) potongan.push(data.slice(i * LATAR_POTONG, (i + 1) * LATAR_POTONG));
    const rentang = sheet.getRange(2 + slot, 2, 1, 1 + LATAR_KOLOM);
    rentang.setNumberFormat('@');   // semua teks, supaya potongan base64 tidak dibaca sebagai angka
    rentang.setValues([[data ? 'ada' : ''].concat(potongan)]);

    const lama = bacaLatarMeta_();
    const p = latarPengaturanBersih_(lama);
    p.versi = Date.now();
    sheet.getRange(2, 2).setValue(JSON.stringify(p));
    naikVersi_('tampilan');
    addLog_(cek.akun.nama, 'Ubah Latar', (data ? 'Mengunggah' : 'Menghapus') + ' foto latar ' + slot);
    return { success: true, meta: bacaLatarMeta_() };
  });
}

// =====================================================================
// STRUKTUR KELAS (editorial poster): semua bisa melihat, HANYA Ketua Kelas yang bisa mengubah
// Kolom: ID | DataJSON | Foto1 | Foto2 | Foto3 | Foto4 (foto dipotong per 45.000 karakter)
// Baris khusus ID '_susunan' = daftar anggota (urutan + level) dan 5 kementerian
// =====================================================================
const SHEET_TIM = 'Struktur_Tim';
const TIM_ID_SUSUNAN = '_susunan';
const TIM_ID_TEKS = '_teks'; // judul & teks bagian
const TIM_TEKS_KUNCI = ['judul', 'sub', 'h_wali', 'h_inti', 'h_adm', 'h_kem', 'h_us', 'kemLabel', 'kosong', 'chip', 'ribbon', 'jMotto', 'jTugas', 'jTugasKem']; // sama dengan SK_TEKS di Index.html
const TIM_BENTUK = ['burst', 'spark', 'plus', 'ring', 'arc', 'semi', 'tri', 'flower', 'arrows', 'dots', 'blob', 'wave']; // sama dengan TIM_SHAPES di Index.html
const TIM_MAKS_ELEMEN = 16;
const TIM_LEVEL = ['wali', 'ketua', 'wakil', 'sekretaris', 'bendahara', 'kementerian'];
const TIM_KEMENTERIAN = ['keagamaan', 'keamanan', 'kebersihan', 'kesehatan', 'kreatif'];
const TIM_MAKS_ANGGOTA = 30;
const TIM_MAKS_FOTO = 150000;
const TIM_POTONG = 45000;
const TIM_KOLOM_FOTO = 4;

// Sama persis dengan timSusunanBawaan() di Index.html
function susunanBawaanTim_() {
  const anggota = ['wali', 'ketua', 'wakil', 'sekretaris_1', 'sekretaris_2', 'bendahara_1', 'bendahara_2']
    .map(id => ({ id: id, lv: id.split('_')[0], kem: '' }));
  TIM_KEMENTERIAN.forEach(k => {
    [1, 2].forEach(n => anggota.push({ id: k + '_' + n, lv: 'kementerian', kem: k }));
  });
  return {
    kem: TIM_KEMENTERIAN.map(k => ({ id: k, nama: k.charAt(0).toUpperCase() + k.slice(1), tugas: '' })),
    anggota: anggota
  };
}

function bacaTim_() {
  const sheet = getSS().getSheetByName(SHEET_TIM);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2 + TIM_KOLOM_FOTO).getValues();
  const list = [];
  rows.forEach(r => {
    try {
      const d = JSON.parse(r[1]);
      d.id = String(r[0]);
      d.foto = r.slice(2, 2 + TIM_KOLOM_FOTO).map(x => String(x || '')).join('');
      list.push(d);
    } catch (e) {}
  });
  return list;
}

function getTimPublik() {
  try {
    return { success: true, tim: bacaTim_() };
  } catch (e) {
    return { success: false, message: 'Gagal memuat struktur kelas.' };
  }
}

function warnaTim_(c) {
  return /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c) : ''; // kosong = ikuti warna tema
}

function angkaTim_(n, min, max, cadangan) {
  n = Number(n);
  if (!isFinite(n)) return cadangan;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function idTimValid_(id) {
  return /^(us|m_[a-z0-9]{4,20}|(wali|ketua|wakil)(_\d)?|(sekretaris|bendahara|keagamaan|keamanan|kebersihan|kesehatan|kreatif)_\d)$/.test(id);
}

// Panggil hanya dari dalam denganKunci_
// Hanya akun Ketua Kelas. Hak akses tambahan (editor, full_admin, dll.) TIDAK berlaku di sini.
function cekEditorTim_(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { galat: { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' } };
  if (!ketuaAtauGuru_(akun)) {
    return { galat: { success: false, message: 'Hanya Ketua Kelas yang bisa mengubah struktur kelas.' } };
  }
  return { akun: akun };
}

// elemen dekorasi kartu: hanya bentuk yang dikenal, warna #rrggbb, angka dalam batas
function elemenTim_(daftar) {
  return daftar.slice(0, TIM_MAKS_ELEMEN)
    .filter(e => e && TIM_BENTUK.indexOf(e.s) > -1)
    .map(e => ({
      s: e.s,
      c: warnaTim_(e.c),
      x: angkaTim_(e.x, 0, 100, 50),
      y: angkaTim_(e.y, 0, 100, 50),
      z: angkaTim_(e.z, 4, 40, 10),
      r: angkaTim_(e.r, -180, 180, 0)
    }));
}

function sheetTim_() {
  return ensureSheet_(SHEET_TIM, ['ID', 'DataJSON', 'Foto1', 'Foto2', 'Foto3', 'Foto4']);
}

function barisTim_(sheet, id) {
  if (sheet.getLastRow() < 2) return 0;
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}

function tulisBarisTim_(sheet, baris, id, data, potongan) {
  const isi = [[id, JSON.stringify(data)].concat(potongan)];
  const target = baris || sheet.getLastRow() + 1;
  pastikanUkuran_(sheet, target, 2 + TIM_KOLOM_FOTO);
  const rentang = sheet.getRange(target, 1, 1, 2 + TIM_KOLOM_FOTO);
  rentang.setNumberFormat('@'); // potongan base64 selalu disimpan sebagai teks
  rentang.setValues(isi);
}

function bacaSusunanTim_(sheet) {
  const baris = barisTim_(sheet, TIM_ID_SUSUNAN);
  if (baris) {
    try {
      const s = JSON.parse(sheet.getRange(baris, 2).getValue());
      if (s && Array.isArray(s.anggota) && Array.isArray(s.kem)) return s;
    } catch (e) {}
  }
  return susunanBawaanTim_();
}

function tulisSusunanTim_(sheet, susunan) {
  tulisBarisTim_(sheet, barisTim_(sheet, TIM_ID_SUSUNAN), TIM_ID_SUSUNAN, susunan, ['', '', '', '']);
}

function selesaiTim_(akun, aksi, detail) {
  naikVersi_('tim');
  addLog_(akun.nama, aksi, detail);
  return { success: true, tim: bacaTim_() };
}

// data === null => isi kartu kembali ke bawaan (hapus baris)
// foto: null/undefined = tidak diubah, '' = hapus foto, 'data:image/...' = ganti foto
// posisi (opsional): { lv, kem } = level kartu; ID baru akan ditambahkan sebagai anggota
function saveTimGAS(token, slotId, data, foto, posisi) {
  return denganKunci_(() => {
    const cek = cekEditorTim_(token);
    if (cek.galat) return cek.galat;
    slotId = String(slotId || '');
    if (!idTimValid_(slotId)) return { success: false, message: 'Kartu tidak dikenal.' };

    const sheet = sheetTim_();
    const susunan = bacaSusunanTim_(sheet);
    const urut = susunan.anggota.map(a => a.id).indexOf(slotId);

    if (data === null) {
      const lamaBaris = barisTim_(sheet, slotId);
      if (lamaBaris) sheet.deleteRow(lamaBaris);
      return selesaiTim_(cek.akun, 'Reset Struktur Kelas', slotId);
    }
    if (!data || typeof data !== 'object') return { success: false, message: 'Data tidak valid.' };
    if (typeof foto === 'string' && foto &&
        (foto.length > TIM_MAKS_FOTO || !/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+\/]+=*$/.test(foto))) {
      return { success: false, message: 'Foto tidak valid atau terlalu besar.' };
    }

    let susunanBerubah = false;
    if (slotId === 'us') {
      // kartu "US • KITA" berdiri sendiri, tidak masuk daftar anggota
    } else if (posisi && typeof posisi === 'object') {
      if (TIM_LEVEL.indexOf(posisi.lv) < 0) return { success: false, message: 'Level tidak dikenal.' };
      const kem = posisi.lv === 'kementerian' ? String(posisi.kem || '') : '';
      if (posisi.lv === 'kementerian' && TIM_KEMENTERIAN.indexOf(kem) < 0) return { success: false, message: 'Pilih kementeriannya.' };
      const entri = { id: slotId, lv: posisi.lv, kem: kem };
      if (urut < 0) {
        if (!posisi.baru) return { success: false, message: 'Anggota ini sudah dihapus pengurus lain.', tim: bacaTim_() };
        if (susunan.anggota.length >= TIM_MAKS_ANGGOTA) return { success: false, message: 'Anggota struktur sudah maksimal (' + TIM_MAKS_ANGGOTA + ').' };
        susunan.anggota.push(entri);
        susunanBerubah = true;
      } else if (susunan.anggota[urut].lv !== entri.lv || susunan.anggota[urut].kem !== entri.kem) {
        susunan.anggota.splice(urut, 1);
        susunan.anggota.push(entri); // pindah level: masuk di urutan paling akhir
        susunanBerubah = true;
      }
    } else if (urut < 0) {
      return { success: false, message: 'Kartu tidak dikenal.' };
    }

    const bersih = {
      v: 2,
      nama: teks_(data.nama, 60),
      label: teks_(data.label, 60),
      wm: teks_(data.wm, 24),
      badge: teks_(data.badge, 30),
      ex: teks_(data.ex, 90),
      ig: /^[A-Za-z0-9._]{1,30}$/.test(String(data.ig || '')) ? String(data.ig) : '',
      motto: teks_(data.motto, 90),
      tugas: teks_(data.tugas, 300),
      c1: warnaTim_(data.c1),
      c2: warnaTim_(data.c2),
      fx: angkaTim_(data.fx, -100, 100, 0),   // geser foto kiri/kanan (% lebar kartu)
      fy: angkaTim_(data.fy, -100, 100, 0),   // geser foto atas/bawah (% tinggi foto)
      fs: angkaTim_(data.fs, 30, 250, 100),   // ukuran foto (%)
      fr: angkaTim_(data.fr, -180, 180, 0)    // putaran foto (derajat)
    };
    // kalau tidak dikirim, kartu memakai ikon & elemen bawaan
    if (typeof data.icon === 'string') bersih.icon = teks_(data.icon, 8);
    if (Array.isArray(data.elements)) bersih.elements = elemenTim_(data.elements);

    // foto lama dipertahankan kalau tidak diganti
    const baris = barisTim_(sheet, slotId);
    let potongan = ['', '', '', ''];
    if (baris) potongan = sheet.getRange(baris, 3, 1, TIM_KOLOM_FOTO).getValues()[0].map(x => String(x || ''));
    if (foto === '') {
      potongan = ['', '', '', ''];
    } else if (typeof foto === 'string' && foto) {
      potongan = [];
      for (let i = 0; i < TIM_KOLOM_FOTO; i++) potongan.push(foto.slice(i * TIM_POTONG, (i + 1) * TIM_POTONG));
    }

    tulisBarisTim_(sheet, baris, slotId, bersih, potongan);
    if (susunanBerubah) tulisSusunanTim_(sheet, susunan);
    return selesaiTim_(cek.akun, 'Ubah Struktur Kelas', (bersih.nama || slotId));
  });
}

// arah: -1 = naik/kiri, 1 = turun/kanan (hanya di dalam level atau kementerian yang sama)
function geserAnggotaTimGAS(token, id, arah) {
  return denganKunci_(() => {
    const cek = cekEditorTim_(token);
    if (cek.galat) return cek.galat;
    const sheet = sheetTim_();
    const susunan = bacaSusunanTim_(sheet);
    const daftar = susunan.anggota;
    const i = daftar.map(a => a.id).indexOf(String(id || ''));
    if (i < 0) return { success: false, message: 'Anggota tidak ditemukan.' };
    const langkah = Number(arah) < 0 ? -1 : 1;
    let j = i + langkah;
    while (j >= 0 && j < daftar.length && !(daftar[j].lv === daftar[i].lv && daftar[j].kem === daftar[i].kem)) j += langkah;
    if (j < 0 || j >= daftar.length) return { success: true, tim: bacaTim_() };
    const tukar = daftar[i];
    daftar[i] = daftar[j];
    daftar[j] = tukar;
    tulisSusunanTim_(sheet, susunan);
    return selesaiTim_(cek.akun, 'Urutkan Struktur Kelas', tukar.id);
  });
}

function hapusAnggotaTimGAS(token, id) {
  return denganKunci_(() => {
    const cek = cekEditorTim_(token);
    if (cek.galat) return cek.galat;
    id = String(id || '');
    const sheet = sheetTim_();
    const susunan = bacaSusunanTim_(sheet);
    const sisa = susunan.anggota.filter(a => a.id !== id);
    if (sisa.length === susunan.anggota.length) return { success: false, message: 'Anggota tidak ditemukan.' };
    susunan.anggota = sisa;
    tulisSusunanTim_(sheet, susunan);
    const baris = barisTim_(sheet, id);
    if (baris) sheet.deleteRow(baris);
    return selesaiTim_(cek.akun, 'Hapus Anggota Struktur', id);
  });
}

// isi = { kunci: teks }. Kosong = teks bawaan, '-' = disembunyikan
function saveTeksTimGAS(token, isi) {
  return denganKunci_(() => {
    const cek = cekEditorTim_(token);
    if (cek.galat) return cek.galat;
    if (!isi || typeof isi !== 'object') return { success: false, message: 'Data tidak valid.' };
    const bersih = {};
    TIM_TEKS_KUNCI.forEach(k => {
      const t = teks_(isi[k], 120);
      if (t) bersih[k] = t;
    });
    const sheet = sheetTim_();
    tulisBarisTim_(sheet, barisTim_(sheet, TIM_ID_TEKS), TIM_ID_TEKS, bersih, ['', '', '', '']);
    return selesaiTim_(cek.akun, 'Ubah Teks Struktur Kelas', 'Judul & teks bagian diperbarui');
  });
}

// daftar = [{ id, nama, tugas }] untuk 5 kementerian
function saveKementerianTimGAS(token, daftar) {
  return denganKunci_(() => {
    const cek = cekEditorTim_(token);
    if (cek.galat) return cek.galat;
    const masuk = {};
    (Array.isArray(daftar) ? daftar : []).forEach(k => { if (k) masuk[k.id] = k; });
    const sheet = sheetTim_();
    const susunan = bacaSusunanTim_(sheet);
    const bawaan = susunanBawaanTim_().kem;
    susunan.kem = bawaan.map(b => {
      const lama = susunan.kem.filter(x => x.id === b.id)[0] || b;
      const k = masuk[b.id];
      return k ? { id: b.id, nama: teks_(k.nama, 30) || b.nama, tugas: teks_(k.tugas, 300) } : lama;
    });
    tulisSusunanTim_(sheet, susunan);
    return selesaiTim_(cek.akun, 'Ubah Kementerian', '5 kementerian diperbarui');
  });
}

// =====================================================================
// GALERI KENANGAN: semua bisa melihat, upload wajib login
// =====================================================================
const SHEET_GALERI = 'Galeri_Kenangan';
const KATEGORI_GALERI = ['Kegiatan Kelas', 'Lomba & Event', 'Karya DKV', 'Candid & Random'];
const MAKS_FOTO = 48000;   // batas isi 1 sel Spreadsheet = 50.000 karakter
const MAKS_TAMPIL = 30;    // foto terbaru yang dikirim ke halaman

// Foto HD disimpan di sheet terpisah supaya daftar galeri tetap ringan.
// Tidak memakai Drive / layanan luar: cukup izin Spreadsheet yang sudah dipakai aplikasi.
const SHEET_GALERI_HD = 'Galeri_HD';
const HD_MAKS = 1500000;   // panjang maksimal data foto HD (sekitar 1,1 MB)
const HD_POTONG = 45000;   // 1 sel Spreadsheet maksimal 50.000 karakter

function simpanFotoHd_(id, data) {
  const sheet = ensureSheet_(SHEET_GALERI_HD, ['ID', 'Foto HD (potongan)']);
  const baris = [id];
  // awalan '~' supaya potongan yang dimulai '+' atau '=' tidak dianggap rumus
  for (let i = 0; i < data.length; i += HD_POTONG) baris.push('~' + data.slice(i, i + HD_POTONG));
  const kurang = baris.length - sheet.getMaxColumns();
  if (kurang > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), kurang);
  const target = sheet.getLastRow() + 1;
  pastikanUkuran_(sheet, target, baris.length);
  sheet.getRange(target, 1, 1, baris.length).setValues([baris]);
}

function cariBarisHd_(sheet, id) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

// Galeri bisa dilihat publik, jadi versi HD-nya juga tanpa login
function getFotoHdGAS(id) {
  try {
    const sheet = getSS().getSheetByName(SHEET_GALERI_HD);
    const baris = cariBarisHd_(sheet, id);
    if (!baris) return { success: false, message: 'Versi HD tidak ditemukan.' };
    const data = sheet.getRange(baris, 2, 1, sheet.getMaxColumns() - 1).getValues()[0]
      .map(x => String(x || '')).filter(x => x.charAt(0) === '~').map(x => x.slice(1)).join('');
    return { success: true, data: data };
  } catch (e) {
    return { success: false, message: 'Gagal memuat foto HD.' };
  }
}

function bacaGaleri_() {
  const sheet = getSS().getSheetByName(SHEET_GALERI);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const jumlah = Math.min(sheet.getLastRow() - 1, MAKS_TAMPIL);
  const list = [];
  sheet.getRange(sheet.getLastRow() - jumlah + 1, 1, jumlah, 3).getValues().forEach(r => {
    try {
      const item = JSON.parse(r[1]);
      item.imageUrl = String(r[2]);
      list.push(item);
    } catch (e) {}
  });
  return list.reverse();
}

function addMemoryGAS(token, input) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (akun.tamu) return { success: false, message: 'Akun Non-Siswa / Tamu hanya bisa melihat.' };
    input = input || {};
    const judul = teks_(input.title, 100);
    const cerita = teks_(input.caption, 500);
    const foto = String(input.imageUrl || '').trim();
    if (!judul || !cerita) return { success: false, message: 'Judul dan cerita wajib diisi.' };
    const fotoFile = /^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/.test(foto);
    const fotoLink = /^https:\/\/[^\s"'<>]+$/i.test(foto);
    if ((!fotoFile && !fotoLink) || foto.length > MAKS_FOTO) {
      return { success: false, message: 'Foto tidak valid. Pilih file lain atau pakai link https://' };
    }
    const hd = fotoFile ? String(input.imageHd || '') : '';
    if (hd && (hd.length > HD_MAKS || !/^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/.test(hd))) {
      return { success: false, message: 'Foto HD tidak valid atau terlalu besar.' };
    }
    const item = {
      id: 'mem_' + Utilities.getUuid(),
      title: judul,
      category: KATEGORI_GALERI.indexOf(input.category) > -1 ? input.category : KATEGORI_GALERI[0],
      date: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd'),
      caption: cerita,
      author: akun.nama,
      authorAbsen: akun.absen
    };
    if (hd) {
      simpanFotoHd_(item.id, hd); // HD ditulis dulu: kalau gagal, galeri tidak berisi data setengah jadi
      item.hd = true;
    }
    ensureSheet_(SHEET_GALERI, ['ID', 'DataJSON', 'Foto']).appendRow([item.id, JSON.stringify(item), foto]);
    addLog_(akun.nama, 'Upload Foto Kenangan', judul);
    SpreadsheetApp.flush();
    naikVersi_('memories');
    return { success: true, memories: bacaGaleri_() };
  });
}

function deleteMemoryGAS(token, id) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    const sheet = getSS().getSheetByName(SHEET_GALERI);
    const rows = sheet ? sheet.getDataRange().getValues() : [];
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(id)) continue;
      if (JSON.parse(rows[i][1]).authorAbsen !== akun.absen && !ketuaAtauGuru_(akun)) {
        return { success: false, message: 'Kamu tidak bisa menghapus foto ini.' };
      }
      sheet.deleteRow(i + 1);
      const sheetHd = getSS().getSheetByName(SHEET_GALERI_HD);
      const barisHd = cariBarisHd_(sheetHd, id);
      if (barisHd) sheetHd.deleteRow(barisHd);
      addLog_(akun.nama, 'Hapus Foto Kenangan', String(id));
      SpreadsheetApp.flush();
      naikVersi_('memories');
      return { success: true, memories: bacaGaleri_() };
    }
    return { success: false, message: 'Foto tidak ditemukan.' };
  });
}

// =====================================================================
// PENYIMPANAN DATA KELAS (tugas, absensi, kas, dll) — dipanggil auto-save di Index.html
// Semua data disimpan di sheet "Data_Kelas" (dipecah per 40.000 karakter agar tidak
// melewati batas 50.000 karakter per sel). Setiap kunci punya nomor versi.
// =====================================================================
const SHEET_DATA = 'Data_Kelas';
const BAGIAN_MAKS = 40000;
const KUNCI_SYNC = ['tasks', 'announcements', 'attendance', 'mbgTracking', 'mbgPorsi', 'piketSchedule', 'jadwalPelajaran',
  'kasPeriods', 'kasTransactions', 'groupSets', 'subjectCoordinators', 'classStructure', 'permissions', 'jamkos'];
const KUNCI_TANGGAL = ['attendance', 'mbgTracking', 'mbgPorsi', 'jamkos'];
const IZIN_KUNCI = {
  tasks: ['editor'], announcements: ['editor'], piketSchedule: ['editor'], jadwalPelajaran: ['editor'],
  attendance: ['pengurus'], mbgTracking: ['mbg'], mbgPorsi: ['mbg'],
  kasPeriods: ['pengurus'], kasTransactions: ['pengurus'],
  groupSets: ['koord', 'editor'], subjectCoordinators: ['koord', 'pengurus'],
  classStructure: ['pengurus'], permissions: ['full_admin'], jamkos: ['full_admin']
};

function tglStr_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd') : String(v == null ? '' : v).trim();
}

function bacaVersi_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('versi_data') || '{}'); }
  catch (e) { return {}; }
}

function tulisVersi_(versi) {
  PropertiesService.getScriptProperties().setProperty('versi_data', JSON.stringify(versi));
}

function bacaBerkas_() {
  const peta = {};
  const sh = getSS().getSheetByName(SHEET_DATA);
  if (!sh || sh.getLastRow() < 2) return peta;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(r => {
    if (!r[0]) return;
    const id = String(r[0]) + '|' + tglStr_(r[1]);
    peta[id] = (peta[id] || '') + String(r[3]);
  });
  return peta;
}

function tulisBerkas_(peta) {
  const sh = ensureSheet_(SHEET_DATA, ['Key', 'Tanggal', 'Bagian', 'Isi']);
  const baris = [];
  Object.keys(peta).forEach(id => {
    const i = id.indexOf('|');
    const s = peta[id];
    for (let p = 0, n = 0; p < s.length || n === 0; p += BAGIAN_MAKS, n++) {
      baris.push([id.slice(0, i), id.slice(i + 1), n, s.slice(p, p + BAGIAN_MAKS)]);
    }
  });
  // Tulis data baru dulu, baru bersihkan sisa lama. Kalau penulisan gagal, data lama tidak terhapus.
  const barisLama = sh.getLastRow();
  if (baris.length) {
    pastikanUkuran_(sh, baris.length + 1, 4);
    sh.getRange(2, 1, baris.length, 4).setNumberFormat('@').setValues(baris);
  }
  const sisa = barisLama - 1 - baris.length;
  if (sisa > 0) sh.getRange(2 + baris.length, 1, sisa, 4).clearContent();
}

function bacaStore_() {
  const hasil = {};
  const peta = bacaBerkas_();
  Object.keys(peta).forEach(id => {
    const i = id.indexOf('|');
    const k = id.slice(0, i), t = id.slice(i + 1);
    let v;
    try { v = JSON.parse(peta[id]); } catch (e) { return; }
    if (KUNCI_TANGGAL.indexOf(k) > -1) { (hasil[k] = hasil[k] || {})[t] = v; } else hasil[k] = v;
  });
  return hasil;
}

function bacaIzin_() {
  const v = bacaStore_().permissions;
  return v && typeof v === 'object' ? v : {};
}

// Sama persis dengan hasPermission() di Index.html
function punyaIzin_(akun, izin, peta) {
  if (akun.guru) return true;    // Guru = setara Super Admin
  if (akun.tamu) return false;   // akun Non-Siswa / Tamu: view-only
  if (akun.absen === KETUA_ABSEN) return true;
  const p = (peta || bacaIzin_())[akun.absen] || [];
  if (p.indexOf('full_admin') > -1 || p.indexOf(izin) > -1) return true;
  const j = String(akun.jabatan || '').toLowerCase();
  const ada = t => j.indexOf(t) > -1;
  const tim = TIM_OPERASIONAL.indexOf(akun.absen) > -1;
  if (izin === 'editor') return tim;
  if (izin === 'pengurus') return p.indexOf('sekretaris') > -1 || p.indexOf('bendahara') > -1 || ada('wakil') || ada('sekretaris') || ada('bendahara');
  if (izin === 'sekretaris') return ada('wakil') || ada('sekretaris');
  if (izin === 'bendahara') return ada('wakil') || ada('bendahara');
  if (izin === 'mbg') return tim || ada('kebersihan');
  if (izin === 'koord') return ada('wakil') || ada('pendidikan');
  if (izin === 'kreatif') return ada('kreatif');
  return false;
}

function adalahAdmin_(akun, peta) {
  return !!akun && punyaIzin_(akun, 'full_admin', peta);
}

function bacaLogs_() {
  const sh = getSS().getSheetByName(SHEET_NAMES.LOG);
  if (!sh || sh.getLastRow() < 2) return [];
  const n = Math.min(sh.getLastRow() - 1, 100);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, 4).getValues().reverse().map(r => ({
    actor: String(r[1]), action: String(r[2]), detail: String(r[3]), time: String(r[0])
  }));
}

function versiLog_() {
  const sh = getSS().getSheetByName(SHEET_NAMES.LOG);
  return sh ? sh.getLastRow() : 0;
}

// Data yang disimpan di sheet masing-masing (bukan di "Data_Kelas") tetapi tetap harus
// sampai ke semua orang tanpa muat ulang. Setiap kali diubah, nomor versinya dinaikkan.
const KUNCI_LAIN = ['menfess', 'tampilan', 'tim', 'shares', 'memories', 'poster', 'kartu'];
const KUNCI_PUBLIK = ['tampilan', 'tim', 'shares', 'memories', 'kartu'];

// Panggil hanya dari dalam denganKunci_
function naikVersi_(kunci) {
  const v = bacaVersi_();
  v[kunci] = (Number(v[kunci]) || 0) + 1;
  tulisVersi_(v);
}

function versiPublik_() {
  const v = bacaVersi_(), hasil = {};
  KUNCI_PUBLIK.forEach(k => { hasil[k] = Number(v[k]) || 0; });
  return hasil;
}

function bacaLain_(k, akun) {
  if (k === 'menfess') return bacaMenfess_(akun);
  if (k === 'tampilan') return bacaTampilan_();
  if (k === 'tim') return bacaTim_();
  if (k === 'shares') return bacaFavorit_();
  if (k === 'memories') return bacaGaleri_();
  if (k === 'poster') return { items: bacaPoster_(), canEdit: bolehPoster_(akun) };
  return bacaKartu_(null); // 'kartu'
}

function dataSejak_(klien, akun) {
  const versi = bacaVersi_();
  if (versi.kartu === undefined) versi.kartu = 0; // profil yang sudah tersimpan sebelumnya ikut terkirim
  if (versi.menfess === undefined) versi.menfess = 0; // menfess hanya dikirim lewat sinkronisasi setelah login
  const beda = KUNCI_SYNC.concat(KUNCI_LAIN).filter(k => versi[k] !== undefined && klien[k] !== versi[k]);
  const data = {};
  if (beda.length) {
    let peta = null;
    beda.forEach(k => {
      if (KUNCI_LAIN.indexOf(k) > -1) data[k] = bacaLain_(k, akun);
      else data[k] = (peta || (peta = bacaStore_()))[k];
    });
  }
  // serverNow = jam server (ms). Browser memakainya untuk mengoreksi jam HP yang meleset.
  const hasil = { success: true, data: data, versions: Object.assign({}, versi), serverNow: Date.now(), tanggal: tanggalHariIni_(), appVersi: appVersi_() };
  if (adalahAdmin_(akun)) {
    const vl = versiLog_();
    hasil.versions._log = vl;
    if (klien._log !== vl) hasil.logs = bacaLogs_();
  }
  return hasil;
}

function getClassData(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  return dataSejak_({}, akun);
}

function cekPembaruanGAS(token, versiKlien) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  return dataSejak_(versiKlien || {}, akun);
}

// Tugas & pengumuman: penulis ditentukan server dari akun yang login.
// Item lama mempertahankan penulisnya, item baru dicatat atas nama pengirim.
const KUNCI_BERPENULIS = ['tasks', 'announcements'];

function stempelPenulis_(daftar, jsonLama, akun) {
  if (!Array.isArray(daftar)) return;
  const lama = {};
  try { JSON.parse(jsonLama || '[]').forEach(x => { lama[x.id] = x; }); } catch (e) {}
  daftar.forEach(item => {
    if (!item) return;
    const sebelum = Object.prototype.hasOwnProperty.call(lama, item.id) ? lama[item.id] : null;
    const sumber = sebelum || { authorAbsen: akun.absen, authorName: akun.nama };
    if (sumber.authorAbsen) {
      item.authorAbsen = sumber.authorAbsen;
      item.authorName = sumber.authorName;
    } else {
      delete item.authorAbsen;
      delete item.authorName;
    }
  });
}

function saveBatchGAS(token, perubahan, logs) {
  return denganKunci_(() => {
    // Jalur cepat: hanya menulis baris yang berubah. Kalau kasusnya tidak sederhana (hapus, seed,
    // jumlah potongan berubah, dll) langsung memakai logika lama di bawah, hasilnya sama persis.
    let cepat = null;
    try { cepat = simpanBatchCepat_(token, perubahan, logs); } catch (e) { cepat = null; }
    if (cepat) return cepat;
    return saveBatchLamaInti_(token, perubahan, logs);
  });
}

function saveBatchLamaInti_(token, perubahan, logs) {
  return (() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    const izin = bacaIzin_();
    const peta = bacaBerkas_();
    const versi = bacaVersi_();
    const ditolak = [];
    let berubah = false;

    (perubahan || []).forEach(c => {
      const k = c && c.key;
      if (KUNCI_SYNC.indexOf(k) < 0) return;
      const syarat = IZIN_KUNCI[k] || ['full_admin'];
      if (!syarat.some(p => punyaIzin_(akun, p, izin))) { ditolak.push(k); return; }
      if (c.seed && versi[k] !== undefined) return; // data awal hanya mengisi kunci yang masih kosong
      if (!c.seed && KUNCI_BERPENULIS.indexOf(k) > -1) stempelPenulis_(c.value, peta[k + '|'], akun);
      const perTanggal = KUNCI_TANGGAL.indexOf(k) > -1;
      const simpan = (tgl, nilai) => {
        const id = k + '|' + tgl;
        if (nilai === null || nilai === undefined) delete peta[id];
        else peta[id] = JSON.stringify(nilai);
      };
      if (perTanggal && c.tanggal) {
        simpan(String(c.tanggal), c.value);
      } else if (perTanggal) {
        Object.keys(peta).forEach(id => { if (id.indexOf(k + '|') === 0) delete peta[id]; });
        Object.keys(c.value || {}).forEach(t => simpan(t, c.value[t]));
      } else {
        simpan('', c.value);
      }
      versi[k] = (Number(versi[k]) || 0) + 1;
      berubah = true;
    });

    if (berubah) { tulisBerkas_(peta); tulisVersi_(versi); }
    addLogBanyak_(akun.nama, akun.tamu ? [] : (logs || []));
    return { success: true, ditolak: ditolak };
  })();
}

// Beberapa log sekaligus dalam satu penulisan (isi dan format sama dengan addLog_)
function addLogBanyak_(pelaku, daftar) {
  const list = (daftar || []).slice(0, 30);
  if (!list.length) return;
  try {
    const sheet = ensureSheet_(SHEET_NAMES.LOG, ['Timestamp', 'Pelaku', 'Aksi', 'Detail']);
    const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    const aman = v => String(v).replace(/^(?=[=+\-@])/, "'");
    const baris = list.map(l => [now, aman(pelaku || 'Sistem'), aman(teks_(l && l.action, 60) || ''), aman(teks_(l && l.detail, 200) || '')]);
    const mulai = sheet.getLastRow() + 1;
    pastikanUkuran_(sheet, mulai + baris.length - 1, 4);
    sheet.getRange(mulai, 1, baris.length, 4).setValues(baris);
  } catch (e) {}
}

// Jalur cepat simpan: tidak membaca isi seluruh Data_Kelas dan tidak menulis ulang semuanya.
// Mengembalikan null (tanpa menulis apa pun) kalau kasusnya perlu logika lama.
function simpanBatchCepat_(token, perubahan, logs) {
  const akun = akunDariToken_(token);
  if (!akun) return null;                                   // sesi habis: ditangani logika lama
  const daftar = perubahan || [];
  if (daftar.length > 12) return null;
  const izin = bacaIzin_();
  const versi = bacaVersi_();
  const sh = getSS().getSheetByName(SHEET_DATA);
  if (!sh) return null;

  const rencana = [], ditolak = [], terpakai = {};
  for (let i = 0; i < daftar.length; i++) {
    const c = daftar[i], k = c && c.key;
    if (KUNCI_SYNC.indexOf(k) < 0) continue;
    const syarat = IZIN_KUNCI[k] || ['full_admin'];
    if (!syarat.some(p => punyaIzin_(akun, p, izin))) { ditolak.push(k); continue; }
    if (c.seed) return null;
    const perTanggal = KUNCI_TANGGAL.indexOf(k) > -1;
    if (perTanggal && !(c.tanggal && /^\d{4}-\d{2}-\d{2}$/.test(String(c.tanggal)))) return null;
    if (c.value === null || c.value === undefined) return null;   // hapus: logika lama
    const id = k + '|' + (perTanggal ? String(c.tanggal) : '');
    if (terpakai[id]) return null;
    terpakai[id] = true;
    rencana.push({ k: k, id: id, c: c });
  }

  // Indeks baris (hanya kolom Key, Tanggal, Bagian: tanpa isi yang besar)
  const akhir = sh.getLastRow();
  const idx = {};
  if (akhir >= 2) {
    const kepala = sh.getRange(2, 1, akhir - 1, 3).getValues();
    for (let r = 0; r < kepala.length; r++) {
      if (!kepala[r][0]) return null;                       // ada baris kosong di tengah: biarkan logika lama merapikan
      const id = String(kepala[r][0]) + '|' + tglStr_(kepala[r][1]);
      const e = idx[id] || (idx[id] = { baris: [], bagian: [] });
      e.baris.push(r + 2);
      e.bagian.push(Number(kepala[r][2]));
    }
  }

  const timpa = [], tambah = [];
  for (let i = 0; i < rencana.length; i++) {
    const rc = rencana[i], e = idx[rc.id];
    if (e) {                                                // harus berurutan & utuh
      for (let j = 0; j < e.baris.length; j++) {
        if (e.bagian[j] !== j || (j > 0 && e.baris[j] !== e.baris[j - 1] + 1)) return null;
      }
    }
    if (!e || !e.baris.length) {
      // KUNCI_BERPENULIS baru: tidak ada isi lama
      if (KUNCI_BERPENULIS.indexOf(rc.k) > -1) stempelPenulis_(rc.c.value, undefined, akun);
    } else if (KUNCI_BERPENULIS.indexOf(rc.k) > -1) {
      const lama = sh.getRange(e.baris[0], 4, e.baris.length, 1).getValues().map(x => String(x[0])).join('');
      stempelPenulis_(rc.c.value, lama, akun);
    }
    const teksJson = JSON.stringify(rc.c.value);
    const n = Math.max(1, Math.ceil(teksJson.length / BAGIAN_MAKS));
    const potong = [];
    for (let p = 0, b = 0; b < n; p += BAGIAN_MAKS, b++) potong.push(teksJson.slice(p, p + BAGIAN_MAKS));
    if (e && e.baris.length) {
      if (e.baris.length !== n) return null;                // jumlah potongan berubah: logika lama
      timpa.push({ baris: e.baris[0], potong: potong });
    } else {
      const i2 = rc.id.indexOf('|');
      potong.forEach((t, b) => tambah.push([rc.id.slice(0, i2), rc.id.slice(i2 + 1), b, t]));
    }
  }

  // Semua pemeriksaan lolos: baru menulis
  timpa.forEach(t => {
    const rg = sh.getRange(t.baris, 4, t.potong.length, 1);
    rg.setNumberFormat('@').setValues(t.potong.map(x => [x]));
  });
  if (tambah.length) {
    const mulai = Math.max(akhir, 1) + 1;
    pastikanUkuran_(sh, mulai + tambah.length - 1, 4);
    sh.getRange(mulai, 1, tambah.length, 4).setNumberFormat('@').setValues(tambah);
  }
  if (rencana.length) {
    rencana.forEach(rc => { versi[rc.k] = (Number(versi[rc.k]) || 0) + 1; });
    tulisVersi_(versi);
  }
  addLogBanyak_(akun.nama, akun.tamu ? [] : (logs || []));
  return { success: true, ditolak: ditolak };
}

// =====================================================================
// DASHBOARD & LAPORAN (hanya baca, semua akun yang login termasuk Tamu)
// Kunci siswa di data kelas = 'S' + nomor absen (contoh 'S7'), hanya ID 1-40.
// =====================================================================
const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function tanggalHariIni_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function namaHari_(tgl) {
  const p = String(tgl).split('-').map(Number);
  return HARI_ID[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
}

function siswaKelas_() {
  return bacaAkun_().filter(a => a.absen <= BATAS_SISWA).map(a => ({ key: 'S' + a.absen, absen: a.absen, nama: a.nama }));
}

function tanggalValid_(t) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(t || ''));
}

// Saldo = iuran lunas (nominal x jumlah yang bayar) + transaksi masuk - transaksi keluar
function hitungKas_(store, daftarSiswa) {
  const periode = Array.isArray(store.kasPeriods) ? store.kasPeriods : [];
  const trx = Array.isArray(store.kasTransactions) ? store.kasTransactions : [];
  const valid = new Set(daftarSiswa.map(s => s.key));
  let iuran = 0, masuk = 0, keluar = 0;
  periode.forEach(p => {
    const lunas = (p.paidNisns || []).filter(k => valid.has(k)).length;
    iuran += lunas * (Number(p.amount) || 0);
  });
  trx.forEach(t => {
    const n = Number(t.amount) || 0;
    if (t.type === 'in') masuk += n; else keluar += n;
  });
  return { iuran: iuran, pemasukanLain: masuk, pengeluaran: keluar, saldo: iuran + masuk - keluar };
}

// Semua yang dibutuhkan beranda dalam sekali panggil
function getDashboardGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  const store = bacaStore_();
  const tgl = tanggalHariIni_(), hari = namaHari_(tgl);
  const siswa = siswaKelas_();

  const jadwalSemua = store.jadwalPelajaran && typeof store.jadwalPelajaran === 'object' ? store.jadwalPelajaran : {};
  const piketSemua = store.piketSchedule && typeof store.piketSchedule === 'object' ? store.piketSchedule : {};
  const absHari = (store.attendance && store.attendance[tgl]) || {};
  const mbgHari = (store.mbgTracking && store.mbgTracking[tgl]) || {};
  const porsi = (store.mbgPorsi && store.mbgPorsi[tgl]) || {};

  const hitungAbsen = { H: 0, S: 0, I: 0, A: 0, belum: 0 };
  siswa.forEach(s => {
    const st = absHari[s.key] && absHari[s.key].status;
    if (hitungAbsen[st] !== undefined && st !== 'belum') hitungAbsen[st]++; else hitungAbsen.belum++;
  });
  const diambil = siswa.filter(s => mbgHari[s.key] === 'taken').length;
  const diterima = Number(porsi.diterima) || 0;

  const tugas = (Array.isArray(store.tasks) ? store.tasks : [])
    .filter(t => t && t.status !== 'done')
    .sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')))
    .slice(0, 5);
  const pengumuman = (Array.isArray(store.announcements) ? store.announcements : [])
    .slice()
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.tanggal || '').localeCompare(String(a.tanggal || '')))
    .slice(0, 10);

  return {
    success: true,
    tanggal: tgl,
    hari: hari,
    jadwalHariIni: Array.isArray(jadwalSemua[hari]) ? jadwalSemua[hari] : [],
    piketHariIni: piketSemua[hari] || { bersih: [], mbgSesi1: [], mbgSesi2: [] },
    absensiHariIni: Object.assign({ total: siswa.length }, hitungAbsen),
    mbgHariIni: { diterima: diterima, diambil: diambil, sisa: diterima ? Math.max(0, diterima - diambil) : null, catatan: String(porsi.catatan || '') },
    kas: hitungKas_(store, siswa),
    jamkosHariIni: ((store.jamkos && store.jamkos[tgl]) || {}).items || [],
    tugasTerdekat: tugas,
    pengumumanAktif: pengumuman
  };
}

// Persentase kehadiran per siswa (ID 1-40). Opsional dari/sampai = 'yyyy-MM-dd'
function getStatistikAbsensiGAS(token, dari, sampai) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  const att = bacaStore_().attendance || {};
  const tanggal = Object.keys(att).filter(t => (!tanggalValid_(dari) || t >= dari) && (!tanggalValid_(sampai) || t <= sampai)).sort();
  const siswa = siswaKelas_();
  const daftar = siswa.map(s => {
    const r = { key: s.key, absen: s.absen, nama: s.nama, H: 0, S: 0, I: 0, A: 0, total: 0 };
    tanggal.forEach(t => {
      const st = att[t] && att[t][s.key] && att[t][s.key].status;
      if (st === 'H' || st === 'S' || st === 'I' || st === 'A') { r[st]++; r.total++; }
    });
    r.persen = r.total ? Math.round(r.H * 1000 / r.total) / 10 : 0;
    return r;
  });
  const rata = daftar.filter(d => d.total).length
    ? Math.round(daftar.filter(d => d.total).reduce((j, d) => j + d.persen, 0) * 10 / daftar.filter(d => d.total).length) / 10 : 0;
  return { success: true, hariTercatat: tanggal.length, rataRataKehadiran: rata, siswa: daftar };
}

// Kas: saldo + status bayar tiap periode per siswa (ID 1-40) + riwayat transaksi
function getRingkasanKasGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  const store = bacaStore_();
  const siswa = siswaKelas_();
  const periode = (Array.isArray(store.kasPeriods) ? store.kasPeriods : []).map(p => {
    const lunas = new Set(p.paidNisns || []);
    return {
      id: p.id, judul: p.title, nominal: Number(p.amount) || 0,
      jumlahLunas: siswa.filter(s => lunas.has(s.key)).length, jumlahSiswa: siswa.length,
      status: siswa.map(s => ({ key: s.key, absen: s.absen, nama: s.nama, lunas: lunas.has(s.key) }))
    };
  });
  const transaksi = (Array.isArray(store.kasTransactions) ? store.kasTransactions : []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return { success: true, saldo: hitungKas_(store, siswa), periode: periode, transaksi: transaksi };
}

// Log pengambilan MBG per tanggal + sisa porsi
function getLaporanMbgGAS(token, tanggal) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  const tgl = tanggalValid_(tanggal) ? tanggal : tanggalHariIni_();
  const store = bacaStore_();
  const catat = (store.mbgTracking && store.mbgTracking[tgl]) || {};
  const porsi = (store.mbgPorsi && store.mbgPorsi[tgl]) || {};
  const siswa = siswaKelas_();
  const daftar = siswa.map(s => ({ key: s.key, absen: s.absen, nama: s.nama, status: catat[s.key] || 'belum' }));
  const diambil = daftar.filter(d => d.status === 'taken').length;
  const diterima = Number(porsi.diterima) || 0;
  return { success: true, tanggal: tgl, diterima: diterima, diambil: diambil, sisa: diterima ? Math.max(0, diterima - diambil) : null, catatan: String(porsi.catatan || ''), siswa: daftar };
}

// =====================================================================
// MENFESS: dikirim SEMUA orang (tanpa login). Dibaca, direaksi & dibalas WAJIB login. Hapus/sematkan HANYA admin.
// =====================================================================
const SHEET_MENFESS = 'Menfess_Publik';
const TAG_MENFESS = ['Crush', 'Receh', 'Apresiasi', 'Curhat', 'Random'];
const REAKSI_MENFESS = ['heart', 'laugh', 'fire', 'sad'];
const MAKS_MENFESS = 200;

// akun (opsional): menambahkan post.mine = reaksi milik akun itu. Daftar pemberi reaksi tidak pernah dikirim ke browser.
function bacaMenfess_(akun) {
  if (akun && akun.guru) return [];   // Menfess disembunyikan dari Guru
  const sh = getSS().getSheetByName(SHEET_MENFESS);
  if (!sh || sh.getLastRow() < 2) return [];
  const n = Math.min(sh.getLastRow() - 1, MAKS_MENFESS);
  const list = [];
  sh.getRange(sh.getLastRow() - n + 1, 2, n, 1).getValues().forEach(r => {
    try {
      const p = JSON.parse(r[0]);
      if (akun && p.reactors && p.reactors[akun.absen]) p.mine = p.reactors[akun.absen];
      delete p.reactors;
      list.push(p);
    } catch (e) {}
  });
  return list.reverse(); // terbaru di atas
}

function naikVersiMenfess_() {
  naikVersi_('menfess');
}

// Mengubah satu menfess; fn(post, baris) mengembalikan 'HAPUS' untuk menghapus
function ubahMenfess_(id, fn, akun) {
  if (akun && akun.guru) return { success: false, message: 'Menfess tidak tersedia untuk akun Guru.' };
  return denganKunci_(() => {
    const sh = ensureSheet_(SHEET_MENFESS, ['ID', 'DataJSON']);
    const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [];
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(id)) continue;
      const post = JSON.parse(rows[i][1]);
      const hasil = fn(post);
      if (typeof hasil === 'string' && hasil !== 'HAPUS') return { success: false, message: hasil };
      if (hasil === 'HAPUS') sh.deleteRow(i + 2);
      else sh.getRange(i + 2, 2).setValue(JSON.stringify(post));
      naikVersiMenfess_();
      SpreadsheetApp.flush();
      return { success: true, menfess: bacaMenfess_(akun) };
    }
    return { success: false, message: 'Menfess tidak ditemukan (mungkin sudah dihapus).' };
  });
}

// token hanya dikirim kalau pengirim mencentang "Tampilkan profil saya". Tanpa itu menfess tetap anonim:
// tidak ada data akun yang dibaca ataupun disimpan.
// Sensor kata kasar di server: huruf pertama dipertahankan, sisanya jadi bintang. Mengenali huruf berulang & angka pengganti (4=a, 1=i, 0=o, 3=e, 5=s).
const KATA_KASAR = ['anjing', 'anjir', 'bangsat', 'bajingan', 'brengsek', 'kampret', 'keparat', 'sialan', 'asu', 'babi', 'tai', 'tolol', 'goblok', 'bodoh', 'idiot', 'bego', 'kontol', 'memek', 'pepek', 'ngentot', 'entot', 'jancok', 'jancuk', 'cuk', 'pantek', 'pelacur', 'lonte', 'jablay', 'bokep', 'sange', 'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'cunt'];
const PETA_HURUF = { a: '[a4@]', i: '[i1!]', o: '[o0]', e: '[e3]', s: '[s5$]', l: '[l1]', g: '[g9]', t: '[t7]' };
let POLA_SENSOR_ = null;

function polaSensor_() {
  if (POLA_SENSOR_) return POLA_SENSOR_;
  const urut = KATA_KASAR.slice().sort((a, b) => b.length - a.length);
  POLA_SENSOR_ = urut.map(k => {
    const isi = k.split('').map(c => (PETA_HURUF[c] || c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + '+').join('');
    return new RegExp('(^|[^\\p{L}\\p{N}])(' + isi + ')(?![\\p{L}\\p{N}])', 'giu');
  });
  return POLA_SENSOR_;
}

function sensorKata_(teksAsli) {
  let t = String(teksAsli == null ? '' : teksAsli);
  polaSensor_().forEach(re => {
    t = t.replace(re, (m, awal, kata) => awal + kata.charAt(0) + '*'.repeat(Math.max(2, kata.length - 1)));
  });
  return t;
}

function postMenfessGAS(item, token) {
  return denganKunci_(() => {
    item = item || {};
    const penulis = item.pakaiProfil === true ? akunDariToken_(token) : null;
    if (penulis && penulis.guru) return { success: false, message: 'Menfess tidak tersedia untuk akun Guru.' };
    if (item.pakaiProfil === true && !penulis) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    const pesan = sensorKata_(teks_(item.message, 600));
    if (pesan.length < 3) return { success: false, message: 'Pesan menfess minimal 3 karakter.' };
    const cache = CacheService.getScriptCache();
    const menit = Number(cache.get('mf_rate') || 0);
    if (menit >= 20) return { success: false, message: 'Terlalu banyak menfess dalam 1 menit. Coba sebentar lagi.' };
    cache.put('mf_rate', String(menit + 1), 60);

    const id = /^mf_[A-Za-z0-9_]{3,40}$/.test(String(item.id)) ? String(item.id) : 'mf_' + Utilities.getUuid();
    const sh = ensureSheet_(SHEET_MENFESS, ['ID', 'DataJSON']);
    const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
    if (!ids.some(r => String(r[0]) === id)) { // kirim ulang dengan ID sama tidak menggandakan
      const post = {
        id: id,
        to: sensorKata_(teks_(item.to, 60)) || 'Semua Anak DEUA',
        alias: sensorKata_(teks_(item.alias, 40)) || 'Anonim DEUA',
        tag: TAG_MENFESS.indexOf(item.tag) > -1 ? item.tag : 'Random',
        message: pesan,
        song: sensorKata_(teks_(item.song, 100)),
        reactors: {},
        createdAt: new Date().toISOString(),
        pinned: false,
        reactions: { heart: 0, laugh: 0, fire: 0, sad: 0 },
        replies: []
      };
      if (penulis) { post.authorAbsen = penulis.absen; post.authorName = penulis.nama; }
      sh.appendRow([post.id, JSON.stringify(post)]);
      naikVersiMenfess_();
      SpreadsheetApp.flush();
    }
    return { success: true }; // sengaja tanpa daftar menfess: pengirim publik tidak boleh membacanya
  });
}

// Satu akun = satu reaksi per menfess. Menekan reaksi yang sama lagi = batal; memilih reaksi lain = pindah.
function reactMenfessGAS(token, id, tipe) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (REAKSI_MENFESS.indexOf(tipe) < 0) return { success: false, message: 'Reaksi tidak dikenal.' };
  return ubahMenfess_(id, post => {
    post.reactions = post.reactions || {};
    REAKSI_MENFESS.forEach(r => { post.reactions[r] = Number(post.reactions[r]) || 0; });
    post.reactors = post.reactors || {};
    const lama = post.reactors[akun.absen];
    if (lama && post.reactions[lama] > 0) post.reactions[lama]--;
    if (lama === tipe) { delete post.reactors[akun.absen]; }
    else { post.reactors[akun.absen] = tipe; post.reactions[tipe]++; }
  }, akun);
}

function replyMenfessGAS(token, id, alias, isi, pakaiProfil) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  const penulis = pakaiProfil === true ? akun : null; // tanpa centang profil, balasan tetap anonim
  const teksBalas = sensorKata_(teks_(isi, 300));
  if (!teksBalas) return { success: false, message: 'Balasan masih kosong.' };
  return ubahMenfess_(id, post => {
    post.replies = post.replies || [];
    if (post.replies.length >= 80) return 'Balasan di menfess ini sudah penuh.';
    const balasan = { alias: sensorKata_(teks_(alias, 40)) || 'Anonim', text: teksBalas };
    if (penulis) { balasan.authorAbsen = penulis.absen; balasan.authorName = penulis.nama; }
    post.replies.push(balasan);
  }, akun);
}

function pinMenfessGAS(token, id) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) return { success: false, message: 'Hanya admin yang bisa menyematkan menfess.' };
  return ubahMenfess_(id, post => { post.pinned = !post.pinned; }, akun);
}

function deleteMenfessGAS(token, id) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) return { success: false, message: 'Hanya admin yang bisa menghapus menfess.' };
  const hasil = ubahMenfess_(id, () => 'HAPUS', akun);
  if (hasil.success) addLog_(akun.nama, 'Hapus Menfess', String(id));
  return hasil;
}


// =====================================================================
// PROFIL SISWA: hanya pemilik akun yang bisa membaca lengkap & mengubah profilnya.
// Yang dibagikan ke orang lain HANYA foto/avatar yang dipilih untuk tampil (lihat bacaKartu_).
// =====================================================================
const SHEET_PROFIL = 'Profil_Siswa';
const HEADER_PROFIL = ['Absen', 'Nama', 'Panggilan', 'TanggalLahir', 'Alamat', 'NoHP', 'Instagram', 'Bio', 'Foto', 'UpdatedAt', 'Hobi', 'Avatar', 'Tampil'];
const MAKS_FOTO_PROFIL = 40000;   // batas isi 1 sel Spreadsheet = 50.000 karakter

// Cegah rumus Spreadsheet (=, +, -, @ di awal teks)
function amankanSel_(nilai, maks) {
  return teks_(nilai, maks).replace(/^[=+\-@\s]+/, '');
}

function tanggalLahirValid_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return false;
  return y >= 1980 && dt.getTime() <= Date.now();
}

// Pengaturan avatar: hanya kunci yang dikenal; warna harus #rrggbb, pilihan bagian hanya huruf kecil.
// (Daftar pilihan lengkapnya ada di browser; server cukup memastikan isinya aman.)
const AVATAR_KUNCI = {
  skin: 'w', eyes: 'o', mouth: 'o', hair: 'o', hairC: 'w', hat: 'o', hatC: 'w',
  top: 'o', topC: 'w', bottom: 'o', bottomC: 'w', shoes: 'o', shoesC: 'w', back: 'o', backC: 'w',
  eyeC: 'w', brows: 'o', pipi: 'o', acc: 'o', bg: 'o', bgC: 'w'
};

function avatarBersih_(a) {
  if (!a || typeof a !== 'object') return null;
  const out = {};
  Object.keys(AVATAR_KUNCI).forEach(k => {
    const v = String(a[k] == null ? '' : a[k]);
    if (AVATAR_KUNCI[k] === 'w') {
      if (/^#[0-9a-fA-F]{6}$/.test(v)) out[k] = v.toLowerCase();
    } else if (/^[a-z]{2,12}$/.test(v)) {
      out[k] = v;
    }
  });
  return Object.keys(out).length ? out : null;
}

// Sheet lama hanya punya 10 kolom: tambahkan kolom Hobi, Avatar, Tampil bila belum ada
function lengkapiHeaderProfil_(sheet) {
  if (sheet.getMaxColumns() < HEADER_PROFIL.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), HEADER_PROFIL.length - sheet.getMaxColumns());
  }
  const rng = sheet.getRange(1, 1, 1, HEADER_PROFIL.length);
  const h = rng.getValues()[0];
  let ubah = false;
  for (let i = 0; i < HEADER_PROFIL.length; i++) {
    if (!String(h[i] || '').trim()) { h[i] = HEADER_PROFIL[i]; ubah = true; }
  }
  if (ubah) rng.setValues([h]);
}

function profilKosong_(akun) {
  return {
    absen: akun.absen, nama: akun.nama, panggilan: '', tanggalLahir: '', alamat: '',
    noHp: '', instagram: '', bio: '', foto: '', updatedAt: '', hobi: '', avatar: null, tampil: 'inisial'
  };
}

function bacaProfil_(akun) {
  const hasil = profilKosong_(akun);
  const sheet = getSS().getSheetByName(SHEET_PROFIL);
  if (!sheet || sheet.getLastRow() < 2) return hasil;
  const kolom = Math.min(HEADER_PROFIL.length, sheet.getMaxColumns());
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, kolom).getValues();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (Number(r[0]) !== akun.absen) continue;
    hasil.panggilan = String(r[2] || '');
    hasil.tanggalLahir = r[3] instanceof Date
      ? Utilities.formatDate(r[3], 'Asia/Jakarta', 'yyyy-MM-dd')
      : String(r[3] || '').trim();
    hasil.alamat = String(r[4] || '');
    hasil.noHp = String(r[5] || '');
    hasil.instagram = String(r[6] || '');
    hasil.bio = String(r[7] || '');
    hasil.foto = String(r[8] || '');
    hasil.updatedAt = String(r[9] || '');
    hasil.hobi = String(r[10] || '');
    try { hasil.avatar = avatarBersih_(JSON.parse(String(r[11] || 'null'))); } catch (e) { hasil.avatar = null; }
    const tampil = String(r[12] || '');
    // profil lama (belum ada pilihan): pakai foto kalau ada, supaya tampilannya tidak berubah
    hasil.tampil = ['foto', 'avatar', 'inisial'].indexOf(tampil) > -1
      ? tampil
      : (hasil.foto ? 'foto' : (hasil.avatar ? 'avatar' : 'inisial'));
    break;
  }
  return hasil;
}

// Kartu penulis postingan: { absen: {foto} atau {avatar} }. Pilihan "Inisial" tidak mengirim apa pun.
// Panggilan, tanggal lahir, alamat, No HP, Instagram, bio & hobi TIDAK pernah ikut.
// hanya = null (semua, untuk yang sudah login) atau {absen: true} (pengunjung publik)
function bacaKartu_(hanya) {
  const hasil = {};
  const sheet = getSS().getSheetByName(SHEET_PROFIL);
  if (!sheet || sheet.getLastRow() < 2) return hasil;
  const kolom = Math.min(HEADER_PROFIL.length, sheet.getMaxColumns());
  sheet.getRange(2, 1, sheet.getLastRow() - 1, kolom).getValues().forEach(r => {
    const absen = Number(r[0]);
    if (!absen || (hanya && !hanya[absen])) return;
    const foto = String(r[8] || '');
    let avatar = null;
    try { avatar = avatarBersih_(JSON.parse(String(r[11] || 'null'))); } catch (e) {}
    let tampil = String(r[12] || '');
    if (['foto', 'avatar', 'inisial'].indexOf(tampil) < 0) tampil = foto ? 'foto' : (avatar ? 'avatar' : 'inisial');
    if (tampil === 'foto' && foto) hasil[absen] = { foto: foto };
    else if (tampil === 'avatar' && avatar) hasil[absen] = { avatar: avatar };
  });
  return hasil;
}

// Siapa saja yang punya postingan publik (hanya profil mereka yang dikirim ke pengunjung tanpa login)
function penulisPublik_(akunSemua, shares, memories, menfess) {
  const hasil = {}, dariNama = {};
  akunSemua.forEach(a => { dariNama[a.nama] = a.absen; });
  const catat = x => {
    const absen = x && (x.authorAbsen || dariNama[x.authorName]);
    if (absen) hasil[absen] = true;
  };
  shares.forEach(p => { catat(p); (p.comments || []).forEach(catat); });
  memories.forEach(catat);
  // menfess hanya kalau pengirimnya memilih menampilkan profil
  menfess.forEach(m => {
    if (m.authorAbsen) hasil[m.authorAbsen] = true;
    (m.replies || []).forEach(b => { if (b.authorAbsen) hasil[b.authorAbsen] = true; });
  });
  hasil[PEMBUAT_ABSEN] = true;   // profil pembuat selalu ikut ke pengunjung publik (sesuai pilihan tampil Fahmi)
  return hasil;
}

function getProfilGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  return { success: true, profil: bacaProfil_(akun) };
}

function saveProfilGAS(token, input) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    input = input || {};

    const tanggalLahir = String(input.tanggalLahir || '').trim();
    if (tanggalLahir && !tanggalLahirValid_(tanggalLahir)) {
      return { success: false, message: 'Tanggal lahir tidak valid.' };
    }
    const noHp = String(input.noHp || '').trim();
    if (noHp && !/^[0-9+\- ]{6,20}$/.test(noHp)) {
      return { success: false, message: 'Nomor HP hanya boleh angka, spasi, + dan - (6-20 karakter).' };
    }
    const instagram = String(input.instagram || '').trim().replace(/^@/, '');
    if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) {
      return { success: false, message: 'Username Instagram tidak valid.' };
    }
    const foto = String(input.foto || '').trim();
    if (foto && (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/.test(foto) || foto.length > MAKS_FOTO_PROFIL)) {
      return { success: false, message: 'Foto profil tidak valid atau terlalu besar.' };
    }

    const hobi = amankanSel_(input.hobi, 100);
    const avatar = avatarBersih_(input.avatar);
    let tampil = ['foto', 'avatar', 'inisial'].indexOf(input.tampil) > -1 ? input.tampil : '';
    if (tampil === 'foto' && !foto) tampil = avatar ? 'avatar' : 'inisial';
    if (tampil === 'avatar' && !avatar) tampil = foto ? 'foto' : 'inisial';

    const sheet = ensureSheet_(SHEET_PROFIL, HEADER_PROFIL);
    lengkapiHeaderProfil_(sheet);
    const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd MMM yyyy, HH.mm');
    const baris = [
      akun.absen,
      akun.nama,                         // nama diambil dari server, bukan dari browser
      amankanSel_(input.panggilan, 30),
      tanggalLahir,
      amankanSel_(input.alamat, 200),
      noHp,
      instagram,
      amankanSel_(input.bio, 200),
      foto,
      now,
      hobi,
      avatar ? JSON.stringify(avatar) : '',
      tampil
    ];

    // cari baris milik siswa ini; kalau belum ada, tulis di baris baru
    let target = 0;
    if (sheet.getLastRow() > 1) {
      const absenList = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
      for (let i = 0; i < absenList.length; i++) {
        if (Number(absenList[i][0]) === akun.absen) { target = i + 2; break; }
      }
    }
    if (!target) target = sheet.getLastRow() + 1;

    pastikanUkuran_(sheet, target, HEADER_PROFIL.length);
    const range = sheet.getRange(target, 1, 1, HEADER_PROFIL.length);
    range.setNumberFormat('@');          // semua sel teks, supaya tanggal & angka 0 di depan tidak berubah
    range.setValues([baris]);
    naikVersi_('kartu');
    addLog_(akun.nama, 'Ubah Profil', 'Memperbarui profil pribadi');
    return { success: true, profil: bacaProfil_(akun) };
  });
}


// =====================================================================
// POSTER HARI BESAR: semua siswa login bisa melihat; teks kelas & kegiatan tambahan
// hanya bisa diubah oleh yang berizin 'kreatif' (Menteri Kreatif, Ketua Kelas, atau yang diberi izin).
// Kolom: Kunci | DataJSON | Oleh | UpdatedAt
//   Kunci "ev:<id>:<tahun>"  = teks bawaan yang diganti untuk hari besar tertentu
//   Kunci "custom:<id>"      = kegiatan / hari khusus kelas
// =====================================================================
const SHEET_POSTER = 'Poster_Hari_Besar';
const HEADER_POSTER = ['Kunci', 'DataJSON', 'Oleh', 'UpdatedAt'];
const POSTER_MAKS_BARIS = 200;
const POSTER_MOTIF = ['flag', 'pancasila', 'bambu', 'buku', 'masjid', 'ketupat', 'salib', 'pohon_natal', 'teratai',
  'gerbang', 'lampion', 'bunga', 'bumi', 'pohon', 'perisai', 'merpati', 'pita', 'inklusi', 'musik', 'klaper',
  'gear', 'percikan', 'bola', 'batik', 'balon', 'petir', 'tunas', 'megafon', 'fajar', 'hati'];
const POSTER_WARNA = ['merah', 'hijau', 'biru', 'ungu', 'oranye', 'pink', 'tosca', 'batik', 'daun', 'slate', 'natal', 'imlek', 'emas', 'malam'];

function bolehPoster_(akun) {
  return !!akun && punyaIzin_(akun, 'kreatif');
}

function bacaPoster_() {
  const hasil = [];
  const sheet = getSS().getSheetByName(SHEET_POSTER);
  if (!sheet || sheet.getLastRow() < 2) return hasil;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADER_POSTER.length).getValues().forEach(r => {
    const kunci = String(r[0] || '');
    if (!/^(ev:[a-z0-9_]{2,40}:\d{4}|custom:[a-z0-9]{6,40})$/.test(kunci)) return;
    let data;
    try { data = JSON.parse(r[1]); } catch (e) { return; }
    if (!data || typeof data !== 'object') return;
    hasil.push({ kunci: kunci, data: data, oleh: String(r[2] || ''), updatedAt: String(r[3] || '') });
  });
  return hasil;
}

function tanggalPosterValid_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && y >= 2020 && y <= 2100;
}

// kembalikan { ok, data } atau { ok:false, pesan }
function bersihPoster_(kegiatan, input) {
  input = input || {};
  const data = {
    sapaan: teks_(input.sapaan, 40),
    judul: teks_(input.judul, 60),
    tema: teks_(input.tema, 100),
    pesan: teks_(input.pesan, 240)
  };
  if (!data.judul) return { ok: false, pesan: 'Judul poster tidak boleh kosong.' };
  const warna = String(input.warna || '');
  if (warna) {
    if (POSTER_WARNA.indexOf(warna) < 0) return { ok: false, pesan: 'Warna tidak dikenal.' };
    data.warna = warna;
  }
  if (kegiatan) {
    const tanggal = String(input.tanggal || '').trim();
    if (!tanggalPosterValid_(tanggal)) return { ok: false, pesan: 'Tanggal kegiatan tidak valid.' };
    if (!data.pesan) return { ok: false, pesan: 'Pesan poster tidak boleh kosong.' };
    const motif = String(input.motif || 'percikan');
    if (POSTER_MOTIF.indexOf(motif) < 0) return { ok: false, pesan: 'Ilustrasi tidak dikenal.' };
    data.tanggal = tanggal;
    data.nama = data.judul;
    data.motif = motif;
    if (!data.warna) data.warna = 'biru';
  }
  return { ok: true, data: data };
}

function cariBarisPoster_(sheet, kunci) {
  if (sheet.getLastRow() < 2) return 0;
  const daftar = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < daftar.length; i++) {
    if (String(daftar[i][0]) === kunci) return i + 2;
  }
  return 0;
}

function getPosterGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  return { success: true, items: bacaPoster_(), canEdit: bolehPoster_(akun) };
}

function savePosterGAS(token, kunci, input) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!bolehPoster_(akun)) {
      return { success: false, message: 'Hanya Menteri Kreatif, Ketua Kelas, atau yang diberi izin yang bisa mengubah poster.' };
    }
    kunci = String(kunci || '');
    const baru = kunci === 'custom:new';
    if (baru) kunci = 'custom:' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    const kegiatan = /^custom:[a-z0-9]{6,40}$/.test(kunci);
    if (!kegiatan && !/^ev:[a-z0-9_]{2,40}:\d{4}$/.test(kunci)) return { success: false, message: 'Kunci poster tidak valid.' };

    const bersih = bersihPoster_(kegiatan, input);
    if (!bersih.ok) return { success: false, message: bersih.pesan };

    const sheet = ensureSheet_(SHEET_POSTER, HEADER_POSTER);
    let baris = cariBarisPoster_(sheet, kunci);
    if (kegiatan && !baru && !baris) return { success: false, message: 'Kegiatan tidak ditemukan.' };
    if (!baris) {
      if (sheet.getLastRow() - 1 >= POSTER_MAKS_BARIS) return { success: false, message: 'Daftar poster sudah penuh, hapus sebagian dulu.' };
      baris = sheet.getLastRow() + 1;
    }
    const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd MMM yyyy, HH.mm');
    pastikanUkuran_(sheet, baris, HEADER_POSTER.length);
    const range = sheet.getRange(baris, 1, 1, HEADER_POSTER.length);
    range.setNumberFormat('@');
    range.setValues([[kunci, JSON.stringify(bersih.data), akun.nama, now]]);
    naikVersi_('poster');
    addLog_(akun.nama, kegiatan ? (baru ? 'Tambah Kegiatan Poster' : 'Ubah Kegiatan Poster') : 'Ubah Teks Poster', bersih.data.judul);
    return { success: true, kunci: kunci, items: bacaPoster_(), canEdit: true };
  });
}

function hapusPosterGAS(token, kunci) {
  return denganKunci_(() => {
    const akun = akunDariToken_(token);
    if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    if (!bolehPoster_(akun)) {
      return { success: false, message: 'Hanya Menteri Kreatif, Ketua Kelas, atau yang diberi izin yang bisa mengubah poster.' };
    }
    kunci = String(kunci || '');
    if (!/^(ev:[a-z0-9_]{2,40}:\d{4}|custom:[a-z0-9]{6,40})$/.test(kunci)) return { success: false, message: 'Kunci poster tidak valid.' };
    const sheet = getSS().getSheetByName(SHEET_POSTER);
    const baris = sheet ? cariBarisPoster_(sheet, kunci) : 0;
    if (baris) {
      sheet.deleteRow(baris);
      naikVersi_('poster');
      addLog_(akun.nama, kunci.indexOf('custom:') === 0 ? 'Hapus Kegiatan Poster' : 'Reset Teks Poster', kunci);
    }
    return { success: true, items: bacaPoster_(), canEdit: true };
  });
}


// =====================================================================
// LOG KUNJUNGAN WEBSITE
// - Siapa saja (tanpa login) otomatis tercatat saat membuka website.
// - HANYA Ketua Kelas / admin (Full Co-Admin) yang bisa MEMBACA log ini.
//   Pengecekan dilakukan di server (getLogKunjunganGAS), bukan sekadar menyembunyikan menu.
// - Apps Script tidak bisa melihat IP pengunjung dari sisi server, jadi alamat IP
//   diambil oleh browser pengunjung lalu dikirim ke fungsi catatKunjunganGAS.
// Sheet: "Log_Kunjungan" -> Waktu | IP | Pengunjung | Aksi | Halaman | Perangkat | Sesi
// =====================================================================
const SHEET_KUNJUNGAN = 'Log_Kunjungan';
const HEADER_KUNJUNGAN = ['Waktu', 'IP', 'Pengunjung', 'Aksi', 'Halaman', 'Perangkat', 'Sesi'];
const KJ_AKSI = ['buka', 'login'];
const KJ_MAKS_BARIS = 5000;     // lebih dari ini -> baris terlama dihapus otomatis
const KJ_POTONG = 1000;         // jumlah baris terlama yang dihapus sekali pangkas
const KJ_MAKS_PER_MENIT = 60;   // batas pencatatan per menit (mencegah banjir spam)
const KJ_JEDA_BUKA = 1800;      // refresh halaman dalam 30 menit dihitung 1 kunjungan
const KJ_TAMPIL = 300;          // entri terbaru yang dikirim ke layar admin

// Hanya IPv4 / IPv6 yang bentuknya benar; selain itu dianggap tidak diketahui
function ipValid_(ip) {
  ip = String(ip || '').trim();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) return v4.slice(1).every(o => Number(o) <= 255) ? ip : '';
  if (ip.indexOf(':') > -1 && /^[0-9a-fA-F:.]{2,45}$/.test(ip)) return ip.toLowerCase();
  return '';
}

function waktuStr_(v) {
  return v instanceof Date
    ? Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
    : String(v == null ? '' : v).trim();
}

// Dipanggil browser pengunjung (login tidak wajib). Token hanya dipakai untuk mengetahui nama akun.
// info = { ip, sid, aksi: 'buka' | 'login', halaman, perangkat }
function catatKunjunganGAS(token, info) {
  try {
    info = info || {};
    const sid = String(info.sid || '');
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(sid)) return { success: false };
    const aksi = KJ_AKSI.indexOf(info.aksi) > -1 ? info.aksi : 'buka';

    const cache = CacheService.getScriptCache();
    const menit = Number(cache.get('kj_rate') || 0);
    if (menit >= KJ_MAKS_PER_MENIT) return { success: false };
    cache.put('kj_rate', String(menit + 1), 60);
    if (aksi === 'buka') {
      if (cache.get('kj_' + sid)) return { success: true };   // sesi yang sama, jangan dicatat dobel
      cache.put('kj_' + sid, '1', KJ_JEDA_BUKA);
    }

    const akun = token ? akunDariToken_(token) : null;
    const baris = [
      Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss'),
      ipValid_(info.ip) || 'Tidak diketahui',
      akun ? akun.nama : 'Tamu (belum login)',
      aksi,
      amankanSel_(String(info.halaman || '').replace(/[^A-Za-z0-9_ -]/g, ''), 30) || '-',
      amankanSel_(info.perangkat, 60) || '-',
      sid
    ];

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(8000)) return { success: false };
    try {
      const sh = ensureSheet_(SHEET_KUNJUNGAN, HEADER_KUNJUNGAN);
      const target = sh.getLastRow() + 1;
      pastikanUkuran_(sh, target, baris.length);
      const rentang = sh.getRange(target, 1, 1, baris.length);
      rentang.setNumberFormat('@');   // semua teks, supaya waktu tidak diubah Spreadsheet jadi tanggal
      rentang.setValues([baris]);
      if (target > KJ_MAKS_BARIS + 1) sh.deleteRows(2, KJ_POTONG);
    } finally {
      lock.releaseLock();
    }
    return { success: true };
  } catch (e) {
    return { success: false };
  }
}

// HANYA Ketua Kelas / admin. Pengunjung biasa & siswa lain ditolak di server.
function getLogKunjunganGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) {
    return { success: false, message: 'Hanya Ketua Kelas atau admin yang bisa melihat log kunjungan.' };
  }

  const hasil = { success: true, total: 0, ipUnik: 0, hariIni: 0, daftar: [] };
  const sh = getSS().getSheetByName(SHEET_KUNJUNGAN);
  if (sh && sh.getLastRow() > 1) {
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
    const hari = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const ipSet = {};
    const semua = rows.map(r => ({
      waktu: waktuStr_(r[0]),
      ip: String(r[1] || ''),
      pengunjung: String(r[2] || ''),
      aksi: String(r[3] || ''),
      halaman: String(r[4] || ''),
      perangkat: String(r[5] || '')
    }));
    semua.forEach(r => {
      if (r.aksi === 'buka') {
        hasil.total++;
        if (r.waktu.indexOf(hari) === 0) hasil.hariIni++;
      }
      if (r.ip && r.ip !== 'Tidak diketahui') ipSet[r.ip] = true;
    });
    hasil.ipUnik = Object.keys(ipSet).length;
    hasil.daftar = semua.slice(-KJ_TAMPIL).reverse();   // terbaru di atas
  }

  // Jejak audit: siapa yang membuka log ini (dicatat maksimal 1x per 10 menit per orang)
  try {
    const cache = CacheService.getScriptCache();
    if (!cache.get('kjv_' + akun.absen)) {
      cache.put('kjv_' + akun.absen, '1', 600);
      addLog_(akun.nama, 'Lihat Log Kunjungan', 'Membuka log kunjungan website');
    }
  } catch (e) {}
  return hasil;
}


// =====================================================================
// UPGRADE v2: ENDPOINT ATOMIK (dipakai Optimistic UI di Index.html)
// Setiap fungsi mengubah SATU entri di dalam kunci, bukan menimpa seluruh daftar,
// jadi dua pengurus yang menyimpan bersamaan tidak saling menghapus perubahan.
// Semua mengembalikan nilai terbaru dari server supaya browser bisa menyamakan diri.
// =====================================================================
const JAMKOS_JENIS = ['jamkos', 'ganti'];   // jamkos = jam kosong, ganti = pergantian mapel
const JAMKOS_MAKS_PER_HARI = 12;
const JAMKOS_SIMPAN_HARI = 30;              // data jamkos lebih lama dari ini dibersihkan otomatis
const STATUS_ABSEN_VALID = ['H', 'S', 'I', 'A', 'belum'];

function sesiAksi_(token, izin) {
  const akun = akunDariToken_(token);
  if (!akun) return { galat: { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' } };
  if (izin && !punyaIzin_(akun, izin)) return { galat: { success: false, message: 'Kamu tidak punya izin untuk aksi ini.' } };
  return { akun: akun };
}

// Ubah satu kunci Data_Kelas secara atomik. Panggil hanya di dalam denganKunci_.
// fn(nilaiLama) mengembalikan { nilai } atau { galat: 'pesan' }.
// siapkan(peta) (opsional) dijalankan sebelum menulis, dipakai untuk membersihkan data lama.
function ubahStore_(kunci, tanggal, fn, siapkan) {
  const peta = bacaBerkas_();
  const id = kunci + '|' + (tanggal || '');
  let lama;
  try { lama = JSON.parse(peta[id]); } catch (e) { lama = undefined; }
  const hasil = fn(lama);
  if (hasil.galat) return { galat: hasil.galat };
  peta[id] = JSON.stringify(hasil.nilai);
  if (siapkan) siapkan(peta);
  tulisBerkas_(peta);
  const versi = bacaVersi_();
  versi[kunci] = (Number(versi[kunci]) || 0) + 1;
  tulisVersi_(versi);
  return { nilai: hasil.nilai, versi: versi[kunci] };
}

// Centang / batalkan tugas selesai. Izin sama dengan menyunting tugas ('editor').
function setStatusTugasGAS(token, id, status) {
  return denganKunci_(() => {
    const cek = sesiAksi_(token, 'editor');
    if (cek.galat) return cek.galat;
    const baru = status === 'done' ? 'done' : 'pending';
    let judul = '';
    const r = ubahStore_('tasks', '', daftar => {
      if (!Array.isArray(daftar)) return { galat: 'Data tugas belum ada di server.' };
      let ada = false;
      daftar.forEach(t => {
        if (t && String(t.id) === String(id)) { t.status = baru; judul = String(t.judul || ''); ada = true; }
      });
      return ada ? { nilai: daftar } : { galat: 'Tugas tidak ditemukan (mungkin sudah dihapus).' };
    });
    if (r.galat) return { success: false, message: r.galat };
    addLog_(cek.akun.nama, baru === 'done' ? 'Tugas Selesai' : 'Tugas Dibuka Lagi', judul);
    return { success: true, tasks: r.nilai, versi: r.versi };
  });
}

// Ubah status absensi SATU siswa pada satu tanggal. Izin sama dengan menyimpan absensi ('pengurus').
// key = kode siswa ('S7'); status = H | S | I | A | belum (belum = hapus catatan).
function setAbsensiSiswaGAS(token, tanggal, key, status) {
  return denganKunci_(() => {
    const cek = sesiAksi_(token, 'pengurus');
    if (cek.galat) return cek.galat;
    tanggal = String(tanggal || '');
    key = String(key || '');
    const m = /^S(\d{1,2})$/.exec(key);
    if (!tanggalValid_(tanggal)) return { success: false, message: 'Tanggal tidak valid.' };
    if (!m || Number(m[1]) < 1 || Number(m[1]) > BATAS_SISWA) return { success: false, message: 'Siswa tidak dikenal.' };
    if (STATUS_ABSEN_VALID.indexOf(status) < 0) return { success: false, message: 'Status absensi tidak dikenal.' };
    const r = ubahStore_('attendance', tanggal, hari => {
      const peta = hari && typeof hari === 'object' && !Array.isArray(hari) ? hari : {};
      if (status === 'belum') delete peta[key]; else peta[key] = { status: status };
      return { nilai: peta };
    });
    if (r.galat) return { success: false, message: r.galat };
    addLog_(cek.akun.nama, 'Absensi ' + status, key + ' ' + tanggal);
    return { success: true, tanggal: tanggal, absensi: r.nilai, versi: r.versi };
  });
}

// Tandai satu siswa lunas / belum lunas pada satu periode kas. Izin 'pengurus' (sama dengan kasPeriods).
function setLunasKasGAS(token, periodeId, key, lunas) {
  return denganKunci_(() => {
    const cek = sesiAksi_(token, 'pengurus');
    if (cek.galat) return cek.galat;
    key = String(key || '');
    const m = /^S(\d{1,2})$/.exec(key);
    if (!m || Number(m[1]) < 1 || Number(m[1]) > BATAS_SISWA) return { success: false, message: 'Siswa tidak dikenal.' };
    let judul = '';
    const r = ubahStore_('kasPeriods', '', daftar => {
      if (!Array.isArray(daftar)) return { galat: 'Data kas belum ada di server.' };
      let ada = false;
      daftar.forEach(p => {
        if (!p || String(p.id) !== String(periodeId)) return;
        const set = {};
        (p.paidNisns || []).forEach(k => { set[k] = true; });
        if (lunas) set[key] = true; else delete set[key];
        p.paidNisns = Object.keys(set);
        judul = String(p.title || '');
        ada = true;
      });
      return ada ? { nilai: daftar } : { galat: 'Periode kas tidak ditemukan.' };
    });
    if (r.galat) return { success: false, message: r.galat };
    addLog_(cek.akun.nama, lunas ? 'Kas Lunas' : 'Kas Dibatalkan', judul + ' ' + key);
    return { success: true, kasPeriods: r.nilai, versi: r.versi };
  });
}

// Nama mapel (huruf kecil) yang dikoordinatori akun ini, dibaca dari Koordinator Mapel
function mapelKoordinator_(akun, store) {
  const daftar = Array.isArray(store.subjectCoordinators) ? store.subjectCoordinators : [];
  const nama = String(akun.nama || '').trim().toUpperCase();
  return daftar
    .filter(k => k && (k.members || []).some(x => String(x).trim().toUpperCase() === nama))
    .map(k => String(k.mapel || '').trim().toLowerCase());
}

// Admin / pemegang izin 'koord' boleh semua mapel; koordinator mapel hanya mapelnya sendiri
function bolehJamkos_(akun, mapel, store) {
  if (akun.tamu) return false;
  if (punyaIzin_(akun, 'koord')) return true;
  return mapelKoordinator_(akun, store).indexOf(String(mapel || '').trim().toLowerCase()) > -1;
}

function pangkasJamkos_(peta) {
  const batas = Utilities.formatDate(new Date(Date.now() - JAMKOS_SIMPAN_HARI * 86400000), 'Asia/Jakarta', 'yyyy-MM-dd');
  Object.keys(peta).forEach(id => {
    if (id.indexOf('jamkos|') !== 0) return;
    const tgl = id.slice(7);
    if (tanggalValid_(tgl) && tgl < batas) delete peta[id];
  });
}

// Koordinator Mapel mengumumkan jam kosong / pergantian mapel; tampil sebagai banner live di Beranda semua siswa.
// item = { id?, mapel, jenis: 'jamkos' | 'ganti', pengganti?, jam?, catatan? }
function setJamkosGAS(token, tanggal, item) {
  return denganKunci_(() => {
    const cek = sesiAksi_(token, null);
    if (cek.galat) return cek.galat;
    item = item || {};
    tanggal = String(tanggal || '');
    if (!tanggalValid_(tanggal)) return { success: false, message: 'Tanggal tidak valid.' };
    const mapel = teks_(item.mapel, 40);
    const jenis = JAMKOS_JENIS.indexOf(item.jenis) > -1 ? item.jenis : '';
    const pengganti = teks_(item.pengganti, 40);
    if (!mapel || !jenis) return { success: false, message: 'Mapel dan jenis (jamkos / ganti) wajib diisi.' };
    if (jenis === 'ganti' && !pengganti) return { success: false, message: 'Isi mapel pengganti.' };
    if (!bolehJamkos_(cek.akun, mapel, bacaStore_())) {
      return { success: false, message: 'Hanya Koordinator ' + mapel + ' atau admin yang bisa mengumumkan ini.' };
    }
    const id = /^jk_[A-Za-z0-9]{4,24}$/.test(String(item.id)) ? String(item.id) : 'jk_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    const baru = {
      id: id, mapel: mapel, jenis: jenis,
      pengganti: jenis === 'ganti' ? pengganti : '',
      jam: teks_(item.jam, 20), catatan: teks_(item.catatan, 120),
      oleh: cek.akun.nama, ts: new Date().toISOString()
    };
    const r = ubahStore_('jamkos', tanggal, hari => {
      const items = hari && Array.isArray(hari.items) ? hari.items.slice() : [];
      const i = items.map(x => x.id).indexOf(id);
      if (i > -1) items[i] = baru;
      else if (items.length >= JAMKOS_MAKS_PER_HARI) return { galat: 'Pengumuman jamkos hari ini sudah penuh.' };
      else items.push(baru);
      return { nilai: { items: items } };
    }, pangkasJamkos_);
    if (r.galat) return { success: false, message: r.galat };
    addLog_(cek.akun.nama, jenis === 'jamkos' ? 'Umumkan Jamkos' : 'Umumkan Ganti Mapel', mapel + (pengganti ? ' -> ' + pengganti : ''));
    return { success: true, tanggal: tanggal, jamkos: r.nilai, versi: r.versi, id: id };
  });
}

function hapusJamkosGAS(token, tanggal, id) {
  return denganKunci_(() => {
    const cek = sesiAksi_(token, null);
    if (cek.galat) return cek.galat;
    tanggal = String(tanggal || '');
    if (!tanggalValid_(tanggal)) return { success: false, message: 'Tanggal tidak valid.' };
    const store = bacaStore_();
    let mapel = '';
    const r = ubahStore_('jamkos', tanggal, hari => {
      const items = hari && Array.isArray(hari.items) ? hari.items : [];
      const target = items.filter(x => x && String(x.id) === String(id))[0];
      if (!target) return { galat: 'Pengumuman tidak ditemukan (mungkin sudah dihapus).' };
      if (!bolehJamkos_(cek.akun, target.mapel, store)) return { galat: 'Kamu tidak bisa menghapus pengumuman ini.' };
      mapel = String(target.mapel || '');
      return { nilai: { items: items.filter(x => x !== target) } };
    });
    if (r.galat) return { success: false, message: r.galat };
    addLog_(cek.akun.nama, 'Hapus Jamkos', mapel);
    return { success: true, tanggal: tanggal, jamkos: r.nilai, versi: r.versi };
  });
}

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

// Kolom G "Tema Rahasia": tema yang sudah ditentukan guru. Hanya guru yang pernah menerimanya
// lewat server; siswa tidak pernah mendapat nilai kolom ini. Kolom disembunyikan di Spreadsheet.
function pastikanKolomRahasia_(sh) {
  pastikanUkuran_(sh, 1 + MOTIVASI_JUMLAH, 7);
  if (String(sh.getRange(1, 7).getValue()) !== 'Tema Rahasia') {
    sh.getRange(1, 7).setNumberFormat('@').setValue('Tema Rahasia');
    try { sh.hideColumns(7); } catch (e) {}
  }
}

function siapkanSheetMotivasi_() {
  const sh = ensureSheet_(SHEET_MOTIVASI, ['Absen', 'Nama', 'Tanggal', 'Tema', 'Waktu Acak', 'Diacak Oleh', 'Tema Rahasia']);
  pastikanKolomRahasia_(sh);
  try { sh.hideColumns(7); } catch (e) {}
  const nama = {};
  siswaKelas_().forEach(s => { nama[s.absen] = s.nama; });
  const lama = sh.getLastRow() > 1 ? sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, MOTIVASI_JUMLAH), 7).getValues() : [];
  const rows = [];
  for (let a = 1; a <= MOTIVASI_JUMLAH; a++) {
    const r = lama[a - 1];
    const sama = r && Number(r[0]) === a;
    rows.push([a, nama[a] || (sama ? r[1] : ''), sama ? tglSel_(r[2]) : '', sama ? String(r[3] || '') : '', sama ? String(r[4] || '') : '', sama ? String(r[5] || '') : '', sama ? String(r[6] || '') : '']);
  }
  sh.getRange(2, 1, MOTIVASI_JUMLAH, 7).setNumberFormat('@').setValues(rows);
  return sh;
}

function bacaBarisMotivasi_() {
  const sh = getSS().getSheetByName(SHEET_MOTIVASI);
  const peta = {};
  if (sh && sh.getLastRow() > 1) {
    const kol = Math.min(7, sh.getMaxColumns());
    sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, MOTIVASI_JUMLAH + 20), kol).getValues().forEach(r => {
      const a = Number(r[0]);
      if (a >= 1 && a <= MOTIVASI_JUMLAH) peta[a] = { tanggal: tglSel_(r[2]), tema: String(r[3] || '').trim(), waktu: String(r[4] || ''), oleh: String(r[5] || ''), rahasia: String(r[6] || '').trim() };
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
  const guru = !!(akun && akun.guru);
  const items = [];
  for (let a = 1; a <= MOTIVASI_JUMLAH; a++) {
    const b = baris[a] || {};
    const item = {
      absen: a, nama: nama[a] || ('Absen ' + a),
      tanggal: b.tanggal || bawaan[a] || '', manual: !!b.tanggal,
      tema: b.tema || '', waktu: b.waktu || '', oleh: b.oleh || ''
    };
    if (guru) item.rahasia = b.rahasia || '';   // JANGAN dikirim ke siswa/admin siswa
    items.push(item);
  }
  return {
    success: true, versi: cfg.v, tanggal: tanggalHariIni_(),
    mulai: cfg.mulai, perHari: cfg.perHari, libur: cfg.libur, pool: cfg.pool, acakBuka: cfg.acakBuka,
    bisaKelola: bolehKelolaMotivasi_(akun), bisaRahasia: guru,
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
    // Tema rahasia (ditentukan guru) dipakai bila ada. Bentuk jawabannya SAMA PERSIS dengan acak biasa,
    // jadi dari sisi siswa tampak sebagai hasil acak murni.
    let tema = temaAman_(ini.rahasia);
    if (!tema) {
      if (!cfg.pool.length) return { success: false, message: 'Daftar tema masih kosong.' };
      // utamakan tema yang paling jarang terpakai, supaya sebaran merata
      const pakai = {};
      cfg.pool.forEach(t => { pakai[t] = 0; });
      Object.keys(baris).forEach(a => { if (baris[a].tema && pakai[baris[a].tema] !== undefined) pakai[baris[a].tema]++; });
      const min = Math.min.apply(null, cfg.pool.map(t => pakai[t]));
      const kandidat = cfg.pool.filter(t => pakai[t] === min);
      tema = kandidat[Math.floor(Math.random() * kandidat.length)];
    }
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

// KHUSUS GURU: tentukan tema rahasia per absen (daftar = [{absen, tema}], tema kosong = hapus).
// Tidak dicatat di Log Aktivitas supaya tidak terbaca admin siswa.
function simpanRahasiaMotivasiGAS(token, daftar) {
  return denganKunci_(() => {
    siapMotivasiTanpaKunci_();
    const c = cekAkunMotivasi_(token, false);
    if (c.galat) return c.galat;
    if (!c.akun.guru) return { success: false, message: 'Hanya guru yang bisa mengatur tema rahasia.' };
    const sh = getSS().getSheetByName(SHEET_MOTIVASI) || siapkanSheetMotivasi_();
    pastikanKolomRahasia_(sh);
    const kol = sh.getRange(2, 7, MOTIVASI_JUMLAH, 1).getValues().map(r => [String(r[0] || '')]);
    (Array.isArray(daftar) ? daftar : []).slice(0, MOTIVASI_JUMLAH).forEach(d => {
      const a = absenMotivasiValid_(d && d.absen);
      if (a) kol[a - 1][0] = temaAman_(d.tema);
    });
    sh.getRange(2, 7, MOTIVASI_JUMLAH, 1).setNumberFormat('@').setValues(kol);
    const cfg = bacaCfgMotivasi_();
    simpanCfgMotivasi_(cfg);
    return { success: true, versi: cfg.v, terisi: kol.filter(r => r[0]).length };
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
    if (['tema', 'tanggal', 'semua', 'rahasia'].indexOf(mode) < 0) return { success: false, message: 'Mode tidak dikenal.' };
    if (mode === 'rahasia' && !c.akun.guru) return { success: false, message: 'Hanya guru yang bisa mereset tema rahasia.' };
    const cfg = bacaCfgMotivasi_();
    const sh = getSS().getSheetByName(SHEET_MOTIVASI) || siapkanSheetMotivasi_();
    if (mode === 'tema' || mode === 'semua') sh.getRange(2, 4, MOTIVASI_JUMLAH, 3).setNumberFormat('@').setValue('');
    if (mode === 'tanggal' || mode === 'semua') sh.getRange(2, 3, MOTIVASI_JUMLAH, 1).setNumberFormat('@').setValue('');
    if (mode === 'rahasia') { pastikanKolomRahasia_(sh); sh.getRange(2, 7, MOTIVASI_JUMLAH, 1).setNumberFormat('@').setValue(''); }
    simpanCfgMotivasi_(cfg);
    if (mode !== 'rahasia') addLog_(c.akun.nama, 'Reset Motivasi', mode);
    return { success: true, versi: cfg.v };
  });
}