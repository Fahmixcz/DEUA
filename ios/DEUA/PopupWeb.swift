import UIKit
import WebKit

// Halaman milik sendiri (mis. Deua Music, Menfess) tampil di lembar dalam aplikasi, TANPA jembatan DeuaNative.
final class PopupWebController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    let webView: WKWebView

    init(configuration: WKWebViewConfiguration) {
        configuration.userContentController = WKUserContentController()
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init(nibName: nil, bundle: nil)
        webView.navigationDelegate = self
        webView.uiDelegate = self
    }

    required init?(coder: NSCoder) { fatalError("tidak dipakai") }

    override func loadView() { view = webView }

    override func viewDidLoad() {
        super.viewDidLoad()
        navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in
            self?.dismiss(animated: true)
        })
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.targetFrame?.isMainFrame == false || ["about", "blob", "data"].contains(url.scheme?.lowercased() ?? "") {
            decisionHandler(.allow)
            return
        }
        if Config.target(of: url) == .external {
            UIApplication.shared.open(Config.unwrap(url))
            decisionHandler(.cancel)
            if webView.url == nil || webView.url?.absoluteString == "about:blank" { dismiss(animated: true) }
            return
        }
        decisionHandler(.allow)
    }

    func webViewDidClose(_ webView: WKWebView) { dismiss(animated: true) }
}
