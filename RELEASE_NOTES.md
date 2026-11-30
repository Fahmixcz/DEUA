## Perbaikan stabilitas aplikasi

**Pembaruan tidak bisa terpasang (penyebab utama "tidak stabil")**
- Kunci tanda tangan APK sebelumnya dibuat ulang di setiap build, sehingga Android menolak memasang versi baru di atas versi lama. Sekarang kunci tetap dipakai di semua rilis berikutnya.
- **Untuk versi ini: hapus (uninstall) aplikasi DEUA versi lama sekali, lalu pasang `Deua.apk` ini.** Setelah itu pembaruan berikutnya bisa dipasang langsung tanpa menghapus.

**Aplikasi lebih stabil**
- Proses render WebView yang mati (kehabisan memori/crash) kini dipulihkan otomatis, tidak lagi menutup seluruh aplikasi.
- Rendering memakai akselerasi GPU (sebelumnya dipaksa software sehingga berat dan patah-patah).
- Aplikasi tidak lagi dimuat ulang (dan sesi hilang) saat mode gelap sistem, ukuran font, atau bahasa berubah.
- Halaman error server (HTTP 5xx) menampilkan layar "Koneksi Terputus" dengan tombol coba lagi.
- Notifikasi ganda dari pesan yang sama dicegah.

**Keamanan**
- Hanya situs Google (Apps Script, login) yang dibuka di dalam aplikasi; tautan lain (mis. Instagram) dibuka di browser.
- Jembatan `DeuaNative` hanya tersedia di halaman utama, tidak di popup.
- Akses file/konten WebView dimatikan.

## Terhubung dengan web
- Folder `web/` berisi versi web terbaru (`Index.html`, `Code.gs`, `Sosial.gs`), juga tersedia sebagai `DEUA-web-appsscript.zip`.
- Di dalam aplikasi, web kini: menyimpan unduhan (poster, gambar menfess) lewat dialog "Simpan sebagai", menyalin teks ke papan klip, menyesuaikan warna status bar dengan mode gelap/terang web, menyembunyikan tombol unduh aplikasi, dan menampilkan petunjuk bahwa login Google hanya lewat browser (Google memblokir login di WebView).
- Tombol "Unduh untuk Android" di web selalu menunjuk rilis terbaru (`releases/latest/download/Deua.apk`).

Cara memasang web: lihat `web/README.md`.
