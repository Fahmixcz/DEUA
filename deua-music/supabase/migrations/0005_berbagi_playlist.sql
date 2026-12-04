-- Deua Music · Tahap 5 (Berbagi playlist)
-- Jalankan SETELAH 0001-0004: SQL Editor → tempel seluruh isi → Run. Aman dijalankan ulang.
--
-- Aturan RLS dari 0001 sudah mengizinkan pengguna masuk MEMBACA playlist (dan isinya) yang publik = true:
--   playlist_publik, isi_playlist_publik, lagu_baca. Penulisan tetap hanya oleh pemilik (playlist_pemilik).
-- Yang ditambahkan di sini: dua fungsi supaya nama pembuat bisa ditampilkan tanpa membuka tabel pengguna
-- (yang berisi user_id Deua), dan penyalinan playlist ke akun sendiri dalam satu langkah.

-- Info pratinjau satu playlist publik (atau milik sendiri). Hanya kolom yang aman dibagikan.
create or replace function public.info_playlist_publik(p_id bigint)
returns table (id bigint, judul text, deskripsi text, cover text, pembuat_id uuid, pembuat text, jumlah bigint, diubah timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.judul, p.deskripsi, p.cover, p.pemilik_id, u.nama,
         (select count(*) from public.isi_playlist i where i.playlist_id = p.id), p.diubah
    from public.playlist p join public.pengguna u on u.id = p.pemilik_id
   where p.id = p_id and (p.publik or p.pemilik_id = auth.uid());
$$;
revoke all on function public.info_playlist_publik(bigint) from public, anon;
grant execute on function public.info_playlist_publik(bigint) to authenticated;

-- Salin playlist publik ke akun pemanggil (bukan publik secara bawaan). Batas 50 playlist / 500 lagu tetap berlaku
-- lewat trigger dari 0002. Mengembalikan id playlist baru.
create or replace function public.salin_playlist(p_id bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); baru bigint; src public.playlist%rowtype;
begin
  if uid is null then raise exception 'SESI' using errcode = 'P0001'; end if;
  select * into src from public.playlist where id = p_id and (publik or pemilik_id = uid);
  if not found then raise exception 'TIDAK_ADA' using errcode = 'P0001'; end if;
  insert into public.playlist (pemilik_id, judul, deskripsi, cover, publik)
    values (uid, src.judul, src.deskripsi, src.cover, false) returning id into baru;
  insert into public.isi_playlist (playlist_id, lagu_id, urutan)
    select baru, i.lagu_id, row_number() over (order by i.urutan) from public.isi_playlist i
     join public.lagu l on l.id = i.lagu_id and l.aktif
    where i.playlist_id = p_id order by i.urutan;
  return baru;
end $$;
revoke all on function public.salin_playlist(bigint) from public, anon;
grant execute on function public.salin_playlist(bigint) to authenticated;

-- Indeks kecil untuk daftar playlist publik per pemilik
create index if not exists playlist_publik_idx on public.playlist (pemilik_id) where publik;
