import SwiftUI

struct SplashView: View {
    @State private var pulse = false
    @State private var slide = false

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(red: 0.07, green: 0.09, blue: 0.27), Color(red: 0.04, green: 0.07, blue: 0.13), Color(red: 0.03, green: 0.25, blue: 0.32)],
                startPoint: .topLeading, endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            VStack(spacing: 8) {
                ZStack {
                    Circle()
                        .fill(RadialGradient(colors: [Color.cyan.opacity(0.55), .clear], center: .center, startRadius: 4, endRadius: 90))
                        .frame(width: 190, height: 190)
                        .scaleEffect(pulse ? 1.1 : 0.9)
                        .opacity(pulse ? 1 : 0.55)
                    Image("Logo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 104, height: 104)
                        .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                        .shadow(color: .black.opacity(0.5), radius: 16, y: 8)
                        .offset(y: pulse ? -5 : 0)
                }
                Text("DEUA")
                    .font(.system(size: 30, weight: .heavy))
                    .tracking(9)
                    .foregroundStyle(
                        LinearGradient(colors: [Color(red: 0.88, green: 0.95, blue: 1), Color(red: 0.65, green: 0.71, blue: 0.99)], startPoint: .leading, endPoint: .trailing)
                    )
                Text("PORTAL DIGITAL")
                    .font(.system(size: 11, weight: .bold))
                    .tracking(5)
                    .foregroundColor(Color(red: 0.49, green: 0.83, blue: 0.99))

                Capsule()
                    .fill(Color.white.opacity(0.12))
                    .frame(width: 200, height: 4)
                    .overlay(
                        GeometryReader { geo in
                            Capsule()
                                .fill(LinearGradient(colors: [Color(red: 0.22, green: 0.74, blue: 0.97), Color(red: 0.51, green: 0.55, blue: 0.97)], startPoint: .leading, endPoint: .trailing))
                                .frame(width: geo.size.width * 0.42)
                                .offset(x: slide ? geo.size.width * 1.1 : -geo.size.width * 0.5)
                        }
                        .clipShape(Capsule())
                    )
                    .padding(.top, 20)

                Text("Menghubungkan ke server…")
                    .font(.system(size: 12))
                    .foregroundColor(Color(red: 0.58, green: 0.64, blue: 0.72))
                    .padding(.top, 6)
            }
        }
        .onAppear {
            withAnimation(.easeInOut(duration: 2.4).repeatForever(autoreverses: true)) { pulse = true }
            withAnimation(.easeInOut(duration: 1.25).repeatForever(autoreverses: false)) { slide = true }
        }
    }
}

struct ErrorView: View {
    let onRetry: () -> Void

    var body: some View {
        ZStack {
            Color(red: 0.04, green: 0.07, blue: 0.13).ignoresSafeArea()
            VStack(spacing: 14) {
                Image(systemName: "wifi.slash")
                    .font(.system(size: 34, weight: .semibold))
                    .foregroundColor(Color(red: 0.49, green: 0.83, blue: 0.99))
                    .frame(width: 84, height: 84)
                    .background(Circle().fill(Color.cyan.opacity(0.12)))
                Text("Koneksi Terputus")
                    .font(.system(size: 21, weight: .bold))
                    .foregroundColor(.white)
                Text("Tidak dapat terhubung ke portal. Periksa koneksi internet Anda lalu coba lagi.")
                    .font(.system(size: 14))
                    .multilineTextAlignment(.center)
                    .foregroundColor(Color(red: 0.58, green: 0.64, blue: 0.72))
                    .padding(.horizontal, 36)
                Button(action: onRetry) {
                    Text("Coba Lagi")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 32)
                        .padding(.vertical, 12)
                        .background(Capsule().fill(LinearGradient(colors: [Color(red: 0.05, green: 0.65, blue: 0.91), Color(red: 0.39, green: 0.4, blue: 0.95)], startPoint: .leading, endPoint: .trailing)))
                }
                .padding(.top, 6)
            }
        }
    }
}
