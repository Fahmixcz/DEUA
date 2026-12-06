import SwiftUI
import UIKit
import UserNotifications
import WebKit

// Pembungkus agar WKUserContentController tidak menahan Coordinator selamanya.
private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

struct WebContainer: UIViewRepresentable {
    @ObservedObject var model: AppModel

    func makeCoordinator() -> Coordinator { Coordinator(model) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()            // sesi login tersimpan
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.applicationNameForUserAgent = "DEUA-iOS/\(Config.appVersion)"

        let controller = WKUserContentController()
        controller.add(WeakScriptHandler(context.coordinator), name: "deua")
        controller.addUserScript(WKUserScript(source: BridgeScript.source, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        controller.addUserScript(WKUserScript(source: BridgeScript.banner, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        config.userContentController = controller

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.bounces = false

        model.webView = webView
        webView.load(URLRequest(url: Config.targetURL))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    // MARK: - Coordinator

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
        private let model: AppModel
        private var gotFullTheme = false
        private var lastDownload: URL?
        private var lastNotification: (key: String, at: Date) = ("", .distantPast)

        init(_ model: AppModel) { self.model = model }

        // MARK: Navigasi

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
            // Frame di dalam halaman (iframe Apps Script) dibiarkan memuat sendiri.
            if navigationAction.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }

            let scheme = url.scheme?.lowercased() ?? ""
            if ["about", "blob", "data", "javascript"].contains(scheme) { decisionHandler(.allow); return }
            if scheme == "http" || scheme == "https" {
                switch Config.target(of: url) {
                case .app:
                    decisionHandler(.allow)
                case .popup:
                    openPopup(url, from: webView)
                    decisionHandler(.cancel)
                case .external:
                    UIApplication.shared.open(Config.unwrap(url))   // Drive, YouTube, Spotify, dll.
                    decisionHandler(.cancel)
                }
                return
            }
            UIApplication.shared.open(url)              // tel:, mailto:, dll.
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            if navigationResponse.isForMainFrame,
               let http = navigationResponse.response as? HTTPURLResponse, http.statusCode >= 500 {
                model.failed()
            }
            decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
        }

        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            MeetingSession.shared.clear()
            model.hasError = false
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.evaluateJavaScript(BridgeScript.banner, completionHandler: nil)
            model.pageReady()
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            handleFailure(error)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            handleFailure(error)
        }

        private func handleFailure(_ error: Error) {
            let e = error as NSError
            if e.code == NSURLErrorCancelled { return }
            if e.domain == "WebKitErrorDomain" && e.code == 102 { return }   // dialihkan jadi unduhan
            model.failed()
        }

        // Proses web mati (kehabisan memori): muat ulang otomatis, aplikasi tidak ikut tertutup.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            MeetingSession.shared.clear()
            webView.reload()
        }

        // MARK: Unduhan biasa (http/https)

        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                      suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("deua-dl-\(UUID().uuidString)")
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let dest = dir.appendingPathComponent(Self.safeName(suggestedFilename))
            lastDownload = dest
            completionHandler(dest)
        }

        func downloadDidFinish(_ download: WKDownload) {
            if let file = lastDownload { Presenter.share([file]) }
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            lastDownload = nil
        }

        // MARK: Jendela baru, dialog JavaScript

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            let url = navigationAction.request.url
            let blank = url == nil || url?.absoluteString.isEmpty == true || url?.absoluteString == "about:blank"
            if let url = url, !blank, Config.target(of: url) == .external {
                UIApplication.shared.open(Config.unwrap(url))
                return nil
            }
            let popup = PopupWebController(configuration: configuration)
            guard Presenter.present(UINavigationController(rootViewController: popup)) else { return nil }
            return popup.webView
        }

        private func openPopup(_ url: URL, from webView: WKWebView) {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .default()
            config.allowsInlineMediaPlayback = true
            let popup = PopupWebController(configuration: config)
            popup.webView.load(URLRequest(url: url))
            Presenter.present(UINavigationController(rootViewController: popup))
        }

        // Kamera & mikrofon untuk halaman DEUA; izin sistem iOS tetap ditanyakan sekali.
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(Config.isWebApp(host: origin.host) ? .grant : .deny)
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            if !Presenter.present(alert) { completionHandler() }
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Batal", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            if !Presenter.present(alert) { completionHandler(false) }
        }

        func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
            let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            alert.addTextField { $0.text = defaultText }
            alert.addAction(UIAlertAction(title: "Batal", style: .cancel) { _ in completionHandler(nil) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
                completionHandler(alert?.textFields?.first?.text ?? "")
            })
            if !Presenter.present(alert) { completionHandler(nil) }
        }

        // MARK: Jembatan web -> aplikasi

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard Config.isWebApp(host: message.frameInfo.securityOrigin.host),
                  let body = message.body as? [String: Any],
                  let fn = body["fn"] as? String else { return }
            let args = body["args"] as? [Any] ?? []
            func str(_ i: Int) -> String { i < args.count ? (args[i] as? String ?? "") : "" }

            switch fn {
            case "sesi":
                MeetingSession.shared.set(kind: str(1), active: (args.first as? Bool) ?? false)
            case "saveDataUrl":
                saveDataUrl(str(0), str(1))
            case "copyText":
                UIPasteboard.general.string = String(str(0).prefix(1_000_000))
                haptic(.light)
            case "share":
                let text = [str(1), str(2)].filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.joined(separator: "\n")
                let content = text.isEmpty ? str(0) : text
                if !content.isEmpty { Presenter.share([content]) }
            case "syncTheme":
                if !gotFullTheme, let dark = args.first as? Bool {
                    model.applyTheme(bg: str(1), dark: dark)
                }
            case "temaLengkap":
                applyFullTheme(str(0))
            case "notify":
                notify(title: str(0), body: str(1))
            case "vibrate":
                haptic(.medium)
            default:
                break
            }
        }

        private func applyFullTheme(_ json: String) {
            guard let data = json.data(using: .utf8),
                  let t = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let bg = t["bg"] as? String, Color(hex: bg) != nil else { return }
            gotFullTheme = true
            model.applyTheme(bg: bg, dark: (t["gelap"] as? Bool) ?? false)
        }

        private func saveDataUrl(_ dataUrl: String, _ name: String) {
            guard dataUrl.hasPrefix("data:"), dataUrl.count < 60_000_000,
                  let comma = dataUrl.firstIndex(of: ",") else { return }
            let header = String(dataUrl[dataUrl.startIndex..<comma]).lowercased()
            let payload = String(dataUrl[dataUrl.index(after: comma)...])
            let bytes: Data? = header.contains(";base64")
                ? Data(base64Encoded: payload, options: .ignoreUnknownCharacters)
                : payload.removingPercentEncoding?.data(using: .utf8)
            guard let data = bytes else { return }

            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("deua-save-\(UUID().uuidString)")
            do {
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let file = dir.appendingPathComponent(Self.safeName(name.isEmpty ? "unduhan_deua" : name))
                try data.write(to: file)
                Presenter.share([file])   // lembar bagikan: "Simpan ke Berkas" / "Simpan Gambar"
            } catch {
                haptic(.heavy)
            }
        }

        private func notify(title: String, body: String) {
            let t = String(title.prefix(120)).isEmpty ? "DEUA" : String(title.prefix(120))
            let b = String(body.prefix(500))
            let key = t + "|" + b
            if lastNotification.key == key, Date().timeIntervalSince(lastNotification.at) < 8 { return }   // cegah dobel
            lastNotification = (key, Date())

            let center = UNUserNotificationCenter.current()
            center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
                guard granted else { return }
                let content = UNMutableNotificationContent()
                content.title = t
                content.body = b
                content.sound = .default
                center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
            }
        }

        private func haptic(_ style: UIImpactFeedbackGenerator.FeedbackStyle) {
            UIImpactFeedbackGenerator(style: style).impactOccurred()
        }

        private static func safeName(_ name: String) -> String {
            let bad = CharacterSet(charactersIn: "\\/:*?\"<>|")
            let cleaned = name.components(separatedBy: bad).joined(separator: "_")
            let trimmed = String(cleaned.prefix(120))
            return trimmed.isEmpty ? "unduhan_deua" : trimmed
        }
    }
}
