import Foundation

enum Config {
    static let targetURL = URL(string: "https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec")!
    static let repo = "Fahmixcz/DEUA"
    static let tagPrefix = "ios-v"

    // Hanya situs Google (Apps Script, login, aset) yang tampil di dalam aplikasi; situs lain dibuka di Safari.
    private static let trustedSuffixes = ["google.com", "googleusercontent.com", "gstatic.com", "googleapis.com"]

    static func isTrusted(host: String?) -> Bool {
        guard let h = host?.lowercased(), !h.isEmpty else { return false }
        return trustedSuffixes.contains { h == $0 || h.hasSuffix("." + $0) }
    }

    static var appVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
    }

    static var buildNumber: Int {
        Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
    }
}
