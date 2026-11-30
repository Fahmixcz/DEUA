# DEUA untuk iOS (SwiftUI + WKWebView)

Aplikasi iPhone/iPad yang memuat web Apps Script DEUA (`Config.targetURL`, sama dengan Android dan Windows).

- `DEUA/WebContainer.swift` — WKWebView, navigasi aman (situs non-Google dibuka di Safari), jembatan `window.DeuaNative`, unduhan, dialog JavaScript, pemulihan crash.
- `DEUA/BridgeScript.swift` — skrip yang menyuntikkan `window.DeuaNative` (web mendeteksinya seperti di Android) dan menyembunyikan banner Apps Script.
- `DEUA/ContentView.swift`, `SplashView.swift` — layar utama, layar pembuka, layar error, dialog pembaruan.
- `project.yml` — definisi proyek untuk [XcodeGen](https://github.com/yonaskolb/XcodeGen); file `.xcodeproj` dibuat otomatis.

Build lokal (butuh Mac + Xcode): `brew install xcodegen && cd ios && xcodegen && open DEUA.xcodeproj`.
Rilis dibuat otomatis oleh `.github/workflows/ios.yml` (tag `ios-v1.0.<nomor>`, bukan "latest").

## Memasang file .ipa tanpa App Store
1. **Sideloadly** (Windows/Mac): sambungkan iPhone, buka Sideloadly, tarik `DEUA-*.ipa`, masuk dengan Apple ID, klik Start. Di iPhone: Pengaturan → Umum → VPN & Manajemen Perangkat → percayai akun Anda.
2. **AltStore**: pasang AltServer di komputer, lalu buka `.ipa` dari AltStore di iPhone.
Dengan Apple ID gratis, aplikasi kedaluwarsa setelah 7 hari dan harus dipasang ulang (AltStore bisa me-refresh otomatis).

## Ke App Store / TestFlight
Butuh akun Apple Developer berbayar (US$99/tahun) untuk tanda tangan, TestFlight, dan App Store. Catatan: Apple sering menolak aplikasi yang hanya membungkus situs web (Guideline 4.2), jadi lolos tidaknya tidak dijamin.
