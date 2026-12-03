// Masuk memakai token sesi Deua. Token dibawa aplikasi Deua lewat bagian "#" alamat (tidak dikirim ke server),
// langsung dihapus dari alamat, lalu ditukar dengan token Supabase lewat fungsi deua-login.
import { CONFIG } from './config.js';

const KUNCI = 'dm_sesi';
let sesi = null;

function simpan(s) { try { localStorage.setItem(KUNCI, JSON.stringify(s)); } catch (e) {} }
function hapusSimpanan() { try { localStorage.removeItem(KUNCI); } catch (e) {} }

function muatSimpanan() {
  try {
    const s = JSON.parse(localStorage.getItem(KUNCI) || 'null');
    if (s && s.access_token && s.exp > Date.now() + 60000 && s.pengguna) return s;
  } catch (e) {}
  return null;
}

async function tukar(token) {
  const r = await fetch(CONFIG.SUPABASE_URL + '/functions/v1/deua-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_KEY },
    body: JSON.stringify({ token: token })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(d.error || 'Gagal masuk.');
  return { access_token: d.access_token, exp: Date.now() + d.expires_in * 1000, pengguna: d.pengguna };
}

// Mengembalikan { sesi } bila berhasil masuk, atau { galat } (galat boleh kosong = belum masuk)
export async function mulai() {
  const m = /[#&]token=([^&]+)/.exec(location.hash || '');
  if (m) {
    const token = decodeURIComponent(m[1]);
    history.replaceState(null, '', location.pathname + location.search);
    try { sesi = await tukar(token); simpan(sesi); return { sesi: sesi }; }
    catch (e) { return { galat: e.message }; }
  }
  sesi = muatSimpanan();
  return sesi ? { sesi: sesi } : {};
}

export function sesiSaatIni() { return sesi && sesi.exp > Date.now() ? sesi : null; }
export function keluar() { sesi = null; hapusSimpanan(); }
