/**
 * Modul API cPanel <-> Apps Script.
 * Fungsi berakhiran "_" tidak bisa dipanggil dari browser lewat google.script.run.
 *
 * Script Properties wajib (Project Settings > Script Properties):
 *   API_TOKEN : token acak, sama dengan 'gas_token' di cPanel
 *   SHEET_ID  : (opsional) spreadsheet lain; kosong = spreadsheet DEUA, tab ApiData
 */
var API_SHEET_NAME = 'ApiData';
var API_HEADERS = ['Waktu', 'Request ID', 'Nama', 'Pesan', 'Data JSON'];

/** GET ?api=1 : cek koneksi saja, tidak membuka data. */
function apiGet_(e) {
  return apiJson_({ ok: true, message: 'API aktif', time: new Date().toISOString() });
}

/** POST ?api=1 : {token, action: "save"|"list", request_id, data:{nama, pesan}} */
function apiPost_(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 20000) return apiError_('BAD_REQUEST', 'Body kosong atau terlalu besar');

    var body;
    try { body = JSON.parse(raw); } catch (err) { return apiError_('BAD_JSON', 'JSON tidak valid'); }
    if (!body || typeof body !== 'object') return apiError_('BAD_JSON', 'JSON harus berupa objek');

    var token = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    if (!token || body.token !== token) return apiError_('UNAUTHORIZED', 'Token salah');

    if (body.action === 'save') return apiSave_(body);
    if (body.action === 'list') return apiList_();
    return apiError_('UNKNOWN_ACTION', 'action harus "save" atau "list"');
  } catch (err) {
    console.error(err && err.stack || err);
    return apiError_('SERVER_ERROR', 'Kesalahan server, cek log Executions');
  }
}

function apiSave_(body) {
  var data = body.data || {};
  var requestId = String(body.request_id || '');
  var nama = typeof data.nama === 'string' ? data.nama.trim() : '';
  var pesan = typeof data.pesan === 'string' ? data.pesan.trim() : '';

  if (!/^[A-Za-z0-9_-]{8,64}$/.test(requestId)) return apiError_('VALIDATION', 'request_id tidak valid');
  if (!nama || nama.length > 100) return apiError_('VALIDATION', 'nama wajib, maksimal 100 karakter');
  if (pesan.length > 2000) return apiError_('VALIDATION', 'pesan maksimal 2000 karakter');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return apiError_('BUSY', 'Server sibuk, coba lagi');
  try {
    var sheet = apiSheet_();
    // request_id yang sama tidak disimpan dua kali (aman saat kirim ulang)
    if (sheet.getLastRow() > 1) {
      var found = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1)
        .createTextFinder(requestId).matchEntireCell(true).matchCase(true).findNext();
      if (found) return apiJson_({ ok: true, duplicate: true, request_id: requestId, row: found.getRow() });
    }
    var row = sheet.getLastRow() + 1;
    sheet.getRange(row, 1, 1, API_HEADERS.length).setValues([[
      new Date(), apiCell_(requestId), apiCell_(nama), apiCell_(pesan), apiCell_(JSON.stringify(data))
    ]]);
    SpreadsheetApp.flush();
    return apiJson_({ ok: true, duplicate: false, request_id: requestId, row: row });
  } finally {
    lock.releaseLock();
  }
}

function apiList_() {
  var sheet = apiSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return apiJson_({ ok: true, items: [] });
  var start = Math.max(2, last - 49); // 50 baris terakhir
  var items = sheet.getRange(start, 1, last - start + 1, 4).getValues().map(function (r) {
    return { waktu: r[0], request_id: r[1], nama: r[2], pesan: r[3] };
  });
  return apiJson_({ ok: true, items: items });
}

function apiSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : getSS();
  var sheet = ss.getSheetByName(API_SHEET_NAME) || ss.insertSheet(API_SHEET_NAME);
  if (sheet.getLastRow() === 0) sheet.appendRow(API_HEADERS);
  return sheet;
}

/** Cegah formula injection di Sheets. */
function apiCell_(s) {
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function apiError_(code, message) {
  return apiJson_({ ok: false, error: { code: code, message: message } });
}

function apiJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
