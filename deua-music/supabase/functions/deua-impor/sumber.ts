// Pengambil data jaringan: playlist Spotify/YouTube dan kandidat lagu (Deua, Audius, Jamendo).
// Semua panggilan memakai cfg.fetch (bisa diganti saat pengujian).
import { type Daftar, judulYoutube, type Kandidat, type LaguAsal, MAKS_LAGU, parseIsoDurasi } from "./cocok.ts";

export class GalatImpor extends Error {
  constructor(public kode: string, public pesan: string, public status = 400) { super(pesan); }
}

export interface Cfg {
  spotifyId?: string; spotifyRahasia?: string; youtubeKey?: string; jamendoId?: string;
  audiusApp: string; supabaseUrl: string; fetch?: typeof fetch;
}
const ambil = (cfg: Cfg) => cfg.fetch || fetch;

// ---------------------------------------------------------------- Spotify
const tokenSpotify: Record<string, { token: string; exp: number }> = {};

async function masukSpotify(cfg: Cfg): Promise<string> {
  const c = tokenSpotify[cfg.spotifyId!];
  if (c && c.exp > Date.now() + 30000) return c.token;
  const r = await ambil(cfg)("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(cfg.spotifyId + ":" + cfg.spotifyRahasia), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new GalatImpor("spotify_auth", "Kunci API Spotify di server ditolak. Periksa SPOTIFY_CLIENT_ID dan SPOTIFY_CLIENT_SECRET.", 502);
  const d = await r.json();
  tokenSpotify[cfg.spotifyId!] = { token: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
  return d.access_token;
}

const PESAN_SPOTIFY_TERBATAS =
  "Spotify hanya mengizinkan aplikasi membaca isi playlist milik atau kolaborasi akun yang sedang masuk, jadi playlist ini tidak bisa dibaca lewat tautan. " +
  "Ekspor playlist ke CSV (misalnya dengan Exportify) lalu unggah di tab CSV, atau tempel daftar lagunya di tab Tempel daftar.";

export async function ambilSpotify(cfg: Cfg, id: string): Promise<Daftar> {
  if (!cfg.spotifyId || !cfg.spotifyRahasia) throw new GalatImpor("spotify_belum", "Impor lewat tautan Spotify belum diaktifkan di server.", 501);
  const token = await masukSpotify(cfg);
  const get = async (jalur: string) => {
    const r = await ambil(cfg)("https://api.spotify.com/v1" + jalur, { headers: { Authorization: "Bearer " + token } });
    if (r.status === 429) throw new GalatImpor("spotify_sibuk", "Spotify sedang membatasi permintaan. Coba lagi beberapa menit lagi.", 503);
    if (r.status === 403) throw new GalatImpor("spotify_terbatas", PESAN_SPOTIFY_TERBATAS, 422);
    if (r.status === 404) throw new GalatImpor("spotify_tidak_ada", "Playlist tidak ditemukan atau bersifat privat.", 404);
    if (!r.ok) throw new GalatImpor("spotify_galat", "Spotify mengembalikan galat (" + r.status + ").", 502);
    return r.json();
  };
  const meta = await get("/playlists/" + id + "?fields=name");
  const lagu: LaguAsal[] = [];
  let terpotong = false;
  for (let offset = 0; ; offset += 50) {
    const hal = await get("/playlists/" + id + "/items?limit=50&offset=" + offset + "&additional_types=track");
    if (!hal || !Array.isArray(hal.items)) throw new GalatImpor("spotify_terbatas", PESAN_SPOTIFY_TERBATAS, 422);
    for (const r of hal.items) {
      const t = r && (r.item && typeof r.item === "object" ? r.item : (r.track && typeof r.track === "object" ? r.track : null));
      if (!t || (t.type && t.type !== "track") || !t.name) continue;
      const gambar = (t.album && t.album.images) || [];
      lagu.push({
        judul: String(t.name), artis: (t.artists || []).map((a: { name: string }) => a.name).join(", "),
        durasi: t.duration_ms ? Math.round(t.duration_ms / 1000) : null,
        isrc: (t.external_ids && t.external_ids.isrc) || null, cover: (gambar[1] || gambar[0] || {}).url || null,
      });
    }
    if (lagu.length >= MAKS_LAGU) { terpotong = !!hal.next || lagu.length > MAKS_LAGU; break; }
    if (!hal.next) break;
  }
  return { judul: String(meta.name || "Playlist Spotify"), lagu: lagu.slice(0, MAKS_LAGU), terpotong };
}

// ---------------------------------------------------------------- YouTube
export async function ambilYoutube(cfg: Cfg, id: string): Promise<Daftar> {
  if (!cfg.youtubeKey) throw new GalatImpor("youtube_belum", "Impor lewat tautan YouTube belum diaktifkan di server.", 501);
  const get = async (jalur: string, params: Record<string, string>) => {
    const u = new URL("https://www.googleapis.com/youtube/v3/" + jalur);
    Object.keys(params).forEach(k => u.searchParams.set(k, params[k]));
    u.searchParams.set("key", cfg.youtubeKey!);
    const r = await ambil(cfg)(u.toString());
    if (!r.ok) {
      let alasan = "";
      try { const d = await r.json(); alasan = (d.error && d.error.errors && d.error.errors[0] && d.error.errors[0].reason) || ""; } catch (_e) { /* abaikan */ }
      if (r.status === 404 || alasan === "playlistNotFound") throw new GalatImpor("youtube_tidak_ada", "Playlist tidak ditemukan atau bersifat privat.", 404);
      if (alasan === "quotaExceeded" || alasan === "rateLimitExceeded") throw new GalatImpor("youtube_kuota", "Kuota harian YouTube API habis. Coba lagi besok.", 503);
      if (r.status === 403 && /playlistForbidden|forbidden/i.test(alasan)) throw new GalatImpor("youtube_tidak_ada", "Playlist bersifat privat.", 404);
      throw new GalatImpor("youtube_galat", "YouTube mengembalikan galat (" + r.status + (alasan ? ", " + alasan : "") + ").", 502);
    }
    return r.json();
  };
  const meta = await get("playlists", { part: "snippet", id });
  if (!meta.items || !meta.items.length) throw new GalatImpor("youtube_tidak_ada", "Playlist tidak ditemukan atau bersifat privat.", 404);
  const video: Array<{ id: string; judul: string; kanal: string; cover: string }> = [];
  let token = "", terpotong = false;
  do {
    const p: Record<string, string> = { part: "snippet,contentDetails", playlistId: id, maxResults: "50" };
    if (token) p.pageToken = token;
    const hal = await get("playlistItems", p);
    for (const it of hal.items || []) {
      const s = it.snippet || {}, vid = (it.contentDetails && it.contentDetails.videoId) || (s.resourceId && s.resourceId.videoId);
      if (!vid || s.title === "Private video" || s.title === "Deleted video") continue;
      const th = s.thumbnails || {};
      video.push({ id: vid, judul: s.title || "", kanal: s.videoOwnerChannelTitle || s.channelTitle || "", cover: (th.medium || th.default || {}).url || "" });
    }
    token = hal.nextPageToken || "";
    if (video.length >= MAKS_LAGU) { terpotong = video.length > MAKS_LAGU || !!token; token = ""; }
  } while (token);
  const pakai = video.slice(0, MAKS_LAGU);
  const durasi: Record<string, number> = {};
  for (let i = 0; i < pakai.length; i += 50) {
    const d = await get("videos", { part: "contentDetails", id: pakai.slice(i, i + 50).map(v => v.id).join(",") });
    for (const v of d.items || []) durasi[v.id] = parseIsoDurasi(v.contentDetails && v.contentDetails.duration);
  }
  return {
    judul: String(meta.items[0].snippet.title || "Playlist YouTube"), terpotong,
    lagu: pakai.map(v => { const j = judulYoutube(v.judul, v.kanal); return { judul: j.judul, artis: j.artis, durasi: durasi[v.id] || null, isrc: null, cover: v.cover || null }; }),
  };
}

// ---------------------------------------------------------------- kandidat
export type CariDeua = (q: LaguAsal) => Promise<Kandidat[]>;

async function json(cfg: Cfg, url: string) {
  const r = await ambil(cfg)(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

export async function cariAudius(cfg: Cfg, q: LaguAsal): Promise<Kandidat[]> {
  const kata = (q.judul + " " + q.artis).trim();
  const d = await json(cfg, "https://api.audius.co/v1/tracks/search?query=" + encodeURIComponent(kata) + "&limit=8&app_name=" + encodeURIComponent(cfg.audiusApp));
  return (d.data || []).filter((t: { id?: string; is_streamable?: boolean }) => t && t.id && t.is_streamable !== false).map((t: Record<string, any>): Kandidat => ({
    sumber: "audius", idSumber: String(t.id), judul: t.title || "", artis: (t.user && t.user.name) || "", durasi: Math.round(Number(t.duration) || 0),
    cover: (t.artwork && (t.artwork["480x480"] || t.artwork["150x150"])) || "", isrc: t.isrc || null, lisensi: "Audius",
    url: "https://api.audius.co/v1/tracks/" + encodeURIComponent(t.id) + "/stream?app_name=" + encodeURIComponent(cfg.audiusApp),
  }));
}

export async function cariJamendo(cfg: Cfg, q: LaguAsal): Promise<Kandidat[]> {
  if (!cfg.jamendoId) return [];
  const dasar = "https://api.jamendo.com/v3.0/tracks/?client_id=" + encodeURIComponent(cfg.jamendoId) + "&format=json&limit=8&audioformat=mp32&imagesize=300&include=licenses&";
  const peta = (d: { results?: Array<Record<string, any>> }) => (d.results || []).filter(t => t && t.id && t.audio && t.audio_allowed !== false).map((t): Kandidat => ({
    sumber: "jamendo", idSumber: String(t.id), judul: t.name || "", artis: t.artist_name || "", durasi: Math.round(Number(t.duration) || 0),
    cover: t.image || t.album_image || "", url: t.audio, lisensi: t.license_ccurl ? "Creative Commons" : "Jamendo",
  }));
  let h = peta(await json(cfg, dasar + "search=" + encodeURIComponent((q.judul + " " + q.artis).trim())));
  if (!h.length) h = peta(await json(cfg, dasar + "namesearch=" + encodeURIComponent(q.judul)));
  return h;
}

// Satu sumber yang gagal tidak menggagalkan yang lain.
export async function cariKandidat(cfg: Cfg, cariDeua: CariDeua, q: LaguAsal): Promise<Kandidat[]> {
  const aman = (p: Promise<Kandidat[]>) => p.catch(() => [] as Kandidat[]);
  const [d, a, j] = await Promise.all([aman(cariDeua(q)), aman(cariAudius(cfg, q)), aman(cariJamendo(cfg, q))]);
  return d.concat(a, j);
}
