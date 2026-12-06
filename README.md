# DEUA

| Folder | Isi |
| --- | --- |
| `web/` | Sumber Google Apps Script (lihat `web/README.md`) |
| `app/` | Android (Kotlin, WebView) |
| `ios/` | iPhone/iPad (SwiftUI, XcodeGen) |
| `windows/` | PC Windows (Electron) |
| `.github/workflows/` | Build & rilis otomatis |

## Rilis
1. Buat branch, ubah kode, buka Pull Request. CI hanya membangun; berkas uji ada di **Actions → run → Artifacts**.
2. Merge ke `main`: rilis terbit otomatis (`v1.0.N` APK, `ios-v1.0.N` IPA, `win-v1.0.N` EXE) dan **semua pengguna ditawari pembaruan**. Uji dulu sebelum merge.

## Build lokal
- Android: `cp signing/deua-debug.keystore debug.keystore && gradle assembleDebug` (JDK 21, Android SDK 36)
- Windows: `cd windows && npm install && npm run dist`
- iOS (macOS): `cd ios && brew install xcodegen && xcodegen generate`, lalu buka `DEUA.xcodeproj`

## Mengganti URL web
`app/src/main/java/com/example/ui/portal/WebPortalConfig.kt`, `ios/DEUA/Config.swift`, `windows/main.js`.
Daftar situs yang boleh terbuka di dalam aplikasi: `POPUP_HOSTS` di file yang sama (Windows: `windows/media.js`).
