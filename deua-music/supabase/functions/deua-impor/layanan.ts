// Alur impor: mulai → cocokkan (berulang, per kelompok kecil) → simpan.
// Akses database lewat "store" yang disuntikkan, jadi seluruh alur bisa diuji tanpa Supabase.
import { type Daftar, type Hasil, type Kandidat, klasifikasi, type LaguAsal, parseCsv, parseTeks, parseUrl } from "./cocok.ts";
import { ambilSpotify, ambilYoutube, type CariDeua, cariKandidat, type Cfg, GalatImpor } from "./sumber.ts";

export interface BarisDb {
  id: number; job_id: string; urut: number; judul_asal: string; artis_asal: string; isrc_asal: string | null; durasi_asal: number | null;
  cover_asal: string | null; status: "menunggu" | "cocok" | "mungkin" | "tidak"; skor_cocok: number | null; metode: string | null;
  hasil: Kandidat | null; kandidat: Kandidat[] | null;
}
export interface JobDb { id: string; pengguna_id: string; asal: string; judul_asal: string | null; status: string; total: number; terpotong: boolean }

export interface Store {
  hitungJobTerbaru(penggunaId: string, sejakIso: string): Promise<number>;
  buatJob(j: { pengguna_id: string; asal: string; url_asal: string | null; judul_asal: string; total: number; terpotong: boolean }): Promise<string>;
  tambahBaris(baris: Array<Record<string, unknown>>): Promise<BarisDb[]>;
  ambilJob(id: string): Promise<JobDb | null>;
  ambilBarisMenunggu(jobId: string, n: number): Promise<BarisDb[]>;
  perbaruiBaris(id: number, patch: Record<string, unknown>): Promise<void>;
  hitungStatus(jobId: string): Promise<{ menunggu: number; cocok: number; mungkin: number; tidak: number }>;
  perbaruiJob(id: string, patch: Record<string, unknown>): Promise<void>;
  ambilBarisJob(jobId: string): Promise<BarisDb[]>;
  pastikanLagu(tracks: Kandidat[]): Promise<Map<string, number>>;   // kunci "sumber:idSumber" → id lagu
  buatPlaylist(p: { pemilik_id: string; judul: string; deskripsi: string; cover: string | null }): Promise<number>;
  isiPlaylist(playlistId: number, laguIds: number[]): Promise<void>;
  cariDeua: CariDeua;
}

const BATAS_IMPOR_PER_JAM = 10;
const kunci = (k: Kandidat) => k.sumber + ":" + k.idSumber;

// Ringkas satu baris untuk dikirim ke aplikasi
function untukKlien(r: BarisDb) {
  return { id: r.id, urut: r.urut, judul_asal: r.judul_asal, artis_asal: r.artis_asal, durasi_asal: r.durasi_asal, cover_asal: r.cover_asal, status: r.status, skor: r.skor_cocok, metode: r.metode, hasil: r.hasil, kandidat: r.kandidat || [] };
}

export async function mulai(store: Store, cfg: Cfg, penggunaId: string, badan: Record<string, unknown>, sekarang = Date.now()) {
  if (await store.hitungJobTerbaru(penggunaId, new Date(sekarang - 3600_000).toISOString()) >= BATAS_IMPOR_PER_JAM) {
    throw new GalatImpor("terlalu_sering", "Terlalu banyak impor dalam satu jam. Coba lagi nanti.", 429);
  }
  let asal: string, urlAsal: string | null = null, data: Daftar;
  if (typeof badan.url === "string" && badan.url.trim()) {
    const p = parseUrl(badan.url);
    if (!p) throw new GalatImpor("url_tidak_dikenal", "Tautan tidak dikenali. Gunakan tautan playlist Spotify atau YouTube/YouTube Music (bukan mix otomatis).", 422);
    asal = p.asal; urlAsal = badan.url.trim().slice(0, 300);
    data = p.asal === "spotify" ? await ambilSpotify(cfg, p.id) : await ambilYoutube(cfg, p.id);
  } else if (typeof badan.csv === "string" && badan.csv.trim()) {
    asal = "csv"; data = parseCsv(badan.csv);
    if (!data.lagu.length) throw new GalatImpor("csv_format", "File CSV tidak terbaca. Pastikan baris pertama berisi nama kolom (mis. Track Name, Artist Name(s)).", 422);
  } else if (typeof badan.teks === "string" && badan.teks.trim()) {
    asal = "teks"; data = parseTeks(badan.teks);
  } else throw new GalatImpor("kosong", "Isi tautan, unggah CSV, atau tempel daftar lagu.", 400);

  if (!data.lagu.length) throw new GalatImpor("kosong", "Tidak ada lagu yang bisa dibaca dari sumber ini.", 422);
  const judulUser = typeof badan.judul === "string" ? badan.judul.trim() : "";
  const judul = (judulUser || data.judul || "Playlist impor").slice(0, 80);
  const jobId = await store.buatJob({ pengguna_id: penggunaId, asal, url_asal: urlAsal, judul_asal: judul, total: data.lagu.length, terpotong: data.terpotong });
  const baris = await store.tambahBaris(data.lagu.map((l: LaguAsal, i: number) => ({
    job_id: jobId, urut: i + 1, judul_asal: l.judul.slice(0, 200), artis_asal: (l.artis || "").slice(0, 200),
    isrc_asal: l.isrc ? l.isrc.slice(0, 20) : null, durasi_asal: l.durasi || null, cover_asal: l.cover || null,
  })));
  return { job_id: jobId, judul, asal, total: data.lagu.length, terpotong: data.terpotong, baris: baris.map(untukKlien) };
}

async function jobMilik(store: Store, jobId: unknown, penggunaId: string): Promise<JobDb> {
  const j = typeof jobId === "string" ? await store.ambilJob(jobId) : null;
  if (!j || j.pengguna_id !== penggunaId) throw new GalatImpor("job_tidak_ada", "Impor tidak ditemukan.", 404);
  return j;
}

async function kerjakanBersama<T, R>(daftar: T[], paralel: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const hasil: R[] = new Array(daftar.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(paralel, daftar.length) }, async () => {
    while (i < daftar.length) { const k = i++; hasil[k] = await f(daftar[k]); }
  }));
  return hasil;
}

export async function cocokkan(store: Store, cfg: Cfg, penggunaId: string, badan: Record<string, unknown>) {
  const job = await jobMilik(store, badan.job_id, penggunaId);
  const n = Math.max(1, Math.min(10, Number(badan.jumlah) || 8));
  const baris = await store.ambilBarisMenunggu(job.id, n);
  const selesai = await kerjakanBersama(baris, 4, async (r) => {
    const q: LaguAsal = { judul: r.judul_asal, artis: r.artis_asal, durasi: r.durasi_asal, isrc: r.isrc_asal };
    let h: Hasil;
    try { h = klasifikasi(q, await cariKandidat(cfg, store.cariDeua, q)); }
    catch (_e) { h = { status: "tidak", metode: null, skor: 0, hasil: null, kandidat: [] }; }
    await store.perbaruiBaris(r.id, { status: h.status, skor_cocok: h.skor, metode: h.metode, hasil: h.hasil, kandidat: h.kandidat });
    return untukKlien({ ...r, status: h.status, skor_cocok: h.skor, metode: h.metode, hasil: h.hasil, kandidat: h.kandidat });
  });
  const st = await store.hitungStatus(job.id);
  const ringkas = { cocok: st.cocok, mungkin: st.mungkin, tidak: st.tidak };
  const tuntas = st.menunggu === 0;
  if (tuntas) await store.perbaruiJob(job.id, { status: "selesai", ...ringkas });
  return { baris: selesai, sisa: st.menunggu, ringkas, selesai: tuntas };
}

// body: { job_id, judul, pilihan: { [barisId]: indeksKandidat }, lewati: [barisId] }
export async function simpan(store: Store, penggunaId: string, badan: Record<string, unknown>) {
  const job = await jobMilik(store, badan.job_id, penggunaId);
  const pilihan = (badan.pilihan && typeof badan.pilihan === "object" ? badan.pilihan : {}) as Record<string, unknown>;
  const lewati = new Set((Array.isArray(badan.lewati) ? badan.lewati : []).map(Number));
  const baris = await store.ambilBarisJob(job.id);
  const dipilih: Kandidat[] = [], lihat = new Set<string>();
  for (const r of baris) {
    if (lewati.has(r.id)) continue;
    let t: Kandidat | null = null;
    const idx = pilihan[String(r.id)];
    if (Number.isInteger(idx) && r.kandidat && r.kandidat[idx as number]) t = r.kandidat[idx as number];   // pilihan pengguna (kandidat lain / mungkin cocok)
    else if (r.status === "cocok" && r.hasil) t = r.hasil;
    if (t && !lihat.has(kunci(t))) { lihat.add(kunci(t)); dipilih.push(t); }
  }
  if (!dipilih.length) throw new GalatImpor("kosong", "Belum ada lagu yang dipilih untuk disimpan.", 422);
  const judulUser = typeof badan.judul === "string" ? badan.judul.trim() : "";
  const judul = (judulUser || job.judul_asal || "Playlist impor").slice(0, 80);
  const idLagu = await store.pastikanLagu(dipilih);
  const urut = dipilih.map(t => idLagu.get(kunci(t))).filter((x): x is number => typeof x === "number");
  if (!urut.length) throw new GalatImpor("gagal_simpan", "Lagu tidak bisa dicatat. Coba lagi.", 500);
  const ket = { spotify: "Diimpor dari Spotify", youtube: "Diimpor dari YouTube Music", csv: "Diimpor dari file CSV", teks: "Diimpor dari daftar teks" }[job.asal] || "Diimpor";
  const playlistId = await store.buatPlaylist({ pemilik_id: penggunaId, judul, deskripsi: ket, cover: dipilih.find(t => t.cover)?.cover || null });
  await store.isiPlaylist(playlistId, urut);
  await store.perbaruiJob(job.id, { playlist_id: playlistId });
  return { playlist_id: playlistId, jumlah: urut.length, dilewati: Math.max(0, baris.length - urut.length) };
}
