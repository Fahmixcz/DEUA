/**
 * AkunAdmin.gs - login Admin, pendaftaran akun (perlu persetujuan Ketua), persetujuan/penolakan akun.
 * File TAMBAHAN: aman ditempel walau Code.gs-mu sudah punya fungsi yang sama (fungsi bernama sama = yang terakhir dimuat dipakai, isinya identik).
 * Tidak ada data siswa/sandi di sini.
 */
function daftarAdminGAS() {
  const peta = bacaIzin_();
  return { success: true, admin: bacaAkun_().filter(a => !a.tamu && adalahAdmin_(a, peta)).map(a => ({ absen: a.absen, nama: a.nama, jabatan: a.jabatan })) };
}


function getPendaftarGAS(token) {
  const akun = akunDariToken_(token);
  if (!akun) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
  if (!adalahAdmin_(akun)) return { success: false, message: 'Khusus admin.' };
  return { success: true, daftar: bacaAkun_().filter(a => a.menunggu).map(a => ({ absen: a.absen, nama: a.nama })) };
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


