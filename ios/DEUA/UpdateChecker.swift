import Foundation

struct UpdateInfo {
    let version: String
    let url: URL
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
            guard isNewer(version, than: Config.appVersion),
                  let html = release["html_url"] as? String,
                  let page = URL(string: html) else { return nil }
            return UpdateInfo(version: version, url: page)
        }
        return nil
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
