import AVFoundation
import XCTest
@testable import Specdown

final class ReaderSpeechVoiceTests: XCTestCase {
    func testSelectPreviewAndRestoreUseIndependentVoiceChoices() throws {
        let suite = "reader-voice-tests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let picker = ReaderSpeechVoices(defaults: defaults)
        let installed = AVSpeechSynthesisVoice.speechVoices()
        guard let first = installed.first,
              let second = installed.first(where: { $0.identifier != first.identifier }) else {
            throw XCTSkip("Two installed system voices are required to exercise selection and preview.")
        }
        let list = picker.settings(["action": "list"], installed: installed)
        XCTAssertEqual(list["selectedVoiceId"] as? String, "")
        let rows = try XCTUnwrap(list["voices"] as? [[String: String]])
        XCTAssertTrue(rows.contains { $0["id"] == first.identifier && $0["name"] == first.name && $0["language"] == first.language })

        let selection = picker.settings(["action": "select", "voiceId": first.identifier], installed: installed)
        XCTAssertEqual(selection["selectedVoiceId"] as? String, first.identifier)
        let preview = try XCTUnwrap(picker.utterance(for: ["action": "preview", "voiceId": second.identifier, "text": "Document text"], installed: installed))
        XCTAssertEqual(preview.voice?.identifier, second.identifier)
        XCTAssertEqual(preview.speechString, ReaderSpeechVoices.previewText)

        let restored = ReaderSpeechVoices(defaults: try XCTUnwrap(UserDefaults(suiteName: suite)))
        let document = ["action": "speak", "text": "The document sentence."]
        let utterance = try XCTUnwrap(restored.utterance(for: document, installed: installed))
        XCTAssertEqual(utterance.voice?.identifier, first.identifier)
        XCTAssertEqual(utterance.speechString, "The document sentence.")
        let overridden = try XCTUnwrap(restored.utterance(for: document, installed: installed, voiceOverride: second.identifier))
        XCTAssertEqual(overridden.voice?.identifier, second.identifier)
        let automatic = AVSpeechUtterance(string: "Sample").voice?.identifier
        XCTAssertEqual(restored.utterance(for: document, installed: installed, voiceOverride: "")?.voice?.identifier, automatic)
        XCTAssertEqual(restored.utterance(for: document, installed: installed, voiceOverride: "removed.voice")?.voice?.identifier, automatic)
        XCTAssertEqual(restored.selected(in: installed)?.identifier, first.identifier)
        let cleared = restored.settings(["action": "select", "voiceId": ""], installed: installed)
        XCTAssertEqual(cleared["selectedVoiceId"] as? String, "")
        XCTAssertNil(defaults.object(forKey: ReaderSpeechVoices.preferenceKey))
    }

    func testMissingVoiceFallsBackWhileInvalidSelectionsAndPreviewsLeavePreferenceAlone() throws {
        let suite = "reader-voice-tests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set("uninstalled.voice", forKey: ReaderSpeechVoices.preferenceKey)
        let picker = ReaderSpeechVoices(defaults: defaults)
        XCTAssertEqual(picker.settings(["action": "list"], installed: [])["selectedVoiceId"] as? String, "")
        XCTAssertNil(picker.selected(in: []))
        let defaultVoice = AVSpeechUtterance(string: "Sample").voice?.identifier
        XCTAssertEqual(picker.utterance(for: ["action": "speak", "text": "Sample"], installed: [])?.voice?.identifier, defaultVoice)
        XCTAssertNotNil(picker.settings(["action": "select", "voiceId": "unknown"], installed: [])["error"])
        XCTAssertNil(picker.utterance(for: ["action": "preview", "voiceId": "unknown"], installed: []))
        XCTAssertEqual(defaults.string(forKey: ReaderSpeechVoices.preferenceKey), "uninstalled.voice")
        XCTAssertNotNil(picker.utterance(for: ["action": "preview", "voiceId": ""], installed: []))
    }
}
