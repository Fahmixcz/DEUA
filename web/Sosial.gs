// =====================================================================
// SOSIAL ANTAR SISWA — FILE BARU (Code.gs tidak diubah)
// Fitur: kartu profil, ikuti/pengikut, simpan profil, apresiasi positif,
//        sapaan, blokir, laporan, dan PENGATURAN PRIVASI per siswa.
//
// ATURAN PRIVASI (dipaksa di server, bukan di browser):
//  A. SELALU PRIVAT, tidak pernah dikirim ke siapa pun:
//     sandi, NISN, alamat, nomor HP, tanggal lahir lengkap & umur,
//     log kunjungan/IP, daftar siapa yang menyimpan/memblokir kamu.
//  B. TERLIHAT OLEH SISWA YANG LOGIN (identitas kelas):
//     nama, jabatan, panggilan, foto/avatar sesuai pilihan "Tampil",
//     jumlah postingan, pengikut, mengikuti, apresiasi.
//  C. PILIHAN PEMILIK (bawaan MATI): bio, hobi, Instagram,
//     tanggal+bulan ulang tahun (tanpa tahun), daftar pengikut, siapa boleh menyapa.
//  Pengunjung tanpa login tidak bisa melihat profil sosial sama sekali.
//  Menfess anonim tidak pernah dihubungkan ke profil.
//
// Sheet baru (dibuat otomatis): Sosial_Relasi, Sosial_Privasi, Sosial_Sapaan
// Fungsi berakhiran "_" tidak bisa dipanggil dari browser.
// =====================================================================

const SHEET_SOS_RELASI = 'Sosial_Relasi';
const HEADER_SOS_RELASI = ['Jenis', 'Dari', 'Ke', 'Waktu', 'Info'];   // Jenis: ikuti | simpan | apresiasi | blokir
const SHEET_SOS_PRIVASI = 'Sosial_Privasi';
const HEADER_SOS_PRIVASI = ['Absen', 'DataJSON'];
const SHEET_SOS_SAPAAN = 'Sosial_Sapaan';
const HEADER_SOS_SAPAAN = ['ID', 'Dari', 'Ke', 'Isi', 'Waktu', 'Dibaca'];

const SOS_TAG = ['Ramah', 'Kreatif', 'Rajin', 'Suka membantu', 'Lucu', 'Inspiratif'];   // apresiasi hanya yang positif
const SOS_MAKS_TAG = 3;          // maksimal apresiasi dari 1 orang ke 1 orang
const SOS_MAKS_SAPAAN = 140;
const SOS_MAKS_BARIS_SAPAAN = 3000;   // lebih dari ini -> baris terlama dihapus otomatis
const SOS_POTONG_SAPAAN = 500;
const SOS_WARNA = ['hijau', 'biru', 'ungu', 'jingga', 'pink', 'malam'];
const SOS_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const SOS_KASAR = ['anjing', 'anjir', 'anjay', 'anying', 'babi', 'bangsat', 'bgst', 'kontol', 'kntl', 'memek', 'jembut', 'ngentot', 'entot',
  'tolol', 'goblok', 'goblog', 'gblk', 'idiot', 'bego', 'bodoh', 'koplok', 'tai', 'taik', 'asu', 'kampret', 'brengsek', 'bajingan', 'keparat',
  'setan', 'iblis', 'jancok', 'jancuk', 'perek', 'lonte', 'pelacur', 'jablay', 'sundala', 'pukimak', 'pantek', 'kimak', 'pepek', 'bokep', 'porno',
  'colmek', 'coli', 'sange', 'horny', 'sinting', 'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'slut', 'whore'];

// ---------------------------------------------------------------------
// Pembantu umum
// ---------------------------------------------------------------------
function sosGagal_(pesan) { return { success: false, message: pesan }; }

// Hanya siswa kelas (ID 1-40). Akun Non-Siswa / Tamu (ID 41+) sengaja dikeluarkan dari sistem sosial:
// mereka orang luar, jadi tidak boleh melihat profil, menyapa, atau diikuti siswa.
function sosSemuaSiswa_() {
  return bacaAkun_().filter(a => !a.tamu && a.absen <= BATAS_SISWA);
}

function sosSiswa_(absen) {
  const a = cariAkun_(absen);
  return a && !a.tamu && a.absen <= BATAS_SISWA ? a : null;
}

function sosSesi_(token, fn) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (akun.tamu || akun.absen > BATAS_SISWA) return sosGagal_('Fitur Teman khusus siswa kelas DEUA.');
  return fn(akun);
}

function sosSesiTulis_(token, fn) { return denganKunci_(() => sosSesi_(token, fn)); }

function sosBatas_(kunci, maks, detik) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(kunci) || 0);
  if (n >= maks) return false;
  cache.put(kunci, String(n + 1), detik);
  return true;
}

// Hanya memeriksa (tidak menambah hitungan)
function sosBatasPenuh_(kunci, maks) {
  return Number(CacheService.getScriptCache().get(kunci) || 0) >= maks;
}

function sosKasar_(teks) {
  const t = String(teks || '');
  return SOS_KASAR.some(kata => {
    const pola = kata.split('').map(c => c + '[\\s._-]*').join('');
    return new RegExp('\\b' + pola + '\\b', 'i').test(t);
  });
}

// ---------------------------------------------------------------------
// Relasi (ikuti / simpan / apresiasi / blokir)
// ---------------------------------------------------------------------
function sosRelasi_() {
  const sheet = getSS().getSheetByName(SHEET_SOS_RELASI);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues().map((r, i) => ({
    baris: i + 2, jenis: String(r[0]), dari: Number(r[1]), ke: Number(r[2]), waktu: Number(r[3]) || 0, info: String(r[4] || '')
  }));
}

function sosAda_(rel, jenis, dari, ke) {
  return rel.some(r => r.jenis === jenis && r.dari === dari && r.ke === ke);
}

// Nyalakan/matikan satu relasi. true = sekarang aktif.
function sosTogel_(jenis, dari, ke, info) {
  const sheet = ensureSheet_(SHEET_SOS_RELASI, HEADER_SOS_RELASI);
  const ada = sosRelasi_().find(r => r.jenis === jenis && r.dari === dari && r.ke === ke && r.info === (info || ''));
  if (ada) { sheet.deleteRow(ada.baris); return false; }
  sheet.appendRow([jenis, dari, ke, Date.now(), info || '']);
  return true;
}

function sosHapusBaris_(daftarBaris) {
  const sheet = getSS().getSheetByName(SHEET_SOS_RELASI);
  if (!sheet) return;
  daftarBaris.sort((a, b) => b - a).forEach(b => sheet.deleteRow(b));
}

// ---------------------------------------------------------------------
// Privasi & tampilan kartu (per siswa)
// ---------------------------------------------------------------------
// Bawaan privasi siswa baru (sesuai aturan C di kepala file: semua MATI sampai pemilik menyalakannya).
// Mau lebih longgar? Ubah di sini, mis. SOS_BAWAAN_SAPA = 'teman'.
const SOS_BAWAAN_SAPA = 'tutup';   // 'semua' | 'teman' | 'tutup'

function sosPrivasiBersih_(p) {
  p = p || {};
  return {
    bio: p.bio === true,
    hobi: p.hobi === true,
    instagram: p.instagram === true,
    ultah: p.ultah === true,
    ultahKelas: p.ultahKelas !== false,   // pengingat ulang tahun untuk teman sekelas (bawaan NYALA, bisa dimatikan pemilik)
    daftar: p.daftar === true,
    sapa: ['semua', 'teman', 'tutup'].indexOf(p.sapa) > -1 ? p.sapa : SOS_BAWAAN_SAPA,
    gaya: p.gaya === 'bersih' ? 'bersih' : 'warna',
    warna: SOS_WARNA.indexOf(p.warna) > -1 ? p.warna : 'hijau',
    lihat: Number(p.lihat) || 0
  };
}

function sosBacaPrivasi_(absen) {
  const sheet = getSS().getSheetByName(SHEET_SOS_PRIVASI);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (Number(rows[i][0]) === absen) {
        try { return sosPrivasiBersih_(JSON.parse(rows[i][1])); } catch (e) { break; }
      }
    }
  }
  return sosPrivasiBersih_({});
}

function sosTulisPrivasi_(absen, pv) {
  const sheet = ensureSheet_(SHEET_SOS_PRIVASI, HEADER_SOS_PRIVASI);
  let baris = 0;
  if (sheet.getLastRow() > 1) {
    const a = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < a.length; i++) { if (Number(a[i][0]) === absen) { baris = i + 2; break; } }
  }
  if (!baris) baris = sheet.getLastRow() + 1;
  sheet.getRange(baris, 1, 1, 2).setValues([[absen, JSON.stringify(sosPrivasiBersih_(pv))]]);
}

// ---------------------------------------------------------------------
// Statistik
// ---------------------------------------------------------------------
function sosHitungPostingan_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('sos_post');
  if (c) { try { return JSON.parse(c); } catch (e) {} }
  const hasil = {}, dariNama = {};
  bacaAkun_().forEach(a => { dariNama[a.nama] = a.absen; });
  const tambah = a => { a = Number(a); if (a) hasil[a] = (hasil[a] || 0) + 1; };
  bacaFavorit_().forEach(p => tambah(p.authorAbsen || dariNama[p.authorName]));
  const sg = getSS().getSheetByName(SHEET_GALERI);
  if (sg && sg.getLastRow() > 1) {
    sg.getRange(2, 2, sg.getLastRow() - 1, 1).getValues().forEach(r => {
      try { const m = JSON.parse(r[0]); tambah(m.authorAbsen || dariNama[m.author]); } catch (e) {}
    });
  }
  cache.put('sos_post', JSON.stringify(hasil), 120);
  return hasil;
}

function sosUltah_(tgl) {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(tgl || ''));
  return m ? Number(m[2]) + ' ' + SOS_BULAN[Number(m[1]) - 1] : '';   // tanggal & bulan saja, TANPA tahun
}

// ---------------------------------------------------------------------
// Membangun profil yang boleh dilihat 'viewer'. Semua penyaringan ada di sini.
// ---------------------------------------------------------------------
function sosBolehSapa_(rel, pv, viewer, target) {
  if (viewer.absen === target.absen) return false;
  if (sosAda_(rel, 'blokir', viewer.absen, target.absen) || sosAda_(rel, 'blokir', target.absen, viewer.absen)) return false;
  const teman = sosAda_(rel, 'ikuti', viewer.absen, target.absen) && sosAda_(rel, 'ikuti', target.absen, viewer.absen);
  return pv.sapa === 'semua' || (pv.sapa === 'teman' && teman);
}

function sosBangunProfil_(viewer, target) {
  const rel = sosRelasi_();
  const sendiri = viewer.absen === target.absen;
  const dasar = { absen: target.absen, nama: target.nama, jabatan: target.jabatan, sendiri: sendiri };

  // Kalau target memblokir viewer: hanya nama; tanpa statistik & tombol. Alasannya tidak diberitahukan.
  if (!sendiri && sosAda_(rel, 'blokir', target.absen, viewer.absen)) { dasar.terbatas = true; return dasar; }

  const pr = bacaProfil_(target), pv = sosBacaPrivasi_(target.absen), post = sosHitungPostingan_();
  const buka = (bendera, nilai) => ((sendiri || pv[bendera]) && nilai) ? nilai : '';
  const apr = rel.filter(r => r.jenis === 'apresiasi' && r.ke === target.absen);
  const perTag = {};
  apr.forEach(r => { perTag[r.info] = (perTag[r.info] || 0) + 1; });
  const dia = sosAda_(rel, 'ikuti', target.absen, viewer.absen), saya = sosAda_(rel, 'ikuti', viewer.absen, target.absen);

  const out = Object.assign(dasar, {
    handle: '@' + (String(pr.panggilan || target.nama.split(' ')[0]).toLowerCase().replace(/[^a-z0-9._]/g, '') || ('siswa' + target.absen)),
    panggilan: pr.panggilan,
    bio: buka('bio', pr.bio),
    hobi: buka('hobi', pr.hobi),
    instagram: buka('instagram', pr.instagram),
    ultah: buka('ultah', sosUltah_(pr.tanggalLahir)),
    gaya: pv.gaya, warna: pv.warna,
    sampul: String(pr.sampul || ''),
    stat: {
      pengikut: rel.filter(r => r.jenis === 'ikuti' && r.ke === target.absen).length,
      mengikuti: rel.filter(r => r.jenis === 'ikuti' && r.dari === target.absen).length,
      postingan: post[target.absen] || 0,
      apresiasi: apr.length
    },
    apresiasi: { perTag: perTag, saya: apr.filter(r => r.dari === viewer.absen).map(r => r.info) },
    sayaIkuti: saya, diaIkuti: dia, teman: saya && dia,
    tersimpan: sosAda_(rel, 'simpan', viewer.absen, target.absen),
    sayaBlokir: sosAda_(rel, 'blokir', viewer.absen, target.absen),
    bolehSapa: sosBolehSapa_(rel, pv, viewer, target),
    daftarTerbuka: sendiri || pv.daftar
  });
  if (sendiri) {
    out.privasi = pv;
    out.jumlah = {
      tersimpan: rel.filter(r => r.jenis === 'simpan' && r.dari === viewer.absen).length,
      diblokir: rel.filter(r => r.jenis === 'blokir' && r.dari === viewer.absen).length
    };
  }
  return out;
}

function sosItemOrang_(viewer, daftarAbsen, rel) {
  const akun = sosSemuaSiswa_();
  const memblokirSaya = {};
  rel.filter(r => r.jenis === 'blokir' && r.ke === viewer.absen).forEach(r => { memblokirSaya[r.dari] = true; });
  const unik = {};
  return daftarAbsen.filter(a => a !== viewer.absen && !memblokirSaya[a] && !unik[a] && (unik[a] = true))
    .map(a => akun.find(x => x.absen === a)).filter(Boolean).map(a => {
      const saya = sosAda_(rel, 'ikuti', viewer.absen, a.absen), dia = sosAda_(rel, 'ikuti', a.absen, viewer.absen);
      return {
        absen: a.absen, nama: a.nama, jabatan: a.jabatan, sayaIkuti: saya, diaIkuti: dia, teman: saya && dia,
        pengikut: rel.filter(r => r.jenis === 'ikuti' && r.ke === a.absen).length
      };
    });
}

// ---------------------------------------------------------------------
// FUNGSI YANG DIPANGGIL BROWSER (semua wajib login)
// ---------------------------------------------------------------------
function sosialProfilGAS(token, absen) {
  return sosSesi_(token, viewer => {
    const target = sosSiswa_(absen);
    if (!target) return sosGagal_('Profil tidak ditemukan.');
    const profil = sosBangunProfil_(viewer, target);
    const kartu = profil.terbatas ? null : bacaKartu_({ [target.absen]: true })[target.absen] || null;
    return { success: true, profil: profil, kartu: kartu };
  });
}

function sosialDirektoriGAS(token) {
  return sosSesi_(token, viewer => {
    const rel = sosRelasi_();
    const semua = sosSemuaSiswa_().map(a => a.absen);
    return { success: true, daftar: sosItemOrang_(viewer, semua, rel) };
  });
}

function sosialDaftarGAS(token, absen, jenis) {
  return sosSesi_(token, viewer => {
    absen = Number(absen);
    if (!sosSiswa_(absen)) return sosGagal_('Profil tidak ditemukan.');
    const sendiri = viewer.absen === absen;
    const umum = ['pengikut', 'mengikuti'].indexOf(jenis) > -1, pribadi = ['tersimpan', 'diblokir'].indexOf(jenis) > -1;
    if (!umum && !(pribadi && sendiri)) return sosGagal_('Daftar tidak tersedia.');
    if (!sendiri && !sosBacaPrivasi_(absen).daftar) return sosGagal_('Pemilik profil menyembunyikan daftar ini.');
    const rel = sosRelasi_();
    if (!sendiri && sosAda_(rel, 'blokir', absen, viewer.absen)) return sosGagal_('Daftar tidak tersedia.');
    let ids;
    if (jenis === 'pengikut') ids = rel.filter(r => r.jenis === 'ikuti' && r.ke === absen).map(r => r.dari);
    else if (jenis === 'mengikuti') ids = rel.filter(r => r.jenis === 'ikuti' && r.dari === absen).map(r => r.ke);
    else ids = rel.filter(r => r.jenis === (jenis === 'tersimpan' ? 'simpan' : 'blokir') && r.dari === absen).map(r => r.ke);
    // daftar blokir milik sendiri boleh memuat orang yang sudah diblokir
    const hasil = jenis === 'diblokir'
      ? ids.map(a => sosSiswa_(a)).filter(Boolean).map(a => ({ absen: a.absen, nama: a.nama, jabatan: a.jabatan }))
      : sosItemOrang_(viewer, ids, rel);
    return { success: true, daftar: hasil };
  });
}

function sosialIkutiGAS(token, absen) {
  return sosSesiTulis_(token, viewer => {
    absen = Number(absen);
    const target = sosSiswa_(absen);
    if (!target || absen === viewer.absen) return sosGagal_('Tidak bisa mengikuti akun ini.');
    const rel = sosRelasi_();
    if (sosAda_(rel, 'blokir', viewer.absen, absen) || sosAda_(rel, 'blokir', absen, viewer.absen)) return sosGagal_('Aksi tidak tersedia.');
    if (!sosAda_(rel, 'ikuti', viewer.absen, absen) && !sosBatas_('sos_ikuti_' + viewer.absen, 40, 600)) {
      return sosGagal_('Terlalu banyak aksi ikuti. Coba lagi beberapa menit lagi.');
    }
    sosTogel_('ikuti', viewer.absen, absen, '');
    return { success: true, profil: sosBangunProfil_(viewer, target) };
  });
}

function sosialSimpanGAS(token, absen) {
  return sosSesiTulis_(token, viewer => {
    absen = Number(absen);
    const target = sosSiswa_(absen);
    if (!target || absen === viewer.absen) return sosGagal_('Tidak bisa menyimpan akun ini.');
    const rel = sosRelasi_();
    // Membatalkan simpan selalu boleh; menyimpan baru tidak boleh bila ada blokir.
    if (!sosAda_(rel, 'simpan', viewer.absen, absen) &&
        (sosAda_(rel, 'blokir', viewer.absen, absen) || sosAda_(rel, 'blokir', absen, viewer.absen))) return sosGagal_('Aksi tidak tersedia.');
    sosTogel_('simpan', viewer.absen, absen, '');
    return { success: true, profil: sosBangunProfil_(viewer, target) };
  });
}

function sosialApresiasiGAS(token, absen, tag) {
  return sosSesiTulis_(token, viewer => {
    absen = Number(absen); tag = String(tag || '');
    const target = sosSiswa_(absen);
    if (!target || absen === viewer.absen) return sosGagal_('Tidak bisa memberi apresiasi ke diri sendiri.');
    if (SOS_TAG.indexOf(tag) < 0) return sosGagal_('Apresiasi tidak dikenal.');
    const rel = sosRelasi_();
    if (sosAda_(rel, 'blokir', viewer.absen, absen) || sosAda_(rel, 'blokir', absen, viewer.absen)) return sosGagal_('Aksi tidak tersedia.');
    const milikku = rel.filter(r => r.jenis === 'apresiasi' && r.dari === viewer.absen && r.ke === absen);
    const sudah = milikku.some(r => r.info === tag);
    if (!sudah && milikku.length >= SOS_MAKS_TAG) return sosGagal_('Maksimal ' + SOS_MAKS_TAG + ' apresiasi untuk satu teman.');
    sosTogel_('apresiasi', viewer.absen, absen, tag);
    return { success: true, profil: sosBangunProfil_(viewer, target) };
  });
}

function sosialBlokirGAS(token, absen) {
  return sosSesiTulis_(token, viewer => {
    absen = Number(absen);
    const target = sosSiswa_(absen);
    if (!target || absen === viewer.absen) return sosGagal_('Tidak bisa memblokir akun ini.');
    const rel = sosRelasi_();
    if (sosAda_(rel, 'blokir', viewer.absen, absen)) {
      sosTogel_('blokir', viewer.absen, absen, '');            // buka blokir
    } else {
      // blokir: putuskan ikuti kedua arah, hapus simpan & apresiasi di antara keduanya
      const hapus = rel.filter(r =>
        (r.jenis === 'ikuti' || r.jenis === 'apresiasi') && ((r.dari === viewer.absen && r.ke === absen) || (r.dari === absen && r.ke === viewer.absen))
        || (r.jenis === 'simpan' && r.dari === viewer.absen && r.ke === absen)).map(r => r.baris);
      sosHapusBaris_(hapus);
      sosTogel_('blokir', viewer.absen, absen, '');
    }
    return { success: true, profil: sosBangunProfil_(viewer, target) };
  });
}

function sosialPrivasiGAS(token) {
  return sosSesi_(token, viewer => ({ success: true, privasi: sosBacaPrivasi_(viewer.absen) }));
}

function sosialSimpanPrivasiGAS(token, input) {
  return sosSesiTulis_(token, viewer => {
    const lama = sosBacaPrivasi_(viewer.absen);
    const baru = sosPrivasiBersih_(Object.assign({}, input || {}, { lihat: lama.lihat }));
    sosTulisPrivasi_(viewer.absen, baru);
    ultahBuangCache_();
    addLog_(viewer.nama, 'Ubah Privasi Profil', 'Memperbarui pengaturan privasi');
    return { success: true, profil: sosBangunProfil_(viewer, viewer) };
  });
}

function sosialSapaGAS(token, absen, isi) {
  return sosSesiTulis_(token, viewer => {
    absen = Number(absen);
    const target = sosSiswa_(absen);
    if (!target || absen === viewer.absen) return sosGagal_('Tidak bisa mengirim sapaan ke akun ini.');
    const teks = teks_(isi, SOS_MAKS_SAPAAN).replace(/\s+/g, ' ');
    if (teks.length < 2) return sosGagal_('Tulis sapaan minimal 2 karakter.');
    if (/(https?:\/\/|www\.|\.com\b|\.id\b|wa\.me|t\.me|@[a-z0-9_.]{3,})/i.test(teks)) return sosGagal_('Demi keamanan, jangan kirim link atau akun lewat sapaan.');
    if (/\d[\d\s.\-]{7,}\d/.test(teks)) return sosGagal_('Demi keamanan, jangan kirim nomor telepon lewat sapaan.');
    if (sosKasar_(teks)) return sosGagal_('Sapaan mengandung kata yang tidak pantas.');
    const rel = sosRelasi_();
    if (!sosBolehSapa_(rel, sosBacaPrivasi_(absen), viewer, target)) return sosGagal_('Teman ini sedang tidak menerima sapaan.');
    // Urutan penting: percobaan yang ditolak tidak boleh menghabiskan jatah sapaan pengirim.
    if (sosBatasPenuh_('sos_sapa_' + viewer.absen, 8)) return sosGagal_('Terlalu banyak sapaan. Coba lagi 10 menit lagi.');
    if (!sosBatas_('sos_sapa_' + viewer.absen + '_' + absen, 1, 120)) return sosGagal_('Tunggu 2 menit sebelum menyapa orang yang sama lagi.');
    sosBatas_('sos_sapa_' + viewer.absen, 8, 600);
    const shSapa = ensureSheet_(SHEET_SOS_SAPAAN, HEADER_SOS_SAPAAN);
    // Awalan ' membuat Spreadsheet menyimpan isi sebagai teks, bukan rumus (mis. =Siswa!E2).
    const teksSel = /^[=+\-@']/.test(teks) ? "'" + teks : teks;
    shSapa.appendRow(['sp_' + Utilities.getUuid(), viewer.absen, absen, teksSel, Date.now(), 0]);
    if (shSapa.getLastRow() > SOS_MAKS_BARIS_SAPAAN + 1) shSapa.deleteRows(2, SOS_POTONG_SAPAAN);   // buang yang terlama
    return { success: true, message: 'Sapaan terkirim ke ' + target.nama.split(' ')[0] + '.' };
  });
}

function sosSapaanSaya_(absen) {
  const sheet = getSS().getSheetByName(SHEET_SOS_SAPAAN);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues();
  const hasil = [];
  for (let i = rows.length - 1; i >= 0 && hasil.length < 50; i--) {
    const r = rows[i];
    if (Number(r[2]) === absen) hasil.push({ id: String(r[0]), dari: Number(r[1]), isi: String(r[3]), waktu: Number(r[4]) || 0, dibaca: Number(r[5]) === 1, baris: i + 2 });
  }
  return hasil;
}

function sosialKotakMasukGAS(token) {
  return sosSesi_(token, akun => {
    const nama = {};
    bacaAkun_().forEach(a => { nama[a.absen] = a.nama; });
    const rel = sosRelasi_(), pv = sosBacaPrivasi_(akun.absen);
    const sembunyi = {};   // tidak menampilkan orang yang saling memblokir
    rel.filter(r => r.jenis === 'blokir' && (r.dari === akun.absen || r.ke === akun.absen)).forEach(r => { sembunyi[r.dari === akun.absen ? r.ke : r.dari] = true; });
    const sapaan = sosSapaanSaya_(akun.absen).filter(s => !sembunyi[s.dari])
      .map(s => ({ id: s.id, dari: s.dari, nama: nama[s.dari] || '', isi: s.isi, waktu: s.waktu, dibaca: s.dibaca }));
    const aktivitas = rel.filter(r => r.ke === akun.absen && (r.jenis === 'ikuti' || r.jenis === 'apresiasi') && !sembunyi[r.dari])
      .sort((a, b) => b.waktu - a.waktu).slice(0, 30)
      .map(r => ({ jenis: r.jenis, dari: r.dari, nama: nama[r.dari] || '', info: r.info, waktu: r.waktu, baru: r.waktu > pv.lihat }));
    return {
      success: true, sapaan: sapaan, aktivitas: aktivitas,
      belumDibaca: { sapaan: sapaan.filter(s => !s.dibaca).length, aktivitas: aktivitas.filter(a => a.baru).length }
    };
  });
}

function sosialRingkasGAS(token) {
  return sosSesi_(token, akun => {
    const pv = sosBacaPrivasi_(akun.absen);
    const sapaan = sosSapaanSaya_(akun.absen).filter(s => !s.dibaca).length;
    const aktivitas = sosRelasi_().filter(r => r.ke === akun.absen && (r.jenis === 'ikuti' || r.jenis === 'apresiasi') && r.waktu > pv.lihat).length;
    return { success: true, sapaan: sapaan, aktivitas: aktivitas };
  });
}

function sosialTandaiGAS(token) {
  return sosSesiTulis_(token, akun => {
    const sheet = getSS().getSheetByName(SHEET_SOS_SAPAAN);
    if (sheet && sheet.getLastRow() > 1) {
      const n = sheet.getLastRow() - 1;
      const ke = sheet.getRange(2, 3, n, 1).getValues(), dibaca = sheet.getRange(2, 6, n, 1).getValues();
      let ubah = false;
      for (let i = 0; i < n; i++) { if (Number(ke[i][0]) === akun.absen && Number(dibaca[i][0]) !== 1) { dibaca[i][0] = 1; ubah = true; } }
      if (ubah) sheet.getRange(2, 6, n, 1).setValues(dibaca);
    }
    const pv = sosBacaPrivasi_(akun.absen);
    pv.lihat = Date.now();
    sosTulisPrivasi_(akun.absen, pv);
    return { success: true };
  });
}

function sosCariSapaan_(id, absenPenerima) {
  const sheet = getSS().getSheetByName(SHEET_SOS_SAPAAN);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id) && Number(rows[i][2]) === absenPenerima) return { sheet: sheet, baris: i + 2, dari: Number(rows[i][1]), isi: String(rows[i][3]) };
  }
  return null;
}

function sosialHapusSapaanGAS(token, id) {
  return sosSesiTulis_(token, akun => {
    const s = sosCariSapaan_(id, akun.absen);
    if (!s) return sosGagal_('Sapaan tidak ditemukan.');
    s.sheet.deleteRow(s.baris);
    return { success: true };
  });
}

// Laporan dicatat di sheet Log (bisa dibaca admin). Sapaan yang dilaporkan otomatis dihapus dari kotak masuk pelapor.
function sosialLaporGAS(token, id) {
  return sosSesiTulis_(token, akun => {
    const s = sosCariSapaan_(id, akun.absen);
    if (!s) return sosGagal_('Sapaan tidak ditemukan.');
    const pengirim = sosSiswa_(s.dari);
    addLog_(akun.nama, 'Laporan Sapaan', 'Dari ' + (pengirim ? pengirim.nama : s.dari) + ': ' + s.isi.slice(0, 140));
    s.sheet.deleteRow(s.baris);
    return { success: true, message: 'Laporan terkirim ke admin kelas.' };
  });
}

// =====================================================================
// PENGINGAT ULANG TAHUN (hanya untuk yang sudah login)
// Dasar: tanggal lahir di Profil_Siswa. Yang dikirim ke teman HANYA nama + "tanggal bulan" (tanpa tahun & umur)
// dan hanya untuk siswa yang tidak mematikan "Pengingat ulang tahun" di Privasi (bawaan: nyala).
// Pengunjung tanpa login tidak pernah menerima data ini.
// =====================================================================
const ULTAH_JENDELA = 366;  // seluruh kalender setahun; banner di Beranda hanya memakai H-7 (diatur di browser)

function ultahBuangCache_() {
  try { CacheService.getScriptCache().remove('ultah_' + tanggalHariIni_()); } catch (e) {}
}

// Hari ke depan sampai ulang tahun berikutnya (0 = hari ini). 29 Feb dirayakan 28 Feb di tahun non-kabisat.
function ultahSelisih_(bulan, tgl, hariIni) {
  const th = Number(hariIni.slice(0, 4));
  const kabisat = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const tglEf = y => (bulan === 2 && tgl === 29 && !kabisat(y)) ? 28 : tgl;
  const msHari = 86400000;
  const awal = Date.UTC(th, Number(hariIni.slice(5, 7)) - 1, Number(hariIni.slice(8, 10)));
  let t = Date.UTC(th, bulan - 1, tglEf(th));
  if (t < awal) t = Date.UTC(th + 1, bulan - 1, tglEf(th + 1));
  return Math.round((t - awal) / msHari);
}

function ultahDaftar_() {
  const hariIni = tanggalHariIni_();
  const cache = CacheService.getScriptCache();
  const kunci = 'ultah_' + hariIni;
  try { const hit = cache.get(kunci); if (hit) return JSON.parse(hit); } catch (e) {}

  const hasil = [];
  const sheet = getSS().getSheetByName(SHEET_PROFIL);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    const matikan = {};
    const sp = getSS().getSheetByName(SHEET_SOS_PRIVASI);
    if (sp && sp.getLastRow() > 1) {
      sp.getRange(2, 1, sp.getLastRow() - 1, 2).getValues().forEach(r => {
        try { if (JSON.parse(r[1]).ultahKelas === false) matikan[Number(r[0])] = true; } catch (e) {}
      });
    }
    const nama = {};
    sosSemuaSiswa_().forEach(a => { nama[a.absen] = a.nama; });
    rows.forEach(r => {
      const absen = Number(r[0]);
      if (!absen || !nama[absen] || matikan[absen]) return;
      const tgl = r[3] instanceof Date ? Utilities.formatDate(r[3], 'Asia/Jakarta', 'yyyy-MM-dd') : String(r[3] || '').trim();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tgl);
      if (!m) return;
      const bulan = Number(m[2]), hari = Number(m[3]);
      const selisih = ultahSelisih_(bulan, hari, hariIni);
      if (selisih > ULTAH_JENDELA) return;
      hasil.push({ absen: absen, nama: nama[absen], selisih: selisih, tanggal: hari + ' ' + SOS_BULAN[bulan - 1] });
    });
    hasil.sort((a, b) => a.selisih - b.selisih || a.absen - b.absen);
  }
  try { cache.put(kunci, JSON.stringify(hasil), 1800); } catch (e) {}
  return hasil;
}

function ultahKelasGAS(token) {
  return sosSesi_(token, akun => {
    const hariIni = tanggalHariIni_();
    const semua = ultahDaftar_();
    // ulang tahun saya sendiri: selalu diketahui pemiliknya, walau pengingat untuk teman dimatikan
    let saya = false;
    const pr = bacaProfil_(akun);
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(pr.tanggalLahir || '');
    if (m) saya = ultahSelisih_(Number(m[1]), Number(m[2]), hariIni) === 0;
    return { success: true, tanggal: hariIni, saya: saya, daftar: semua, jendela: ULTAH_JENDELA };
  });
}
