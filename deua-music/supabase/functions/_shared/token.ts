// Pembuatan & pemeriksaan token HS256 memakai WebCrypto saja (tanpa pustaka luar),
// sehingga bisa dijalankan sama persis di Deno (Supabase) dan Node untuk pengujian.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const AUDIENS_DEUA = "deua-music";
export const MASA_MAKS_TOKEN_DEUA = 10 * 60; // token dari aplikasi Deua harus berumur pendek (detik)

function keB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function dariB64(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("format");
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

const teksKeB64 = (o: unknown) => keB64(enc.encode(JSON.stringify(o)));

function kunciHmac(rahasia: string, pakai: "sign" | "verify") {
  return crypto.subtle.importKey("raw", enc.encode(rahasia), { name: "HMAC", hash: "SHA-256" }, false, [pakai]);
}

export async function tandatangani(payload: Record<string, unknown>, rahasia: string): Promise<string> {
  const badan = teksKeB64({ alg: "HS256", typ: "JWT" }) + "." + teksKeB64(payload);
  const sig = await crypto.subtle.sign("HMAC", await kunciHmac(rahasia, "sign"), enc.encode(badan));
  return badan + "." + keB64(new Uint8Array(sig));
}

export interface IdentitasDeua { user_id: string; nama: string }

// Memeriksa token dari aplikasi Deua. Melempar Error bila tidak sah.
export async function periksaTokenDeua(token: string, rahasia: string, sekarang = Math.floor(Date.now() / 1000)): Promise<IdentitasDeua> {
  const bagian = token.split(".");
  if (bagian.length !== 3) throw new Error("format");
  let header: Record<string, unknown>, payload: Record<string, unknown>;
  try {
    header = JSON.parse(dec.decode(dariB64(bagian[0])));
    payload = JSON.parse(dec.decode(dariB64(bagian[1])));
  } catch (_e) { throw new Error("format"); }
  if (!header || header.alg !== "HS256") throw new Error("algoritma");   // menolak "none" dan algoritma lain
  const ok = await crypto.subtle.verify("HMAC", await kunciHmac(rahasia, "verify"), dariB64(bagian[2]), enc.encode(bagian[0] + "." + bagian[1]));
  if (!ok) throw new Error("tanda tangan");

  const { iat, exp, aud, user_id, nama } = payload as Record<string, unknown>;
  if (typeof exp !== "number" || typeof iat !== "number") throw new Error("waktu");
  if (exp <= sekarang) throw new Error("kedaluwarsa");
  if (iat > sekarang + 60) throw new Error("waktu");                     // toleransi jam beda 60 detik
  if (exp - iat > MASA_MAKS_TOKEN_DEUA) throw new Error("terlalu lama"); // token berumur panjang ditolak
  if (aud !== AUDIENS_DEUA) throw new Error("audiens");
  if (typeof user_id !== "string" || !/^[\w.@:-]{1,64}$/.test(user_id)) throw new Error("user_id");
  const namaBersih = typeof nama === "string" ? nama.trim().slice(0, 80) : "";
  return { user_id, nama: namaBersih || "Pengguna Deua" };
}

// Memeriksa token Supabase yang diterbitkan fungsi deua-login (HS256, aud "authenticated").
// Mengembalikan id pengguna (sub). Melempar Error bila tidak sah.
export async function periksaTokenSupabase(token: string, rahasia: string, sekarang = Math.floor(Date.now() / 1000)): Promise<string> {
  const bagian = token.split(".");
  if (bagian.length !== 3) throw new Error("format");
  let header: Record<string, unknown>, payload: Record<string, unknown>;
  try {
    header = JSON.parse(dec.decode(dariB64(bagian[0])));
    payload = JSON.parse(dec.decode(dariB64(bagian[1])));
  } catch (_e) { throw new Error("format"); }
  if (!header || header.alg !== "HS256") throw new Error("algoritma");
  const ok = await crypto.subtle.verify("HMAC", await kunciHmac(rahasia, "verify"), dariB64(bagian[2]), enc.encode(bagian[0] + "." + bagian[1]));
  if (!ok) throw new Error("tanda tangan");
  const { exp, aud, sub, role } = payload as Record<string, unknown>;
  if (typeof exp !== "number" || exp <= sekarang) throw new Error("kedaluwarsa");
  if (aud !== "authenticated" || role !== "authenticated") throw new Error("audiens");
  if (typeof sub !== "string" || !/^[0-9a-f-]{36}$/i.test(sub)) throw new Error("sub");
  return sub;
}
