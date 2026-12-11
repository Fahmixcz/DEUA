# API cPanel -> DEUA (Apps Script)

`pemanggil -> kirim.php (X-API-Key) -> Web App ?api=1 (token) -> tab ApiData`

## Pasang
1. Apps Script: tambahkan `web/Api.gs` sebagai file `Api`, dan salin `doGet` + `doPost` terbaru dari `web/Code.gs`.
2. Script Properties: `API_TOKEN` (acak, min. 32 karakter). `SHEET_ID` opsional.
3. Deploy -> Manage deployments -> pensil -> New version (URL tetap). Execute as: Me, akses: Anyone.
4. cPanel: salin `deua_config.contoh.php` ke `/home/USERNAME/deua_config.php`, isi `gas_token` dan `client_key`.
5. cPanel: unggah `public_html/api/kirim.php` ke `/home/USERNAME/public_html/api/`.

Butuh HTTPS dan PHP 7.4+ dengan cURL. Jangan taruh `client_key` di JavaScript frontend.

## Uji
- Browser: `<URL_EXEC>?api=1` membalas `"API aktif"`; tanpa `?api=1` DEUA tampil biasa.
- Postman / curl:

```bash
curl -X POST https://domainanda.com/api/kirim.php \
  -H "X-API-Key: KUNCI_KLIEN" -H "Content-Type: application/json" \
  -d '{"action":"save","data":{"nama":"Fahmi","pesan":"Halo"}}'
```

Daftar 50 data terakhir: `{"action":"list"}`. Setelah timeout, kirim ulang dengan `request_id` yang sama agar tidak dobel.

## Website (deua.my.id)
`public_html/index.php`, `menfess/`, dan `login/` menampilkan Web App DEUA lewat iframe.
