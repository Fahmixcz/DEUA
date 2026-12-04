// Warna dari sampul lagu untuk latar pemutar penuh. Dua warna: dominan yang hidup (a) dan pendamping (b).
// Membaca piksel butuh gambar yang mengizinkan CORS; bila ditolak, dipakai warna turunan dari judul + artis (stabil per lagu).
const simpan = new Map();

function hsl(h, s, l) { return 'hsl(' + Math.round(h) + ' ' + Math.round(s) + '% ' + Math.round(l) + '%)'; }

export function warnaDariTeks(teks) {
  let h = 2166136261;
  for (let i = 0; i < teks.length; i++) { h ^= teks.charCodeAt(i); h = Math.imul(h, 16777619); }
  const hue = (h >>> 0) % 360;
  return { a: hsl(hue, 70, 55), b: hsl((hue + 40) % 360, 65, 45), dariGambar: false };
}

function rgbKeHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / d) % 6 : (mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
    h *= 60; if (h < 0) h += 360;
  }
  return [h, s, l];
}

// Piksel dikelompokkan per rona (12 kelompok), dibobot kejenuhan; kelompok terkuat = a, terkuat kedua yang berbeda rona = b.
function hitung(img) {
  const n = 32, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data;
  const kel = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
  let rata = [0, 0, 0], total = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const [h, s, l] = rgbKeHsl(d[i], d[i + 1], d[i + 2]);
    total++; rata[0] += d[i]; rata[1] += d[i + 1]; rata[2] += d[i + 2];
    if (l < 0.08 || l > 0.95) continue;
    const bobot = s * s * (1 - Math.abs(l - 0.5)) + 0.0001, k = kel[Math.floor(h / 30) % 12];
    k.w += bobot; k.h += h * bobot; k.s += s * bobot; k.l += l * bobot;
  }
  if (!total) return null;
  const urut = kel.map((k, i) => ({ k: k, i: i })).filter(o => o.k.w > 0).sort((p, q) => q.k.w - p.k.w);
  if (!urut.length || urut[0].k.w < 0.02) {   // gambar nyaris abu-abu: pakai rata-rata saja
    const [h, s, l] = rgbKeHsl(rata[0] / total, rata[1] / total, rata[2] / total);
    return { a: hsl(h, Math.min(25, s * 100), Math.min(60, Math.max(35, l * 100))), b: hsl(h, 15, 40), dariGambar: true };
  }
  const p = urut[0].k, kedua = urut.find(o => { const dh = Math.abs(o.i - urut[0].i); return Math.min(dh, 12 - dh) >= 2; });
  const A = [p.h / p.w, p.s / p.w, p.l / p.w];
  const B = kedua ? [kedua.k.h / kedua.k.w, kedua.k.s / kedua.k.w, kedua.k.l / kedua.k.w] : [(A[0] + 30) % 360, A[1], A[2]];
  const atur = (v, lMin, lMax) => hsl(v[0], Math.min(85, Math.max(35, v[1] * 100)), Math.min(lMax, Math.max(lMin, v[2] * 100)));
  return { a: atur(A, 42, 62), b: atur(B, 35, 55), dariGambar: true };
}

// Mengembalikan { a, b }. Tidak pernah gagal: bila gambar tak terbaca, kembali ke warna dari teks.
export function warnaSampul(lagu) {
  const teks = (lagu.judul || '') + '|' + (lagu.artis || '');
  if (!lagu.cover) return Promise.resolve(warnaDariTeks(teks));
  if (simpan.has(lagu.cover)) return simpan.get(lagu.cover);
  const p = new Promise(ok => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const t = setTimeout(() => ok(warnaDariTeks(teks)), 4000);
    img.onload = () => { clearTimeout(t); try { ok(hitung(img) || warnaDariTeks(teks)); } catch (e) { ok(warnaDariTeks(teks)); } };
    img.onerror = () => { clearTimeout(t); ok(warnaDariTeks(teks)); };
    img.src = lagu.cover;
  });
  simpan.set(lagu.cover, p);
  if (simpan.size > 60) simpan.delete(simpan.keys().next().value);
  return p;
}

// Pasang cahaya ambien pada sebuah elemen (mis. kepala playlist): mengisi --w1 dan --w2 dari sampul.
export function pasangGlow(el, lagu) {
  warnaSampul(lagu).then(w => { if (el && el.isConnected) { el.style.setProperty('--w1', w.a); el.style.setProperty('--w2', w.b); } });
}
