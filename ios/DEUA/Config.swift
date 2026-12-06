import Foundation

enum Config {
    static let targetURL = URL(string: "https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec")!
    static let repo = "Fahmixcz/DEUA"
    static let tagPrefix = "ios-v"

    // Tampilan utama (punya jembatan): hanya Apps Script dan login. Situs sendiri: lembar terpisah tanpa jembatan.
    private static let appHosts: Set<String> = ["script.google.com", "accounts.google.com"]
    private static let popupHosts: Set<String> = ["deua-music.servercupwaiserv.workers.dev"]

    enum Target { case app, popup, external }

    // Tautan di halaman Google sering dibungkus https://www.google.com/url?q=...
    static func unwrap(_ url: URL) -> URL {
        guard url.host == "www.google.com", url.path == "/url",
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let q = items.first(where: { $0.name == "q" || $0.name == "url" })?.value,
              let inner = URL(string: q), inner.scheme?.hasPrefix("http") == true else { return url }
        return inner
    }

    static func target(of url: URL) -> Target {
        let u = unwrap(url)
        guard u.scheme == "https", let h = u.host?.lowercased() else { return .external }
        if appHosts.contains(h) || h.hasSuffix(".googleusercontent.com") { return .app }
        return popupHosts.contains(h) ? .popup : .external
    }

    // Asal yang boleh memakai kamera/mikrofon dan memanggil jembatan.
    static func isWebApp(host: String?) -> Bool {
        guard let h = host?.lowercased() else { return false }
        return h == "script.google.com" || h.hasSuffix(".googleusercontent.com")
    }

    static var appVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
    }

    static var buildNumber: Int {
        Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
    }
}
