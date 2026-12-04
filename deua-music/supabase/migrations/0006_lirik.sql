-- Deua Music · Tahap 7 (Lirik sinkron)
-- Jalankan SETELAH 0001-0005: SQL Editor → tempel seluruh isi → Run. Aman dijalankan ulang.
--
-- lirik_lrc menyimpan lirik berformat LRC ("[00:12.50] baris lirik"), satu teks per lagu.
-- Pengunggah (sumber 'deua') mengisinya sendiri; aturan RLS yang ada sudah cukup karena
-- lagu hanya boleh ditulis oleh pengunggahnya. Batas 20.000 karakter menjaga ukuran baris.

alter table public.lagu add column if not exists lirik_lrc text;
alter table public.lagu drop constraint if exists lagu_lirik_lrc_ck;
alter table public.lagu add constraint lagu_lirik_lrc_ck
  check (lirik_lrc is null or char_length(lirik_lrc) <= 20000);

-- Pengunggah boleh memperbarui lirik lagunya sendiri (hanya kolom ini).
revoke update on public.lagu from authenticated;
grant update (lirik_lrc) on public.lagu to authenticated;

drop policy if exists lagu_lirik_ubah on public.lagu;
create policy lagu_lirik_ubah on public.lagu for update to authenticated
  using (sumber = 'deua' and pengunggah_id = auth.uid())
  with check (sumber = 'deua' and pengunggah_id = auth.uid());
