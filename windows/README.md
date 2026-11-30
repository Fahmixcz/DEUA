# DEUA untuk Windows (Electron)

Jendela desktop yang memuat web Apps Script DEUA (`TARGET_URL` di `main.js`, sama dengan aplikasi Android).

- `main.js` — jendela, navigasi aman, notifikasi, simpan berkas, pengecekan pembaruan.
- `preload.js` — menerima pesan dari web (iframe Apps Script) lewat `window.top.postMessage` dan meneruskannya ke proses utama.
- Web mengenali aplikasi ini dari User-Agent `DEUA-Windows/<versi>` (lihat blok `deuaAppBridge` di `web/Index.html`).

Jalankan lokal: `cd windows && npm install && npm start`. Build: `npm run dist` (hasil di `windows/dist`).
Rilis dibuat otomatis oleh `.github/workflows/windows.yml` dengan tag `win-v1.0.<nomor>`; rilis ini tidak ditandai "latest" agar tidak mengganggu pengecekan update Android.
