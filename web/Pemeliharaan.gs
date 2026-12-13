// =====================================================================
// Pemeliharaan.gs - tugas otomatis & alat bantu pemilik website
// Semua fungsi di sini DIJALANKAN MANUAL dari editor Apps Script (pilih fungsi -> Run),
// tidak ada yang aktif sendiri sebelum kamu menjalankan pasangSemuaTrigger().
// =====================================================================
const TRIGGER_TUGAS = ['segarkanCacheApi', 'cadangkanSpreadsheet', 'pangkasLogAktivitas'];
const CADANGAN_FOLDER = 'DEUA Cadangan';
const CADANGAN_SIMPAN = 8;        // simpan 8 salinan terbaru
const LOG_SIMPAN = 5000;          // baris Log_Aktivitas yang dipertahankan

// Jalankan SEKALI: memasang 3 tugas terjadwal (aman dijalankan ulang, tidak membuat dobel).
function pasangSemuaTrigger() {
  hapusSemuaTrigger();
  ScriptApp.newTrigger('segarkanCacheApi').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('cadangkanSpreadsheet').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
  ScriptApp.newTrigger('pangkasLogAktivitas').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
  console.log('Trigger terpasang: ' + daftarTrigger_().join(', '));
}

function hapusSemuaTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (TRIGGER_TUGAS.indexOf(t.getHandlerFunction()) > -1) ScriptApp.deleteTrigger(t);
  });
}

function daftarTrigger_() {
  return ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction()).filter(n => TRIGGER_TUGAS.indexOf(n) > -1);
}

// Tiap 5 menit: ringkasan API dihitung ulang sebelum cache habis, jadi cPanel hampir selalu dapat jawaban instan.
function segarkanCacheApi() {
  apiRingkasCache_(true);
}

// Tiap Minggu 02:00: salinan Spreadsheet ke folder "DEUA Cadangan" di Google Drive, simpan 8 terbaru.
function cadangkanSpreadsheet() {
  const ss = getSS();
  const it = DriveApp.getFoldersByName(CADANGAN_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(CADANGAN_FOLDER);
  const cap = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmm');
  DriveApp.getFileById(ss.getId()).makeCopy('DEUA-cadangan-' + cap, folder);
  const files = [], fi = folder.getFiles();
  while (fi.hasNext()) { const f = fi.next(); if (/^DEUA-cadangan-/.test(f.getName())) files.push(f); }
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated());
  files.slice(CADANGAN_SIMPAN).forEach(f => f.setTrashed(true));
  addLog_('Sistem', 'Cadangan', 'DEUA-cadangan-' + cap);
}

// Tiap Minggu 03:00: Log_Aktivitas dipangkas supaya Spreadsheet tidak penuh (batas 10 juta sel).
function pangkasLogAktivitas() {
  const sheet = getSS().getSheetByName(SHEET_NAMES.LOG);
  if (!sheet) return;
  const lebih = sheet.getLastRow() - 1 - LOG_SIMPAN;
  if (lebih > 0) sheet.deleteRows(2, lebih);
}

// Cek kesehatan: jalankan dari editor, hasilnya muncul di Execution log.
function cekKesehatan() {
  const hasil = { sheet: {}, trigger: daftarTrigger_(), versiWeb: apiVersiWeb_(), masalah: [] };
  Object.keys(SHEET_NAMES).forEach(k => {
    const s = getSS().getSheetByName(SHEET_NAMES[k]);
    hasil.sheet[SHEET_NAMES[k]] = s ? Math.max(0, s.getLastRow() - 1) : 'TIDAK ADA';
  });
  ['Siswa'].forEach(n => { if (hasil.sheet[n] === 'TIDAK ADA') hasil.masalah.push('Sheet ' + n + ' belum ada'); });
  if (hasil.trigger.length < TRIGGER_TUGAS.length) hasil.masalah.push('Trigger belum lengkap: jalankan pasangSemuaTrigger()');
  try { apiRingkasCache_(true); } catch (e) { hasil.masalah.push('API ringkas gagal: ' + e.message); }
  console.log(JSON.stringify(hasil, null, 2));
  return hasil;
}
