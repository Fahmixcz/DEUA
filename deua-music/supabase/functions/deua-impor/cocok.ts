// Logika murni (tanpa jaringan): membaca sumber impor, menormalkan teks, dan menilai kecocokan lagu.
// Dipakai fungsi Edge deua-impor dan diuji di Node.

export interface LaguAsal { judul: string; artis: string; durasi?: number | null; isrc?: string | null; cover?: string | null }
export interface Kandidat {
  sumber: "deua" | "audius" | "jamendo"; idSumber: string; judul: string; artis: string;
  durasi: number; cover: string; url: string; lisensi: string; isrc?: string | null; laguId?: number; skor?: number;
}
export interface Hasil { status: "cocok" | "mungkin" | "tidak"; metode: "isrc" | "teks" | null; skor: number; hasil: Kandidat | null; kandidat: Kandidat[] }

export const MAKS_LAGU = 500;

// ---------------------------------------------------------------- normalisasi
const BISING = /\b(official (music )?(video|audio|lyric video|visuali[sz]er)|lyrics? video|lyrics?|music video|audio only|video clip|hd|hq|4k|mv|remaster(ed)?( \d{4})?|\d{4} remaster(ed)?|mono|stereo|explicit|radio edit|single version|album version)\b/g;

export function normal(s: string): string {
  let t = (s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  t = t.replace(/\([^)]*\)|\[[^\]]*\]/g, " ");                 // isi kurung: (feat. X), [Official Video], (Remastered)
  t = t.replace(/\b(feat|ft|featuring)\b\.?.*$/, " ");            // "Judul feat. Artis"
  t = t.replace(/\s[-–—]\s(remaster.*|.*remaster.*|live.*|.*version|.*edit|mono|stereo)$/, " ");
  t = t.replace(BISING, " ");
  t = t.replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ");
  return t.trim().replace(/\s+/g, " ");
}

const kata = (s: string) => normal(s).split(" ").filter(Boolean);

function dice(a: Iterable<string>, b: Iterable<string>): number {
  const A = new Map<string, number>(), B = new Map<string, number>();
  for (const x of a) A.set(x, (A.get(x) || 0) + 1);
  for (const x of b) B.set(x, (B.get(x) || 0) + 1);
  let na = 0, nb = 0, sama = 0;
  A.forEach(v => na += v); B.forEach(v => nb += v);
  A.forEach((v, k) => { sama += Math.min(v, B.get(k) || 0); });
  return na + nb === 0 ? 0 : 2 * sama / (na + nb);
}
const bigram = (s: string) => { const c = s.replace(/ /g, ""), r: string[] = []; for (let i = 0; i < c.length - 1; i++) r.push(c.slice(i, i + 2)); return r; };

// Kemiripan dua teks (judul atau artis), 0..1
export function mirip(a: string, b: string): number {
  const na = normal(a), nb = normal(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = na.split(" "), tb = nb.split(" ");
  const d1 = dice(ta, tb), d2 = dice(bigram(na), bigram(nb)) * 0.97;
  const [pendek, panjang] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const isi = pendek.length >= 2 && pendek.every(x => panjang.includes(x)) ? 0.88 : 0;   // satu judul memuat judul lain
  return Math.max(d1, d2, isi);
}

// Kemiripan artis; null bila salah satu tidak diketahui. Artis asal boleh lebih dari satu ("A, B & C").
export function miripArtis(asal: string, kandidat: string): number | null {
  if (!normal(asal) || !normal(kandidat)) return null;
  let m = mirip(asal, kandidat);
  asal.split(/,|;|&|\/|\bx\b|\band\b|\bfeat\.?|\bft\.?/i).forEach(p => { if (normal(p)) m = Math.max(m, mirip(p, kandidat)); });
  const ta = kata(asal), tk = kata(kandidat);
  if (tk.length && tk.every(x => ta.includes(x))) m = Math.max(m, 0.95);                 // artis kandidat termuat di artis asal
  return m;
}

export function miripDurasi(a?: number | null, b?: number | null): number | null {
  if (!a || !b) return null;
  const d = Math.abs(a - b);
  return d <= 3 ? 1 : d <= 8 ? 0.85 : d <= 15 ? 0.6 : d <= 30 ? 0.3 : 0;
}

const isrcBersih = (s?: string | null) => (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const adaIsrc = (s?: string | null) => isrcBersih(s).length === 12;

// ---------------------------------------------------------------- penilaian
export function nilai(q: LaguAsal, k: Kandidat) {
  const isrc = adaIsrc(q.isrc) && isrcBersih(q.isrc) === isrcBersih(k.isrc);
  const j = mirip(q.judul, k.judul), a = miripArtis(q.artis, k.artis), d = miripDurasi(q.durasi, k.durasi);
  const kom: Array<[number | null, number]> = [[j, 0.5], [a, 0.3], [d, 0.2]];
  const ada = kom.filter(x => x[0] !== null) as Array<[number, number]>;
  const skor = isrc ? 1 : ada.reduce((s, x) => s + x[0] * x[1], 0) / ada.reduce((s, x) => s + x[1], 0);
  return { isrc, j, a, d, skor };
}

const URUT_SUMBER: Record<string, number> = { deua: 0, audius: 1, jamendo: 2 };

// Urutan keputusan: kode ISRC sama → cocok pasti; lalu kemiripan judul + artis; lalu durasi sebagai pembeda/penentu.
export function klasifikasi(q: LaguAsal, daftar: Kandidat[]): Hasil {
  const lihat = new Set<string>();
  const nilaiDaftar = daftar
    .filter(k => { const id = k.sumber + ":" + k.idSumber; if (lihat.has(id) || !k.judul) return false; lihat.add(id); return true; })
    .map(k => ({ k, n: nilai(q, k) }))
    .sort((x, y) =>
      (y.n.isrc ? 1 : 0) - (x.n.isrc ? 1 : 0) ||
      Math.round(y.n.skor / 0.02) - Math.round(x.n.skor / 0.02) ||            // skor hampir sama → utamakan sumber: Deua, Audius, Jamendo
      URUT_SUMBER[x.k.sumber] - URUT_SUMBER[y.k.sumber] ||
      y.n.skor - x.n.skor);
  const top = nilaiDaftar[0];
  if (!top) return { status: "tidak", metode: null, skor: 0, hasil: null, kandidat: [] };
  const kandidat = nilaiDaftar.filter(x => x.n.isrc || x.n.skor >= 0.5).slice(0, 3).map(x => ({ ...x.k, skor: Math.round(x.n.skor * 100) / 100 }));
  const { isrc, j, a, d, skor } = top.n;
  const batasJudul = a === null ? 0.95 : 0.9;
  const otomatis = isrc || (j >= batasJudul && (a === null || a >= 0.7) && (d === null || d >= 0.6));
  if (otomatis) return { status: "cocok", metode: isrc ? "isrc" : "teks", skor: Math.round(skor * 100) / 100, hasil: kandidat[0], kandidat };
  if (skor >= 0.55 && j >= 0.5 && kandidat.length) return { status: "mungkin", metode: "teks", skor: Math.round(skor * 100) / 100, hasil: null, kandidat };
  return { status: "tidak", metode: null, skor: Math.round(skor * 100) / 100, hasil: null, kandidat: [] };
}

// ---------------------------------------------------------------- membaca sumber
export interface Sumber { asal: "spotify" | "youtube"; id: string }

// Hanya mengambil ID dari tautan; server tidak pernah membuka tautan dari pengguna.
export function parseUrl(masuk: string): Sumber | null {
  const s = (masuk || "").trim();
  if (s.length > 300) return null;
  const uri = /^spotify:playlist:([A-Za-z0-9]{10,40})$/.exec(s);
  if (uri) return { asal: "spotify", id: uri[1] };
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch (_e) { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "open.spotify.com") {
    const m = /\/playlist\/([A-Za-z0-9]{10,40})/.exec(u.pathname);
    return m ? { asal: "spotify", id: m[1] } : null;
  }
  if (host === "music.youtube.com" || host === "youtube.com" || host === "m.youtube.com") {
    const id = u.searchParams.get("list") || "";
    if (!/^[A-Za-z0-9_-]{10,60}$/.test(id)) return null;
    if (/^(RD|UL|LM|WL)/.test(id)) return null;   // mix otomatis / Disukai / Tonton Nanti tidak bisa dibaca API
    return { asal: "youtube", id };
  }
  return null;
}

const SAMPAH_YT = /\s*[\(\[](official[^)\]]*|lyrics?[^)\]]*|audio[^)\]]*|video[^)\]]*|visuali[sz]er[^)\]]*|hd|hq|mv)[\)\]]/gi;

// Judul video YouTube → judul & artis. Kanal "Artis - Topic" (unggahan otomatis YouTube Music) sudah rapi.
export function judulYoutube(judulVideo: string, kanal: string): { judul: string; artis: string } {
  const k = (kanal || "").trim();
  const topic = /\s-\s*topic$/i.test(k);
  const kanalBersih = k.replace(/\s-\s*topic$/i, "").replace(/\s*vevo$/i, "").trim();
  const t = (judulVideo || "").replace(SAMPAH_YT, "").replace(/\s{2,}/g, " ").trim();
  if (topic) return { judul: t, artis: kanalBersih };
  const m = /^(.+?)\s+[-–—|]\s+(.+)$/.exec(t);
  if (m) return { artis: m[1].trim(), judul: m[2].trim() };
  return { judul: t, artis: kanalBersih };
}

export function parseIsoDurasi(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || "");
  return m ? (+(m[1] || 0)) * 86400 + (+(m[2] || 0)) * 3600 + (+(m[3] || 0)) * 60 + (+(m[4] || 0)) : 0;
}

function barisCsv(teks: string, pemisah: string): string[][] {
  const baris: string[][] = []; let sel = "", row: string[] = [], kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c === '"') { if (teks[i + 1] === '"') { sel += '"'; i++; } else kutip = false; } else sel += c;
    } else if (c === '"') kutip = true;
    else if (c === pemisah) { row.push(sel); sel = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && teks[i + 1] === "\n") i++; row.push(sel); sel = ""; if (row.some(x => x.trim())) baris.push(row); row = []; }
    else sel += c;
  }
  row.push(sel); if (row.some(x => x.trim())) baris.push(row);
  return baris;
}

export interface Daftar { judul: string; lagu: LaguAsal[]; terpotong: boolean }

// CSV bebas (mis. hasil Exportify): kolom dikenali dari namanya.
export function parseCsv(teks: string): Daftar {
  const bersih = (teks || "").replace(/^﻿/, "");
  const baris0 = bersih.split(/\r?\n/, 1)[0] || "";
  const pemisah = [",", ";", "\t"].map(p => [p, baris0.split(p).length] as [string, number]).sort((a, b) => b[1] - a[1])[0][0];
  const b = barisCsv(bersih, pemisah);
  if (b.length < 2) return { judul: "", lagu: [], terpotong: false };
  const kepala = b[0].map(h => h.trim().toLowerCase());
  const cari = (re: RegExp) => kepala.findIndex(h => re.test(h));
  const iJudul = cari(/^(track name|track|title|judul|song|song name|name|nama lagu|lagu)$/), iArtis = cari(/artist|artis|penyanyi/);
  const iDur = cari(/duration|durasi|length/), iIsrc = cari(/isrc/), iCover = cari(/image|cover|artwork/);
  if (iJudul < 0) return { judul: "", lagu: [], terpotong: false };
  const lagu: LaguAsal[] = [];
  for (const r of b.slice(1)) {
    const judul = (r[iJudul] || "").trim();
    if (!judul) continue;
    let durasi: number | null = null;
    if (iDur >= 0) {
      const n = Number((r[iDur] || "").replace(/[^\d.]/g, ""));
      if (n > 0) durasi = /ms/.test(kepala[iDur]) || n > 10000 ? Math.round(n / 1000) : Math.round(n);
    }
    lagu.push({ judul, artis: iArtis >= 0 ? (r[iArtis] || "").replace(/;\s*/g, ", ").trim() : "", durasi, isrc: iIsrc >= 0 ? (r[iIsrc] || "").trim() || null : null, cover: iCover >= 0 && /^https?:\/\//.test(r[iCover] || "") ? r[iCover].trim() : null });
  }
  return { judul: "Playlist impor", lagu: lagu.slice(0, MAKS_LAGU), terpotong: lagu.length > MAKS_LAGU };
}

// Daftar tempel: satu lagu per baris, "Artis - Judul" (atau hanya judul).
export function parseTeks(teks: string): Daftar {
  const lagu: LaguAsal[] = [];
  for (const mentah of (teks || "").split(/\r?\n/)) {
    const b = mentah.trim().replace(/^\d+[.)]\s+/, "");
    if (!b) continue;
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(b);
    lagu.push(m ? { artis: m[1].trim(), judul: m[2].trim() } : { artis: "", judul: b });
  }
  return { judul: "Playlist impor", lagu: lagu.slice(0, MAKS_LAGU), terpotong: lagu.length > MAKS_LAGU };
}
