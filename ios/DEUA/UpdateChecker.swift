import CryptoKit
import Foundation

struct UpdateInfo {
    let version: String
    let asset: URL
    let sha256: String?
}

enum UpdateChecker {
    static func check() async -> UpdateInfo? {
        guard let url = URL(string: "https://api.github.com/repos/\(Config.repo)/releases?per_page=20") else { return nil }
        var request = URLRequest(url: url, timeoutInterval: 8)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue("DEUA-iOS", forHTTPHeaderField: "User-Agent")

        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,   // repo privat: dilewati diam-diam
              let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return nil }

        for release in list {
            let tag = release["tag_name"] as? String ?? ""
            let draft = release["draft"] as? Bool ?? false
            let pre = release["prerelease"] as? Bool ?? false
            guard tag.hasPrefix(Config.tagPrefix), !draft, !pre else { continue }
            let version = String(tag.dropFirst(Config.tagPrefix.count))
            let assets = release["assets"] as? [[String: Any]] ?? []
            guard isNewer(version, than: Config.appVersion),
                  let ipa = assets.first(where: { ($0["name"] as? String ?? "").hasSuffix(".ipa") }),
                  let link = ipa["browser_download_url"] as? String,
                  let asset = URL(string: link), asset.scheme == "https" else { return nil }
            let digest = (ipa["digest"] as? String).flatMap { $0.hasPrefix("sha256:") ? String($0.dropFirst(7)) : nil }
            return UpdateInfo(version: version, asset: asset, sha256: digest)
        }
        return nil
    }

    // iOS tidak mengizinkan aplikasi memasang dirinya sendiri: berkas .ipa diunduh di dalam aplikasi,
    // lalu diserahkan ke AltStore / SideStore lewat lembar bagikan.
    static func download(_ info: UpdateInfo) async -> URL? {
        guard let (temp, response) = try? await URLSession.shared.download(from: info.asset),
              (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        let dest = FileManager.default.temporaryDirectory.appendingPathComponent("DEUA-\(info.version).ipa")
        try? FileManager.default.removeItem(at: dest)
        guard (try? FileManager.default.moveItem(at: temp, to: dest)) != nil else { return nil }
        if let expected = info.sha256 {
            guard let data = try? Data(contentsOf: dest, options: .mappedIfSafe) else { return nil }
            let actual = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            guard actual == expected.lowercased() else { return nil }
        }
        return dest
    }

    static func isNewer(_ a: String, than b: String) -> Bool {
        func parts(_ s: String) -> [Int] { s.split(separator: ".").map { Int($0.prefix(while: { $0.isNumber })) ?? 0 } }
        let x = parts(a), y = parts(b)
        for i in 0..<max(x.count, y.count) {
            let p = i < x.count ? x[i] : 0
            let q = i < y.count ? y[i] : 0
            if p != q { return p > q }
        }
        return false
    }
}
