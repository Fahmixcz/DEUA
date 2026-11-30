# Web DEUA (Google Apps Script)

Tiga file ini adalah sumber web yang dimuat aplikasi:

| File | Isi |
| --- | --- |
| `Code.gs` | Server utama (login, data kelas, galeri, dll.) |
| `Sosial.gs` | Fitur Teman (ikuti, simpan, apresiasi, sapaan, privasi) |
| `Index.html` | Tampilan web + jembatan ke aplikasi Android |

## Memasang di Apps Script
1. Buka proyek Apps Script portal, lalu salin isi `Code.gs`, `Sosial.gs`, dan `Index.html` ke file dengan nama yang sama.
2. **Deploy → Kelola deployment → ikon pensil pada deployment yang dipakai → Versi: Versi baru → Deploy.**
   Memakai deployment yang sama menjaga URL `/exec` tetap sama, jadi aplikasi tidak perlu diubah.
   (Jangan pilih "Deployment baru": URL-nya berbeda dan `TARGET_URL` di `WebPortalConfig.kt` harus diganti.)
3. Tutup lalu buka lagi aplikasi.

## Jembatan aplikasi (`Index.html`)
Aplikasi menyuntikkan `window.DeuaNative` ke semua frame. Blok `<script id="deuaAppBridge">` di bagian atas `Index.html`
mendeteksinya; di browser biasa blok itu tidak melakukan apa-apa. `window.DEUA_APP` berisi `{ aktif, versi, kode }`,
dan `<html>` mendapat kelas `deua-app` saat berjalan di aplikasi.
