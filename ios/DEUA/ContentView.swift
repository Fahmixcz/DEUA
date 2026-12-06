import SwiftUI
import WebKit

final class AppModel: ObservableObject {
    @Published var showSplash = true
    @Published var hasError = false
    @Published var themeBg = Color(red: 0.043, green: 0.071, blue: 0.125)
    @Published var scheme: ColorScheme? = nil
    @Published var showUpdate = false
    @Published var update: UpdateInfo? = nil
    @Published var downloading = false
    @Published var downloadFailed = false

    weak var webView: WKWebView?
    private var splashTimer: DispatchWorkItem?

    init() {
        // Jaga-jaga: layar pembuka tidak boleh menutupi layar selamanya.
        let item = DispatchWorkItem { [weak self] in self?.showSplash = false }
        splashTimer = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 14, execute: item)
    }

    // Halaman utama selesai dimuat: beri waktu singkat agar frame Apps Script tampil, lalu buka layar pembuka.
    func pageReady() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) { [weak self] in self?.showSplash = false }
    }

    func failed() {
        hasError = true
        showSplash = false
    }

    func retry() {
        hasError = false
        if let wv = webView, wv.url != nil, wv.url?.host != nil { wv.reload() } else { webView?.load(URLRequest(url: Config.targetURL)) }
    }

    func applyTheme(bg: String, dark: Bool) {
        if let c = Color(hex: bg) { themeBg = c }
        scheme = dark ? .dark : .light
    }

    @MainActor
    func installUpdate() async {
        guard let info = update, !downloading else { return }
        downloading = true
        let file = await UpdateChecker.download(info)
        downloading = false
        if let file = file { Presenter.share([file]) } else { downloadFailed = true }
    }

    @MainActor
    func checkUpdate() async {
        try? await Task.sleep(nanoseconds: 6_000_000_000)
        if let info = await UpdateChecker.check() {
            update = info
            showUpdate = true
        }
    }
}

struct ContentView: View {
    @StateObject private var model = AppModel()

    var body: some View {
        ZStack {
            model.themeBg.ignoresSafeArea()
            WebContainer(model: model)
                .ignoresSafeArea(.keyboard)
            if model.hasError {
                ErrorView(onRetry: model.retry)
                    .transition(.opacity)
            }
            if model.showSplash {
                SplashView()
                    .transition(.opacity)
                    .zIndex(2)
            }
        }
        .animation(.easeOut(duration: 0.35), value: model.showSplash)
        .animation(.easeOut(duration: 0.25), value: model.hasError)
        .preferredColorScheme(model.scheme)
        .overlay(alignment: .top) {
            if model.downloading {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Mengunduh pembaruan…")
                }
                .padding(12)
                .background(.regularMaterial, in: Capsule())
                .padding(.top, 8)
            }
        }
        .alert("Unduhan gagal", isPresented: $model.downloadFailed) {
            Button("Coba Lagi") { Task { await model.installUpdate() } }
            Button("Tutup", role: .cancel) {}
        }
        .alert("Pembaruan Tersedia", isPresented: $model.showUpdate, presenting: model.update) { info in
            Button("Unduh") { Task { await model.installUpdate() } }
            Button("Nanti", role: .cancel) {}
        } message: { info in
            Text("Versi terbaru DEUA (\(info.version)) sudah tersedia. Setelah diunduh, pilih AltStore atau SideStore untuk memasang.")
        }
        .task { await model.checkUpdate() }
    }
}
