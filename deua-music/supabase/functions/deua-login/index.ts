// Fungsi Edge "deua-login"
// Memeriksa tanda tangan token dari aplikasi Deua (HS256, rahasia MUSIK_RAHASIA) secara mandiri,
// membuat/memuat profil di tabel pengguna berdasarkan user_id, lalu menerbitkan token Supabase.
//
// Rahasia (supabase secrets set ...):
//   MUSIK_RAHASIA     kunci penanda tangan token Deua → Deua Music (sama dengan yang ada di aplikasi Deua)
//   MUSIK_JWT_SECRET  "JWT Secret" proyek Supabase (Project Settings → API)
// SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY sudah tersedia otomatis.

import { createClient } from "npm:@supabase/supabase-js@2";
import { periksaTokenDeua, tandatangani } from "../_shared/token.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MASA_BERLAKU = 12 * 60 * 60; // detik

function balas(isi: unknown, status = 200) {
  return new Response(JSON.stringify(isi), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return balas({ error: "Metode tidak didukung." }, 405);

  try {
    const badan = await req.json().catch(() => ({}));
    const token = typeof badan.token === "string" ? badan.token.trim() : "";
    if (!token || token.length > 2000) return balas({ error: "Token tidak valid." }, 400);

    const rahasiaDeua = Deno.env.get("MUSIK_RAHASIA");
    const kunciJwt = Deno.env.get("MUSIK_JWT_SECRET");
    if (!rahasiaDeua || !kunciJwt) return balas({ error: "Server belum dikonfigurasi." }, 500);

    // 1) Periksa tanda tangan & masa berlaku token dari aplikasi Deua
    let id;
    try { id = await periksaTokenDeua(token, rahasiaDeua); }
    catch (_e) { return balas({ error: "Token Deua tidak sah atau sudah kedaluwarsa. Buka lagi lewat aplikasi Deua." }, 401); }

    // 2) Buat atau muat profil berdasarkan user_id
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { data: p, error } = await admin
      .from("pengguna")
      .upsert({ deua_user_id: id.user_id, nama: id.nama, terakhir_masuk: new Date().toISOString() }, { onConflict: "deua_user_id" })
      .select("id, nama, guru, deua_user_id")
      .single();
    if (error || !p) return balas({ error: "Gagal menyimpan pengguna." }, 500);

    // 3) Terbitkan token Supabase (RLS memakai auth.uid() = pengguna.id)
    const sekarang = Math.floor(Date.now() / 1000);
    const accessToken = await tandatangani({
      role: "authenticated", aud: "authenticated", sub: p.id,
      iat: sekarang, exp: sekarang + MASA_BERLAKU, user_metadata: { nama: p.nama },
    }, kunciJwt);

    return balas({
      access_token: accessToken,
      expires_in: MASA_BERLAKU,
      pengguna: { id: p.id, nama: p.nama, guru: p.guru, user_id: p.deua_user_id },
    });
  } catch (_e) {
    return balas({ error: "Terjadi kesalahan server." }, 500);
  }
});
