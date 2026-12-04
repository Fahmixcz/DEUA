-- Deua Music · Tahap 3 (Impor playlist Spotify / YouTube / CSV / teks)
-- Jalankan SETELAH 0001 dan 0002: SQL Editor → tempel seluruh isi → Run. Aman dijalankan ulang.
--
-- Penulisan ke tabel ini hanya dilakukan fungsi Edge "deua-impor" (service role).
-- Pengguna hanya boleh MEMBACA impor miliknya sendiri (RLS di bawah).

create table if not exists public.impor_job (
  id           uuid primary key default gen_random_uuid(),
  pengguna_id  uuid not null references public.pengguna(id) on delete cascade,
  asal         text not null check (asal in ('spotify','youtube','csv','teks')),
  url_asal     text,
  judul_asal   text,                                   -- judul playlist di sumbernya
  status       text not null default 'berjalan' check (status in ('berjalan','selesai','gagal')),
  total        integer not null default 0,
  cocok        integer not null default 0,
  mungkin      integer not null default 0,
  tidak        integer not null default 0,
  terpotong    boolean not null default false,         -- true bila sumber punya lebih dari 500 lagu
  playlist_id  bigint references public.playlist(id) on delete set null,
  dibuat       timestamptz not null default now()
);
create index if not exists impor_job_pengguna_idx on public.impor_job (pengguna_id, dibuat desc);

create table if not exists public.impor_baris (
  id           bigint generated always as identity primary key,
  job_id       uuid not null references public.impor_job(id) on delete cascade,
  urut         integer not null,
  judul_asal   text not null,
  artis_asal   text not null default '',
  isrc_asal    text,
  durasi_asal  integer,                                -- detik
  cover_asal   text,
  status       text not null default 'menunggu' check (status in ('menunggu','cocok','mungkin','tidak')),
  skor_cocok   real,
  metode       text,                                   -- isrc | teks
  hasil        jsonb,                                  -- kandidat terbaik (untuk status cocok)
  kandidat     jsonb,                                  -- sampai 3 kandidat teratas
  lagu_id      bigint references public.lagu(id) on delete set null
);
create index if not exists impor_baris_job_idx on public.impor_baris (job_id, urut);

alter table public.impor_job   enable row level security;
alter table public.impor_baris enable row level security;

drop policy if exists impor_job_baca on public.impor_job;
create policy impor_job_baca on public.impor_job for select to authenticated using (pengguna_id = auth.uid());

drop policy if exists impor_baris_baca on public.impor_baris;
create policy impor_baris_baca on public.impor_baris for select to authenticated
  using (exists (select 1 from public.impor_job j where j.id = job_id and j.pengguna_id = auth.uid()));

-- Kebersihan: hapus impor yang lebih dari 30 hari. Jalankan manual, atau jadwalkan lewat pg_cron.
create or replace function public.dm_bersihkan_impor() returns void
language sql set search_path = public as $$
  delete from public.impor_job where dibuat < now() - interval '30 days';
$$;
