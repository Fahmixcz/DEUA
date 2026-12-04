-- Deua Music · 0007 Perketat keamanan (hasil pemeriksaan advisor Supabase)
-- Jalankan SETELAH 0001-0006. Aman dijalankan ulang.

-- Fungsi pembatas unggahan sebelumnya tanpa search_path tetap.
alter function public.batasi_unggahan() set search_path = public;
