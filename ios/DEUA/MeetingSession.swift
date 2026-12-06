import AVFoundation
import UIKit

// Rapat/presentasi yang dilaporkan web lewat DeuaNative.sesi().
// Dengan UIBackgroundModes "audio", suara rapat tetap berjalan saat layar terkunci / pindah aplikasi.
// iOS tetap menghentikan kamera di latar belakang; itu batasan sistem.
final class MeetingSession {
    static let shared = MeetingSession()
    private var kinds = Set<String>()

    var isActive: Bool { !kinds.isEmpty }

    func set(kind: String, active: Bool) {
        if active { kinds.insert(kind) } else { kinds.remove(kind) }
        apply()
    }

    func clear() {
        guard !kinds.isEmpty else { return }
        kinds.removeAll()
        apply()
    }

    private func apply() {
        UIApplication.shared.isIdleTimerDisabled = isActive
        let audio = AVAudioSession.sharedInstance()
        if kinds.contains("meeting") {
            try? audio.setCategory(.playAndRecord, mode: .videoChat, options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP])
            try? audio.setActive(true)
        } else if isActive {
            try? audio.setCategory(.playback, options: [.mixWithOthers])
            try? audio.setActive(true)
        } else {
            try? audio.setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
}
