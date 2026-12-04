// Fungsi Edge "deua-impor": impor playlist Spotify / YouTube / CSV / teks lalu cocokkan ke Deua Music, Audius, dan Jamendo.
//
// Rahasia (supabase secrets set ...):
//   MUSIK_JWT_SECRET        sama seperti untuk deua-login (memeriksa token pengguna)
//   YOUTUBE_API_KEY         kunci YouTube Data API v3
//   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET   (opsional; lihat catatan keterbatasan di README)
//   JAMENDO_CLIENT_ID       sama seperti di web/js/config.js
//   AUDIUS_APP_NAME         (opsional, bawaan "DeuaMusic")
// SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY tersedia otomatis.

import { createClient } from "npm:@supabase/supabase-js@2";
import { periksaTokenSupabase } from "../_shared/token.ts";
import { type Kandidat, normal } from "./cocok.ts";
import { type Cfg, GalatImpor } from "./sumber.ts";
import { type BarisDb, cocokkan, mulai, simpan, type Store } from "./layanan.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAKS_BADAN = 700_000;   // byte; CSV 500 lagu jauh di bawah ini

function balas(isi: unknown, status = 200) {
  return new Response(JSON.stringify(isi), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const env = (k: string) => Deno.env.get(k) || undefined;
const cfg: Cfg = {
  spotifyId: env("SPOTIFY_CLIENT_ID"), spotifyRahasia: env("SPOTIFY_CLIENT_SECRET"), youtubeKey: env("YOUTUBE_API_KEY"),
  jamendoId: env("JAMENDO_CLIENT_ID"), audiusApp: env("AUDIUS_APP_NAME") || "DeuaMusic", supabaseUrl: env("SUPABASE_URL")!,
};

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const bagi = <T>(a: T[], n: number) => { const r: T[][] = []; for (let i = 0; i < a.length; i += n) r.push(a.slice(i, i + n)); return r; };
function cek<T>(r: { data: T | null; error: { message: string } | null }, pesan = "Galat database"): T {
  if (r.error || r.data === null) throw new GalatImpor("db", pesan, 500);
  return r.data;
}

const store: Store = {
  async hitungJobTerbaru(pid, sejak) {
    const r = await db.from("impor_job").select("id", { count: "exact", head: true }).eq("pengguna_id", pid).gte("dibuat", sejak);
    return r.count || 0;
  },
  async buatJob(j) { return cek(await db.from("impor_job").insert(j).select("id").single()).id as string; },
  async tambahBaris(baris) {
    const hasil: BarisDb[] = [];
    for (const b of bagi(baris, 200)) hasil.push(...cek(await db.from("impor_baris").insert(b).select("*")) as BarisDb[]);
    return hasil;
  },
  async ambilJob(id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const r = await db.from("impor_job").select("*").eq("id", id).maybeSingle();
    return r.data;
  },
  async ambilBarisMenunggu(jobId, n) {
    return cek(await db.from("impor_baris").select("*").eq("job_id", jobId).eq("status", "menunggu").order("urut").limit(n)) as BarisDb[];
  },
  async perbaruiBaris(id, patch) { cek(await db.from("impor_baris").update(patch).eq("id", id).select("id")); },
  async hitungStatus(jobId) {
    const d = cek(await db.from("impor_baris").select("status").eq("job_id", jobId)) as Array<{ status: string }>;
    const h = { menunggu: 0, cocok: 0, mungkin: 0, tidak: 0 } as Record<string, number>;
    d.forEach(x => { h[x.status] = (h[x.status] || 0) + 1; });
    return h as { menunggu: number; cocok: number; mungkin: number; tidak: number };
  },
  async perbaruiJob(id, patch) { cek(await db.from("impor_job").update(patch).eq("id", id).select("id")); },
  async ambilBarisJob(jobId) { return cek(await db.from("impor_baris").select("*").eq("job_id", jobId).order("urut")) as BarisDb[]; },
  async pastikanLagu(tracks) {
    const peta = new Map<string, number>();
    const luar = tracks.filter(t => t.sumber !== "deua");
    tracks.filter(t => t.sumber === "deua" && t.laguId).forEach(t => peta.set("deua:" + t.idSumber, t.laguId!));
    for (const b of bagi(luar, 100)) {
      cek(await db.from("lagu").upsert(b.map(t => ({
        judul: t.judul.slice(0, 200), artis_nama: t.artis.slice(0, 200), durasi_detik: t.durasi || null, sumber: t.sumber,
        id_sumber: t.idSumber, isrc: t.isrc || null, lisensi: t.lisensi || null, cover: t.cover || null,
      })), { onConflict: "sumber,id_sumber", ignoreDuplicates: true }).select("id"), "Gagal mencatat lagu");
    }
    for (const sumber of ["audius", "jamendo"]) {
      const ids = luar.filter(t => t.sumber === sumber).map(t => t.idSumber);
      for (const b of bagi(ids, 100)) {
        const d = cek(await db.from("lagu").select("id,id_sumber").eq("sumber", sumber).in("id_sumber", b)) as Array<{ id: number; id_sumber: string }>;
        d.forEach(x => peta.set(sumber + ":" + x.id_sumber, x.id));
      }
    }
    return peta;
  },
  async buatPlaylist(p) {
    const r = await db.from("playlist").insert(p).select("id").single();
    if (r.error) {
      if (/BATAS_PLAYLIST/.test(r.error.message)) throw new GalatImpor("batas_playlist", "Maksimal 50 playlist per akun. Hapus satu dulu.", 409);
      throw new GalatImpor("db", "Gagal membuat playlist.", 500);
    }
    return r.data.id as number;
  },
  async isiPlaylist(playlistId, laguIds) {
    let urutan = 1;
    for (const b of bagi(laguIds, 200)) {
      cek(await db.from("isi_playlist").insert(b.map(id => ({ playlist_id: playlistId, lagu_id: id, urutan: urutan++ }))).select("lagu_id"), "Gagal mengisi playlist");
    }
  },
  async cariDeua(q) {
    const tok = normal(q.judul).split(" ").filter(Boolean).slice(0, 2).map(x => x.replace(/[%_\\,()*]/g, ""));
    const sel = "id,judul,artis_nama,durasi_detik,isrc,cover,url_audio,lisensi,id_sumber";
    const urut: Kandidat[] = [];
    const ubah = (d: Array<Record<string, any>> | null) => (d || []).filter(x => x.url_audio).forEach(x => urut.push({
      sumber: "deua", idSumber: String(x.id_sumber), laguId: x.id, judul: x.judul, artis: x.artis_nama || "", durasi: x.durasi_detik || 0, cover: x.cover || "",
      url: cfg.supabaseUrl + "/storage/v1/object/public/audio/" + x.url_audio, lisensi: x.lisensi || "Deua", isrc: x.isrc || null,
    }));
    if (q.isrc) ubah((await db.from("lagu").select(sel).eq("sumber", "deua").eq("aktif", true).eq("isrc", q.isrc.toUpperCase().replace(/[^A-Z0-9]/g, "")).limit(3)).data);
    if (tok.length) ubah((await db.from("lagu").select(sel).eq("sumber", "deua").eq("aktif", true).ilike("judul", "%" + tok.join("%") + "%").limit(8)).data);
    return urut;
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return balas({ error: "Metode tidak didukung." }, 405);
  try {
    const rahasia = Deno.env.get("MUSIK_JWT_SECRET");
    if (!rahasia) return balas({ error: "Server belum dikonfigurasi.", kode: "konfigurasi" }, 500);
    const auth = req.headers.get("authorization") || "";
    let pid: string;
    try { pid = await periksaTokenSupabase(auth.replace(/^Bearer\s+/i, ""), rahasia); }
    catch (_e) { return balas({ error: "Sesi berakhir. Buka lagi lewat aplikasi Deua.", kode: "sesi" }, 401); }

    const teks = await req.text();
    if (teks.length > MAKS_BADAN) return balas({ error: "Data terlalu besar.", kode: "besar" }, 413);
    let badan: Record<string, unknown>;
    try { badan = JSON.parse(teks); } catch (_e) { return balas({ error: "Permintaan tidak valid." }, 400); }

    if (badan.aksi === "mulai") return balas(await mulai(store, cfg, pid, badan));
    if (badan.aksi === "cocokkan") return balas(await cocokkan(store, cfg, pid, badan));
    if (badan.aksi === "simpan") return balas(await simpan(store, pid, badan));
    return balas({ error: "Aksi tidak dikenal." }, 400);
  } catch (e) {
    if (e instanceof GalatImpor) return balas({ error: e.pesan, kode: e.kode }, e.status);
    return balas({ error: "Terjadi kesalahan server." }, 500);
  }
});
