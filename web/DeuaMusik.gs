// =====================================================================
// DEUA MUSIC — tombol di portal yang membuka aplikasi musik tanpa login ulang.
// Tempel sebagai file baru di proyek Apps Script, lalu deploy ulang.
// Bergantung pada Code.gs: akunDariToken_, BATAS_SISWA.
//
// SETEL SEKALI: Project Settings (ikon roda gigi) > Script Properties > Add:
//   MUSIK_RAHASIA = (isi persis sama dengan secret MUSIK_RAHASIA di Supabase)
//   MUSIK_URL     = https://deua-music.servercupwaiserv.workers.dev   (opsional; ini nilai bawaan)
// =====================================================================
const MUSIK_URL_BAWAAN = 'https://deua-music.servercupwaiserv.workers.dev';
const MUSIK_BERLAKU = 300; // detik; token sekali buka, server Deua Music menolak lebih dari 600

function musikB64_(b) { return Utilities.base64EncodeWebSafe(b).replace(/=+$/, ''); }

function musikTokenGAS(token) {
  try {
    const a = akunDariToken_(token);
    if (!a) return { success: false, expired: true, message: 'Sesi habis, silakan login lagi.' };
    const props = PropertiesService.getScriptProperties();
    const rahasia = props.getProperty('MUSIK_RAHASIA');
    if (!rahasia) return { success: false, message: 'Deua Music belum disiapkan: isi Script Property MUSIK_RAHASIA.' };
    const base = (props.getProperty('MUSIK_URL') || MUSIK_URL_BAWAAN).replace(/\/+$/, '');
    const now = Math.floor(Date.now() / 1000);
    const header = musikB64_(Utilities.newBlob(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).getBytes());
    const isi = musikB64_(Utilities.newBlob(JSON.stringify({
      aud: 'deua-music', user_id: String(a.absen), nama: String(a.nama || ''), iat: now, exp: now + MUSIK_BERLAKU
    })).getBytes());
    const sig = musikB64_(Utilities.computeHmacSha256Signature(header + '.' + isi, rahasia));
    return { success: true, url: base + '/#token=' + header + '.' + isi + '.' + sig };
  } catch (e) {
    return { success: false, message: 'Gagal menyiapkan Deua Music.' };
  }
}
