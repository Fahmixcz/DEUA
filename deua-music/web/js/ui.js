// Bantuan tampilan: escape, ikon, sampul, toast, dan lembar bawah (bottom sheet).
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const waktu = d => { d = Math.max(0, Math.floor(d || 0)); return Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0'); };

export const IK = {
  cari: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  main: '<path d="M7 4.5v15l12-7.5z"/>',
  jeda: '<rect x="6" y="4.5" width="4.5" height="15" rx="1"/><rect x="13.5" y="4.5" width="4.5" height="15" rx="1"/>',
  next: '<path d="M5 5v14l10-7z"/><rect x="16.5" y="5" width="3" height="14" rx="1.2"/>',
  prev: '<path d="M19 5v14L9 12z"/><rect x="4.5" y="5" width="3" height="14" rx="1.2"/>',
  hati: '<path d="M12 20s-7-4.4-9-9.2C1.8 7.6 4 4.5 7.2 4.5c1.9 0 3.2 1 4.8 2.8 1.6-1.8 2.9-2.8 4.8-2.8 3.2 0 5.4 3.1 4.2 6.3C19 15.6 12 20 12 20z"/>',
  bawah: '<path d="m6 9 6 6 6-6"/>',
  acak: '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/>',
  ulang: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  rumah: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  pustaka: '<path d="M4 5v14"/><path d="M9 5v14"/><path d="m13.5 5.8 4.2-1.2 3 13.7-4.2 1.2z"/>',
  tambah: '<path d="M12 5v14M5 12h14"/>',
  lagi: '<circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/>',
  antrean: '<path d="M4 6h13M4 12h13M4 18h7"/><path d="M16 15.5v5l4.5-2.5z"/>',
  selanjutnya: '<path d="M4 6h10M4 12h6M4 18h6"/><path d="M14 11v8l6-4z"/>',
  hapus: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  kembali: '<path d="m15 5-7 7 7 7"/>',
  tutup: '<path d="M6 6l12 12M18 6 6 18"/>',
  cek: '<path d="m5 12 5 5 9-10"/>',
  lirik: '<path d="M4 6h16M4 11h10M4 16h13"/>',
  bulan: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  bagikan: '<circle cx="18" cy="5.5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="18.5" r="2.6"/><path d="m8.3 10.8 7.4-4M8.3 13.2l7.4 4"/>',
  cekbulat: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
  unduh: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>'
};
const ISI = { main: 1, jeda: 1, next: 1, prev: 1, lagi: 1 };   // ikon yang diisi penuh
export const ikon = (n, isi) => '<svg viewBox="0 0 24 24"' + (isi || ISI[n] ? ' class="isi"' : '') + ' aria-hidden="true">' + IK[n] + '</svg>';
export const cov = (t, kelas) => t && t.cover ? '<img class="' + kelas + '" src="' + esc(t.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<div class="' + kelas + '"></div>';

let tt = 0;
export function kabarKecil(t) {
  const e = document.getElementById('toast');
  if (!e) return;
  e.textContent = t; e.classList.add('tampil');
  clearTimeout(tt); tt = setTimeout(() => e.classList.remove('tampil'), 2600);
}

// ---------------- Lembar bawah ----------------
let lembar = null, jenisLembar = '', fokusAsal = null;
export const jenisSheet = () => jenisLembar;

export function bukaSheet(html, jenis) {
  tutupSheet();
  fokusAsal = document.activeElement;
  lembar = document.createElement('div');
  lembar.className = 'lembar';
  lembar.innerHTML = '<div class="latar"></div><div class="kertas" role="dialog" aria-modal="true" tabindex="-1"></div>';
  lembar.querySelector('.latar').onclick = tutupSheet;
  document.body.appendChild(lembar);
  jenisLembar = jenis || '';
  isiSheet(html);
  lembar.querySelector('.kertas').focus();
  return lembar.querySelector('.kertas');
}

export function isiSheet(html) {
  if (!lembar) return null;
  const k = lembar.querySelector('.kertas');
  k.innerHTML = html;
  return k;
}

export function tutupSheet() {
  if (!lembar) return;
  lembar.remove(); lembar = null; jenisLembar = '';
  if (fokusAsal && fokusAsal.focus && document.contains(fokusAsal)) { try { fokusAsal.focus(); } catch (e) {} }
  fokusAsal = null;
}
export const sheetTerbuka = () => !!lembar;
document.addEventListener('keydown', e => { if (e.key === 'Escape') tutupSheet(); });
