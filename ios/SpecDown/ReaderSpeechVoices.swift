import AVFoundation
import Foundation

/// The picker lists voices currently available to AVSpeechSynthesizer. The empty
/// identifier represents the system default, which Apple resolves at speech time.
struct ReaderSpeechVoices {
    let defaults: UserDefaults
    static let preferenceKey = "specdown.reader.voiceIdentifier"
    static let previewText = "This is how your document will sound in Read Aloud."

    // macOS can replace an Apple super-compact voice with its compact edition during its first preview.
    // Their shared locale and voice identifier suffix remains stable; other voice families retain their identity.
    private static func pickerIdentifier(_ id: String) -> String {
        #if os(macOS)
        let prefix = "com.apple.voice.super-compact."
        if id.hasPrefix(prefix) { return "com.apple.voice.compact." + id.dropFirst(prefix.count) }
        #endif
        return id
    }

    private static func resolve(_ id: String, in installed: [AVSpeechSynthesisVoice]) -> AVSpeechSynthesisVoice? {
        if let exact = installed.first(where: { $0.identifier == id }) { return exact }
        #if os(macOS)
        let stable = pickerIdentifier(id)
        return installed.first { pickerIdentifier($0.identifier) == stable }
        #else
        return nil
        #endif
    }

    func selected(in installed: [AVSpeechSynthesisVoice], override voiceId: String? = nil) -> AVSpeechSynthesisVoice? {
        guard let id = voiceId ?? defaults.string(forKey: Self.preferenceKey), !id.isEmpty else { return nil }
        return Self.resolve(id, in: installed)
    }

    func settings(_ command: [String: Any], installed: [AVSpeechSynthesisVoice]) -> [String: Any] {
        switch command["action"] as? String {
        case "list":
            break
        case "select":
            guard let id = command["voiceId"] as? String else { return ["error": "Choose a voice."] }
            if id.isEmpty {
                defaults.removeObject(forKey: Self.preferenceKey)
            } else if installed.contains(where: { $0.identifier == id }) {
                defaults.set(id, forKey: Self.preferenceKey)
            } else {
                return ["error": "That voice is no longer available on this device."]
            }
        default:
            return ["error": "Unknown voice command."]
        }
        return ["voices": Self.catalog(installed), "selectedVoiceId": selected(in: installed)?.identifier ?? ""]
    }

    static func catalog(_ installed: [AVSpeechSynthesisVoice]) -> [[String: String]] {
        #if os(macOS)
        var seen = Set<String>()
        #endif
        return installed.compactMap { voice in
            let id = pickerIdentifier(voice.identifier)
            #if os(macOS)
            guard seen.insert(id).inserted else { return nil }
            #endif
            let quality: String
            switch voice.quality {
            case .premium: quality = "premium"
            case .enhanced: quality = "enhanced"
            default: quality = "default"
            }
            return ["id": id, "name": voice.name, "language": voice.language, "quality": quality]
        }
    }

    func utterance(for command: [String: Any], installed: [AVSpeechSynthesisVoice],
                   voiceOverride: String? = nil) -> AVSpeechUtterance? {
        switch command["action"] as? String {
        case "preview":
            guard let id = command["voiceId"] as? String else { return nil }
            let utterance = AVSpeechUtterance(string: Self.previewText)
            if !id.isEmpty {
                guard let voice = Self.resolve(id, in: installed) else { return nil }
                utterance.voice = voice
            }
            return utterance
        case "speak":
            guard let text = command["text"] as? String, (1...500).contains(text.utf16.count) else { return nil }
            let utterance = AVSpeechUtterance(string: text)
            if let voice = selected(in: installed, override: voiceOverride) { utterance.voice = voice }
            return utterance
        default:
            return nil
        }
    }
}
