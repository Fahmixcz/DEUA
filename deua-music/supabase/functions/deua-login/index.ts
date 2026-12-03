// Fungsi Edge "deua-login"
// Menukar token sesi Deua (dari Code.gs) menjadi token Supabase yang dipakai aplikasi Deua Music.
//
// Rahasia yang harus diatur (supabase secrets set ...):
//   DEUA_URL        alamat web app Deua (Apps Script, berakhiran /exec)
//   DEUA_RAHASIA    sama persis dengan properti skrip MUSIK_RAHASIA di Apps Script
//   MUSIK_JWT_SECRET  "JWT Secret" proyek Supabase (Settings → API → JWT Settings)
// SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY sudah tersedia otomatis.

import { createClient } from "npm:@supabase/supabase-js@2";
import { SignJWT } from "npm:jose@5";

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
    if (!token || token.length > 200) return balas({ error: "Token tidak valid." }, 400);

    const deuaUrl = Deno.env.get("DEUA_URL");
    const rahasia = Deno.env.get("DEUA_RAHASIA");
    const kunciJwt = Deno.env.get("MUSIK_JWT_SECRET");
    if (!deuaUrl || !rahasia || !kunciJwt) return balas({ error: "Server belum dikonfigurasi." }, 500);

    // 1) Tanya Apps Script: siapa pemilik token ini?
    const u = new URL(deuaUrl);
    u.searchParams.set("aksi", "musik-verifikasi");
    u.searchParams.set("rahasia", rahasia);
    u.searchParams.set("token", token);
    const r = await fetch(u.toString(), { redirect: "follow" });
    const d = await r.json().catch(() => null);
    if (!d || !d.ok) return balas({ error: "Sesi Deua tidak berlaku. Masuk lagi lewat aplikasi Deua." }, 401);

    // 2) Catat / perbarui pengguna
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { data: p, error } = await admin
      .from("pengguna")
      .upsert(
        { absen_deua: Number(d.absen), nama: String(d.nama || "").slice(0, 80), guru: !!d.guru, terakhir_masuk: new Date().toISOString() },
        { onConflict: "absen_deua" },
      )
      .select("id, nama, guru, absen_deua")
      .single();
    if (error || !p) return balas({ error: "Gagal menyimpan pengguna." }, 500);

    // 3) Terbitkan token Supabase (RLS memakai auth.uid() = pengguna.id)
    const accessToken = await new SignJWT({
      role: "authenticated",
      aud: "authenticated",
      user_metadata: { nama: p.nama, guru: p.guru },
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(p.id)
      .setIssuedAt()
      .setExpirationTime(`${MASA_BERLAKU}s`)
      .sign(new TextEncoder().encode(kunciJwt));

    return balas({
      access_token: accessToken,
      expires_in: MASA_BERLAKU,
      pengguna: { id: p.id, nama: p.nama, guru: p.guru, absen: p.absen_deua },
    });
  } catch (e) {
    return balas({ error: "Terjadi kesalahan server." }, 500);
  }
});
