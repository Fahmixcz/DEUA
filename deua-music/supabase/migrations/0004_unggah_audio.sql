-- Deua Music · Tahap 4 (Unggah audio Deua)
-- Jalankan di Supabase: SQL Editor → tempel seluruh isi file ini → Run.

-- ---------------------------------------------------------------------
-- Kolom tambahan di tabel lagu
-- ---------------------------------------------------------------------
alter table public.lagu add column if not exists pengunggah_id uuid references public.pengguna(id) on delete set null;
alter table public.lagu add column if not exists lisensi_dikonfirmasi boolean not null default false;
create index if not exists lagu_pengunggah_idx on public.lagu (pengunggah_id) where pengunggah_id is not null;

-- ---------------------------------------------------------------------
-- Bucket penyimpanan (publik untuk dibaca; hanya pemilik folder yang boleh menulis)
--   audio  : maksimal 15 MB per file
--   sampul : maksimal 1 MB per file (aplikasi mengecilkan gambar sebelum diunggah)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('audio',  'audio',  true, 15728640, array['audio/mpeg','audio/mp3','audio/mp4','audio/m4a','audio/x-m4a','audio/aac','audio/ogg','audio/opus','audio/wav','audio/x-wav','audio/wave','audio/flac','audio/x-flac','audio/webm']),
  ('sampul', 'sampul', true, 1048576,  array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Path file selalu  <id pengguna>/<nama file>  sehingga pemilik bisa dicek dari nama foldernya.
drop policy if exists deua_unggah_tulis on storage.objects;
create policy deua_unggah_tulis on storage.objects for insert to authenticated
  with check (bucket_id in ('audio','sampul') and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists deua_unggah_hapus on storage.objects;
create policy deua_unggah_hapus on storage.objects for delete to authenticated
  using (bucket_id in ('audio','sampul') and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- Aturan tabel lagu untuk sumber 'deua'
-- ---------------------------------------------------------------------
-- Boleh dicatat hanya oleh pengunggah, dengan file di foldernya sendiri dan konfirmasi lisensi dicentang.
drop policy if exists lagu_unggah_deua on public.lagu;
create policy lagu_unggah_deua on public.lagu for insert to authenticated
  with check (
    sumber = 'deua' and aktif and lisensi_dikonfirmasi
    and pengunggah_id = auth.uid()
    and url_audio is not null and url_audio like auth.uid()::text || '/%'
    and length(judul) between 1 and 120 and length(artis_nama) between 1 and 120
    and (cover is null or cover like '%/storage/v1/object/public/sampul/' || auth.uid()::text || '/%')
  );

-- Pengunggah boleh menghapus lagunya sendiri (riwayat, suka, isi playlist ikut terhapus otomatis).
drop policy if exists lagu_hapus_deua on public.lagu;
create policy lagu_hapus_deua on public.lagu for delete to authenticated
  using (sumber = 'deua' and pengunggah_id = auth.uid());

-- Batas 20 unggahan per akun agar penyimpanan gratis (1 GB) tidak cepat habis.
create or replace function public.batasi_unggahan() returns trigger language plpgsql as $$
begin
  if new.sumber = 'deua' and (select count(*) from public.lagu where pengunggah_id = new.pengunggah_id and sumber = 'deua') >= 20 then
    raise exception 'BATAS_UNGGAH' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists lagu_batasi_unggahan on public.lagu;
create trigger lagu_batasi_unggahan before insert on public.lagu for each row execute function public.batasi_unggahan();
