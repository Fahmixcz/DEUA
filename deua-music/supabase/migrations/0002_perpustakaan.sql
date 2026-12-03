-- Deua Music · Tahap 2 (Perpustakaan, Playlist, Antrean)
-- Jalankan SETELAH 0001_fondasi.sql: SQL Editor → tempel seluruh isi → Run. Aman dijalankan ulang.
--
-- Aturan RLS dari 0001 sudah cukup untuk tahap ini (playlist, isi_playlist, suka, riwayat
-- hanya bisa diakses pemiliknya; lagu dibaca semua pengguna masuk). Yang ditambahkan di sini
-- adalah batas pemakaian, urutan otomatis, dan indeks supaya satu akun tidak bisa membebani database.

-- ---------------------------------------------------------------------
-- Validasi isi
-- ---------------------------------------------------------------------
alter table public.playlist drop constraint if exists playlist_judul_ck;
alter table public.playlist add constraint playlist_judul_ck check (char_length(btrim(judul)) between 1 and 80);
alter table public.playlist drop constraint if exists playlist_deskripsi_ck;
alter table public.playlist add constraint playlist_deskripsi_ck check (deskripsi is null or char_length(deskripsi) <= 300);
alter table public.isi_playlist alter column urutan set default 0;

-- ---------------------------------------------------------------------
-- Batas: 50 playlist per pengguna, 500 lagu per playlist
-- (pesan galat BATAS_PLAYLIST / BATAS_LAGU dibaca aplikasi untuk menampilkan peringatan)
-- ---------------------------------------------------------------------
create or replace function public.dm_batas_playlist() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from public.playlist where pemilik_id = new.pemilik_id) >= 50 then
    raise exception 'BATAS_PLAYLIST' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists dm_batas_playlist on public.playlist;
create trigger dm_batas_playlist before insert on public.playlist
  for each row execute function public.dm_batas_playlist();

create or replace function public.dm_isi_playlist_masuk() returns trigger
language plpgsql set search_path = public as $$
declare n integer; m integer;
begin
  select count(*), coalesce(max(urutan), 0) into n, m from public.isi_playlist where playlist_id = new.playlist_id;
  if n >= 500 then raise exception 'BATAS_LAGU' using errcode = 'P0001'; end if;
  if new.urutan is null or new.urutan = 0 then new.urutan := m + 1; end if;   -- selalu ditaruh di akhir
  return new;
end $$;
drop trigger if exists dm_isi_playlist_masuk on public.isi_playlist;
create trigger dm_isi_playlist_masuk before insert on public.isi_playlist
  for each row execute function public.dm_isi_playlist_masuk();

-- ---------------------------------------------------------------------
-- Waktu "diubah" playlist ikut diperbarui saat judul/isi berubah
-- ---------------------------------------------------------------------
create or replace function public.dm_sentuh_playlist() returns trigger
language plpgsql set search_path = public as $$
begin
  new.diubah := now();
  return new;
end $$;
drop trigger if exists dm_sentuh_playlist on public.playlist;
create trigger dm_sentuh_playlist before update on public.playlist
  for each row execute function public.dm_sentuh_playlist();

create or replace function public.dm_sentuh_playlist_isi() returns trigger
language plpgsql set search_path = public as $$
begin
  update public.playlist set diubah = now() where id = coalesce(new.playlist_id, old.playlist_id);
  return null;
end $$;
drop trigger if exists dm_sentuh_playlist_isi on public.isi_playlist;
create trigger dm_sentuh_playlist_isi after insert or delete on public.isi_playlist
  for each row execute function public.dm_sentuh_playlist_isi();

-- ---------------------------------------------------------------------
-- Riwayat: simpan 200 terakhir per pengguna
-- ---------------------------------------------------------------------
create or replace function public.dm_pangkas_riwayat() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from public.riwayat
   where pengguna_id = new.pengguna_id
     and id <= (select id from public.riwayat where pengguna_id = new.pengguna_id order by id desc offset 200 limit 1);
  return null;
end $$;
drop trigger if exists dm_pangkas_riwayat on public.riwayat;
create trigger dm_pangkas_riwayat after insert on public.riwayat
  for each row execute function public.dm_pangkas_riwayat();

-- ---------------------------------------------------------------------
-- Indeks untuk daftar di halaman Perpustakaan
-- ---------------------------------------------------------------------
create index if not exists playlist_pemilik_idx on public.playlist (pemilik_id, diubah desc);
create index if not exists isi_playlist_urut_idx on public.isi_playlist (playlist_id, urutan);
create index if not exists suka_waktu_idx on public.suka (pengguna_id, waktu desc);
