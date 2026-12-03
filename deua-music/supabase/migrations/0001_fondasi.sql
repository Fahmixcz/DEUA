-- Deua Music · Tahap 1 (Fondasi)
-- Jalankan di Supabase: SQL Editor → tempel seluruh isi file ini → Run.

-- ---------------------------------------------------------------------
-- Pengguna: cermin akun Deua (satu baris per user_id dari aplikasi Deua)
-- ---------------------------------------------------------------------
create table if not exists public.pengguna (
  id              uuid primary key default gen_random_uuid(),
  deua_user_id    text not null unique check (length(deua_user_id) between 1 and 64),
  nama            text not null,
  guru            boolean not null default false,
  dibuat          timestamptz not null default now(),
  terakhir_masuk  timestamptz
);

-- ---------------------------------------------------------------------
-- Katalog
-- ---------------------------------------------------------------------
create table if not exists public.artis (
  id         bigint generated always as identity primary key,
  nama       text not null,
  foto       text,
  sumber     text not null check (sumber in ('deua','audius','jamendo')),
  id_sumber  text,
  unique (sumber, id_sumber)
);

create table if not exists public.album (
  id         bigint generated always as identity primary key,
  judul      text not null,
  artis_id   bigint references public.artis(id) on delete set null,
  cover      text,
  tahun      integer
);

create table if not exists public.lagu (
  id               bigint generated always as identity primary key,
  judul            text not null,
  artis_id         bigint references public.artis(id) on delete set null,
  artis_nama       text not null default '',          -- salinan nama artis agar tanpa join
  album_id         bigint references public.album(id) on delete set null,
  album_judul      text,
  durasi_detik     integer,
  isrc             text,
  sumber           text not null check (sumber in ('deua','audius','jamendo')),
  id_sumber        text not null,                     -- id di Audius/Jamendo; untuk sumber 'deua' diisi id sendiri
  url_audio        text,                              -- hanya untuk sumber 'deua' (path di Storage)
  lisensi          text,
  cover            text,
  diputar_jumlah   integer not null default 0,
  aktif            boolean not null default true,
  dibuat           timestamptz not null default now(),
  unique (sumber, id_sumber)
);
create index if not exists lagu_isrc_idx on public.lagu (isrc) where isrc is not null;
create index if not exists lagu_judul_idx on public.lagu using gin (to_tsvector('simple', judul || ' ' || artis_nama));

-- ---------------------------------------------------------------------
-- Perpustakaan pengguna
-- ---------------------------------------------------------------------
create table if not exists public.playlist (
  id          bigint generated always as identity primary key,
  pemilik_id  uuid not null references public.pengguna(id) on delete cascade,
  judul       text not null,
  deskripsi   text,
  publik      boolean not null default false,
  cover       text,
  dibuat      timestamptz not null default now(),
  diubah      timestamptz not null default now()
);

create table if not exists public.isi_playlist (
  playlist_id  bigint not null references public.playlist(id) on delete cascade,
  lagu_id      bigint not null references public.lagu(id) on delete cascade,
  urutan       integer not null,
  ditambah     timestamptz not null default now(),
  primary key (playlist_id, lagu_id)
);

create table if not exists public.suka (
  pengguna_id  uuid not null references public.pengguna(id) on delete cascade,
  lagu_id      bigint not null references public.lagu(id) on delete cascade,
  waktu        timestamptz not null default now(),
  primary key (pengguna_id, lagu_id)
);

create table if not exists public.riwayat (
  id           bigint generated always as identity primary key,
  pengguna_id  uuid not null references public.pengguna(id) on delete cascade,
  lagu_id      bigint not null references public.lagu(id) on delete cascade,
  waktu        timestamptz not null default now(),
  selesai      boolean not null default false
);
create index if not exists riwayat_pengguna_idx on public.riwayat (pengguna_id, waktu desc);

-- ---------------------------------------------------------------------
-- Keamanan (RLS). Login memakai JWT buatan fungsi deua-login:
-- role = authenticated, sub = pengguna.id  →  auth.uid() = pengguna.id
-- ---------------------------------------------------------------------
alter table public.pengguna     enable row level security;
alter table public.artis        enable row level security;
alter table public.album        enable row level security;
alter table public.lagu         enable row level security;
alter table public.playlist     enable row level security;
alter table public.isi_playlist enable row level security;
alter table public.suka         enable row level security;
alter table public.riwayat      enable row level security;

-- pengguna: hanya baca baris sendiri (penulisan hanya lewat fungsi deua-login dengan service role)
drop policy if exists pengguna_baca on public.pengguna;
create policy pengguna_baca on public.pengguna for select to authenticated using (id = auth.uid());

-- katalog: semua pengguna masuk boleh membaca
drop policy if exists artis_baca on public.artis;
create policy artis_baca on public.artis for select to authenticated using (true);
drop policy if exists album_baca on public.album;
create policy album_baca on public.album for select to authenticated using (true);
drop policy if exists lagu_baca on public.lagu;
create policy lagu_baca on public.lagu for select to authenticated using (aktif);

-- lagu dari Audius/Jamendo boleh dicatat pengguna saat pertama diputar (sumber 'deua' hanya admin)
drop policy if exists lagu_catat on public.lagu;
create policy lagu_catat on public.lagu for insert to authenticated
  with check (sumber in ('audius','jamendo') and url_audio is null and aktif);

-- playlist
drop policy if exists playlist_pemilik on public.playlist;
create policy playlist_pemilik on public.playlist for all to authenticated
  using (pemilik_id = auth.uid()) with check (pemilik_id = auth.uid());
drop policy if exists playlist_publik on public.playlist;
create policy playlist_publik on public.playlist for select to authenticated using (publik);

drop policy if exists isi_playlist_pemilik on public.isi_playlist;
create policy isi_playlist_pemilik on public.isi_playlist for all to authenticated
  using (exists (select 1 from public.playlist p where p.id = playlist_id and p.pemilik_id = auth.uid()))
  with check (exists (select 1 from public.playlist p where p.id = playlist_id and p.pemilik_id = auth.uid()));
drop policy if exists isi_playlist_publik on public.isi_playlist;
create policy isi_playlist_publik on public.isi_playlist for select to authenticated
  using (exists (select 1 from public.playlist p where p.id = playlist_id and p.publik));

-- suka & riwayat: milik sendiri
drop policy if exists suka_sendiri on public.suka;
create policy suka_sendiri on public.suka for all to authenticated
  using (pengguna_id = auth.uid()) with check (pengguna_id = auth.uid());
drop policy if exists riwayat_sendiri on public.riwayat;
create policy riwayat_sendiri on public.riwayat for all to authenticated
  using (pengguna_id = auth.uid()) with check (pengguna_id = auth.uid());
