import AVFoundation
import Foundation

/// The main process owns this pipe for one viewer page. Neither command-line
/// arguments nor files carry the reader's document, questions or answers.
@main
struct ReaderHelper {
    @MainActor
    static func main() async {
        let services = AppleReaderServices(
            speechEvent: { send(["event": $0]) },
            explainResult: { id, result in send(["requestId": id, "result": result]) }
        )
        do {
            for try await line in FileHandle.standardInput.bytes.lines {
                guard let command = try JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
                      let action = command["action"] as? String,
                      let data = command["data"] as? [String: Any] else { break }
                switch action {
                case "speech":
                    services.speech(data, voiceOverride: data["voiceId"] as? String ?? "")
                case "listVoices":
                    guard let id = data["requestId"] as? String else { continue }
                    let voices = ReaderSpeechVoices.catalog(AVSpeechSynthesisVoice.speechVoices())
                    send(["requestId": id, "result": ["voices": voices]])
                default:
                    services.explain(action: action, data: data)
                }
            }
        } catch {
            // EOF, a broken pipe or an invalid packet ends this page's session.
        }
        services.reset()
    }

    static func send(_ payload: [String: Any]) {
        guard var bytes = try? JSONSerialization.data(withJSONObject: payload) else { return }
        bytes.append(0x0a)
        try? FileHandle.standardOutput.write(contentsOf: bytes)
    }
}
