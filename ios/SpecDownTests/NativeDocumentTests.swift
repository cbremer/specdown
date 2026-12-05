import XCTest
import SwiftUI
import WebKit
@testable import Specdown

@MainActor
final class NativeDocumentTests: XCTestCase {
    private var retainedWindow: UIWindow?
    private var suite = ""
    private var fixture: URL!

    override func setUp() async throws {
        suite = "SpecDown.Synthetic.\(UUID())"
        fixture = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: fixture, withIntermediateDirectories: true)
    }
    override func tearDown() async throws {
        retainedWindow?.isHidden = true
        retainedWindow = nil
        UserDefaults.standard.removePersistentDomain(forName: suite)
        try? FileManager.default.removeItem(at: fixture)
    }
    private func host(_ bridge: WebBridge, layoutMode: String = "phone", initialURL: URL? = nil,
                      ignoringContainerEdges: Edge.Set = []) async throws -> WKWebView {
        let controller = UIHostingController(rootView: WebView(bridge: bridge, layoutMode: layoutMode)
            .ignoresSafeArea(.container, edges: ignoringContainerEdges))
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first!
        let window = UIWindow(windowScene: scene)
        window.frame = scene.coordinateSpace.bounds
        window.rootViewController = controller
        window.makeKeyAndVisible()
        retainedWindow = window
        try await wait("WebView attached") { bridge.webView?.window != nil }
        let web = bridge.webView!
        if let initialURL {
            bridge.pageWillLoad()
            web.load(URLRequest(url: initialURL))
        }
        try await wait("JS bridge loaded") { (try? await web.evaluateJavaScript("typeof window.loadFileContent === 'function'")) as? Bool == true }
        return web
    }
    private func wait(_ label: String = "condition", seconds: Int = 30, _ condition: @escaping () async -> Bool) async throws {
        for _ in 0..<(seconds * 10) {
            if await condition() { return }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTFail("Timed out waiting for native renderer: \(label)")
        throw NSError(domain: "NativeDocumentTests", code: 1)
    }

    func testReaderAvailabilityReachesBundledViewer() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        _ = try await web.evaluateJavaScript("""
            window.specdownExplainResult = (id, result) => {
              if (id === 'availability-test') window.readerAvailabilityForTest = result;
            };
            window.webkit.messageHandlers.specdown.postMessage({
              action: 'explainAvailable', data: { requestId: 'availability-test' }
            });
            true;
            """)
        try await wait("reader availability reply") {
            (try? await web.evaluateJavaScript("typeof window.readerAvailabilityForTest?.available === 'boolean'")) as? Bool == true
        }
        let result = try await web.evaluateJavaScript("window.readerAvailabilityForTest") as? [String: Any]
        if result?["available"] as? Bool == false {
            XCTAssertFalse(try XCTUnwrap(result?["reason"] as? String).isEmpty)
        }
    }

    func testAppMenuOpensSettingsWithoutDocument() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        _ = try await web.evaluateJavaScript("document.getElementById('header-more-toggle').click()")
        try await wait("Settings visible in the app menu") {
            (try? await web.evaluateJavaScript("""
                document.querySelector('#header-more-menu:not([hidden]) #ios-app-settings-menu-item')
                  ?.getClientRects().length > 0
                """)) as? Bool == true
        }
        _ = try await web.evaluateJavaScript("document.getElementById('ios-app-settings-menu-item').click()")
        try await wait("Settings opened from the app menu") {
            (try? await web.evaluateJavaScript("""
                Array.from(document.querySelectorAll('[role="dialog"]')).some(dialog =>
                  dialog.textContent.includes('App Icon') && dialog.textContent.includes('Reading Voice'))
                """)) as? Bool == true
        }
        XCTAssertFalse(bridge.hasLoadedDocument)
    }

    func testNativeReaderMenuRoutesToCurrentViewer() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        _ = try await web.evaluateJavaScript("""
            window.specdownReaderAction = action => { window.readerActionForTest = action; };
            window.webkit.messageHandlers.specdown.postMessage({
              action: 'readerMenuState', data: { available: true, hasSelection: true }
            });
            true;
            """)
        try await wait("selection in native menu") { bridge.readerMenuAvailable && bridge.readerMenuHasSelection }
        bridge.performReaderAction("explain")
        try await wait("native menu command in viewer") {
            (try? await web.evaluateJavaScript("window.readerActionForTest === 'explain'")) as? Bool == true
        }
        bridge.pageWillLoad()
        XCTAssertFalse(bridge.readerMenuAvailable)
        XCTAssertFalse(bridge.readerMenuHasSelection)
    }

    // TEST_RUNNER_SPECDOWN_LIVE_READER=1 opts in to real, device-dependent model generation.
    func testLiveDiagramShowcaseExplainAndFollowCitation() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["SPECDOWN_LIVE_READER"] == "1",
                          "Requires an explicit on-device model test.")
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: BundleSchemeHandler.scheme)
        config.userContentController.add(bridge, name: "specdown")
        config.userContentController.addUserScript(WKUserScript(
            source: "window.iosNative = true; window.specdownAppChannel = 'development';",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let readerWebView = SafeAreaWebView(frame: .zero, configuration: config)
        readerWebView.scrollView.contentInsetAdjustmentBehavior = .never
        bridge.webView = readerWebView
        defer { config.userContentController.removeScriptMessageHandler(forName: "specdown") }
        let mode = UIDevice.current.userInterfaceIdiom == .pad ? "pad" : "phone"
        let web = try await host(bridge, layoutMode: mode, initialURL: XCTUnwrap(BundleSchemeHandler.indexURL),
                                 ignoringContainerEdges: .bottom)
        _ = try await web.evaluateJavaScript("document.getElementById('open-sample-mermaid').click()")
        try await wait("bundled Diagram Showcase ready") {
            guard bridge.currentDocumentName == "diagram-showcase.md", bridge.readerMenuAvailable else { return false }
            return (try? await web.evaluateJavaScript("!!document.querySelector('#markdown-content .diagram-wrapper svg')")) as? Bool == true
        }
        _ = try await web.evaluateJavaScript("""
            (() => {
                const phone = document.getElementById('ios-more-button').getClientRects().length > 0;
                document.querySelector(phone ? '#ios-more-button' : '#overflow-toggle').click();
                const explain = document.querySelector(phone ? '#ios-explain' : '[data-reader-action="explain"]');
                if (!explain?.getClientRects().length) throw Error('Explain missing from More actions');
                explain.click();
            })()
            """)
        try await verifyLiveExplainCitation(web, scope: "newly opened Diagram Showcase")
        _ = try await web.evaluateJavaScript("""
            (() => {
                document.querySelector('[aria-label="Back to answer"]:not([hidden])')?.click();
                const picker = document.getElementById('explain-scope');
                const flowchart = Array.from(picker.options).find(o => o.text.startsWith('Diagram · 1. Flowchart'));
                picker.value = flowchart.value;
                picker.dispatchEvent(new Event('change', {bubbles:true}));
            })()
            """)
        try await verifyLiveExplainCitation(web, scope: "first flowchart")
        if UIDevice.current.userInterfaceIdiom == .phone {
            try await submitLiveFlowchartFollowUp(web)
            try await verifyLiveExplainCitation(web, scope: "flowchart follow-up")
        }
    }

    private func submitLiveFlowchartFollowUp(_ web: WKWebView) async throws {
        _ = try await web.evaluateJavaScript("document.querySelector('[aria-label=\"Back to answer\"]:not([hidden])')?.click()")
        func controlsVisible(above bottomInWebView: CGFloat) async -> Bool {
            let result = try? await web.callAsyncJavaScript("""
                const viewport = window.visualViewport;
                const toolbar = document.getElementById('ios-action-bar');
                const bar = toolbar.getBoundingClientRect();
                const barPaints = bar.height > 0 && getComputedStyle(toolbar).visibility === 'visible';
                const rail = document.getElementById('side-rail');
                const padding = parseFloat(getComputedStyle(rail).paddingBottom);
                const bottom = viewport.offsetTop + Math.min(viewport.height - padding, nativeBottom / viewport.scale);
                return ['#explain-question', '.sd-composer-send'].every(selector => {
                    const control = rail.querySelector(selector);
                    const rect = control.getBoundingClientRect();
                    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                    // An inert toolbar can cover the control while hit-testing through to it.
                    return rect.width > 0 && rect.height > 0 && rect.top >= viewport.offsetTop - 1 &&
                        rect.bottom <= bottom + 1 && rect.left >= viewport.offsetLeft - 1 &&
                        rect.right <= viewport.offsetLeft + viewport.width + 1 &&
                        (!barPaints || rect.bottom <= bar.top + 1) && control.contains(hit);
                });
                """, arguments: ["nativeBottom": Double(bottomInWebView)], in: nil, contentWorld: .page)
            return result as? Bool == true
        }
        try await wait("follow-up field and Send visible above phone actions") {
            await controlsVisible(above: web.bounds.height)
        }
        func capture(_ state: String) async throws {
            let screenshot = XCTAttachment(image: try await web.takeSnapshot(configuration: nil))
            screenshot.name = "Flowchart follow-up \(state)"
            screenshot.lifetime = .keepAlways
            add(screenshot)
        }
        try await capture("before typing")
        let question = "Where does the user's HTTPS request go first?"
        let window = try XCTUnwrap(web.window)
        let keyboardGuide = window.keyboardLayoutGuide
        keyboardGuide.followsUndockedKeyboard = true
        let keyboardShown = XCTNSNotificationExpectation(name: UIResponder.keyboardDidShowNotification)
        _ = try await web.evaluateJavaScript("document.getElementById('explain-question').focus()")
        _ = try await web.callAsyncJavaScript("""
            const input = document.getElementById('explain-question');
            input.value = question;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            """, arguments: ["question": question], in: nil, contentWorld: .page)
        // WebKit may focus a field without presenting the software keyboard.
        _ = await XCTWaiter.fulfillment(of: [keyboardShown], timeout: 2)
        window.layoutIfNeeded()
        let keyboardFrame = keyboardGuide.layoutFrame
        let keyboardVisible = keyboardFrame.intersection(window.safeAreaLayoutGuide.layoutFrame).height > 1
        let bottomInWebView = keyboardVisible ? web.convert(keyboardFrame, from: window).minY - web.bounds.minY : web.bounds.height
        let keyboardState = keyboardVisible ? "UIKit keyboard visible at y=\(bottomInWebView)" : "no UIKit keyboard covering the content"
        print("Flowchart follow-up, \(keyboardState)")
        try await wait("focused field and enabled Send within visible bounds (\(keyboardState))") {
            let ready = try? await web.evaluateJavaScript("""
                document.activeElement.id === 'explain-question' && !document.querySelector('.sd-composer-send').disabled
                """)
            guard ready as? Bool == true else { return false }
            return await controlsVisible(above: bottomInWebView)
        }
        try await capture("ready to send (\(keyboardState))")
        let submitted = try await web.callAsyncJavaScript("""
            const button = document.querySelector('.sd-composer-send');
            const rect = button.getBoundingClientRect();
            document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).click();
            return document.querySelector('.explain-turn:last-child .sd-turn-question')?.textContent === question;
            """, arguments: ["question": question], in: nil, contentWorld: .page)
        XCTAssertEqual(submitted as? Bool, true, "Tapping Send must start a new turn with the typed question.")
        _ = try await web.evaluateJavaScript("document.getElementById('explain-question').blur()")
    }

    private func verifyLiveExplainCitation(_ web: WKWebView, scope: String) async throws {
        // Capture only the status of the current turn; probes use the packaged public fixture.
        let status = """
            (() => {
                const rail = document.getElementById('explain-rail');
                const reason = rail.querySelector('.explain-capability:not([hidden]) p')?.textContent;
                if (reason) return 'Unavailable: ' + reason;
                const turn = rail.querySelector('.explain-turn:last-child');
                if (turn?.querySelector('.explain-retry')) return turn.querySelector('.sd-turn-status').textContent;
                if (turn?.querySelector('.explain-answer')) return 'answered';
                return '';
            })()
            """
        var outcome = ""
        try await wait("live Explain response for \(scope)", seconds: 130) {
            outcome = (try? await web.evaluateJavaScript(status)) as? String ?? ""
            return !outcome.isEmpty
        }
        if outcome.hasPrefix("Unavailable: ") { throw XCTSkip(outcome) }
        guard outcome == "answered" else { return XCTFail("\(scope): \(outcome)") }
        let sampleEvidence = try await web.evaluateJavaScript("""
            (() => {
                const turn = document.querySelector('#explain-rail .explain-turn:last-child');
                return [document.querySelector('#explain-scope option:checked')?.textContent,
                        turn.querySelector('.explain-answer')?.textContent,
                        turn.querySelector('.explain-quote')?.textContent].join('\\n');
            })()
            """)
        let evidence = XCTAttachment(string: try XCTUnwrap(sampleEvidence as? String))
        evidence.name = "\(scope) - public sample answer and first citation"
        evidence.lifetime = .keepAlways
        add(evidence)
        func attachSnapshot(_ step: String) async throws {
            let attachment = XCTAttachment(image: try await web.takeSnapshot(configuration: nil))
            attachment.name = "\(scope) - \(step)"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        try await attachSnapshot("answer")
        let matches = try await web.evaluateJavaScript("""
            (() => {
                const turn = document.querySelector('#explain-rail .explain-turn:last-child');
                const expected = turn.querySelector('.explain-quote')?.textContent.trim();
                if (!expected) return false;
                turn.querySelector('.sd-cite').click();
                const mark = document.querySelector('[role="dialog"] mark.citation-reveal');
                const actual = (mark?.textContent ?? String(getSelection())).trim();
                return expected === actual;
            })()
            """)
        XCTAssertEqual(matches as? Bool, true, "\(scope) must link to the exact passage or diagram source line.")
        try await attachSnapshot("cited source")
        _ = try await web.evaluateJavaScript("document.querySelector('mark.citation-reveal')?.closest('[role=dialog]')?.querySelector('.sd-modal-close')?.click()")
    }

    func testSourceEditingSaveConflictAndDraftPreview() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        let url = fixture.appendingPathComponent("source-edit-save.md")
        try Data("# Original\r\n\r\n  tail  \r\n".utf8).write(to: url)
        bridge.openDocument(at: url)
        try await wait("local source accepted") { bridge.currentDocumentName == "source-edit-save.md" }
        _ = try await web.evaluateJavaScript("document.getElementById('source-edit').click(); const input=document.querySelector('#source-editor-host textarea:not([hidden])'); input.value='# Changed\\n\\n  tail  \\n'; input.dispatchEvent(new Event('input')); document.getElementById('source-preview').click()")
        try await wait("draft preview") { (try? await web.evaluateJavaScript("document.getElementById('markdown-content').textContent.includes('Changed')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.getElementById('source-source').click(); document.getElementById('source-save').click()")
        try await wait("native local save") { (try? String(contentsOf: url, encoding: .utf8)) == "# Changed\r\n\r\n  tail  \r\n" }
        try await wait("save acknowledgment") { (try? await web.evaluateJavaScript("document.getElementById('source-status').textContent")) as? String == "No unsaved changes" }
        _ = try await web.evaluateJavaScript("document.querySelector('#source-editor-host textarea:not([hidden])').value='# My draft'; document.querySelector('#source-editor-host textarea:not([hidden])').dispatchEvent(new Event('input'))")
        let headerReused = try await web.evaluateJavaScript("!!document.getElementById('source-editor-bar').closest('.content-header')") as? Bool
        XCTAssertEqual(headerReused, true)
        let touchTargets = try await web.evaluateJavaScript("['source-source','source-preview','source-save','source-more'].every(id => document.getElementById(id).getBoundingClientRect().height >= 44)") as? Bool
        XCTAssertEqual(touchTargets, true)
        _ = try await web.evaluateJavaScript("document.getElementById('source-more').click(); document.getElementById('source-return').click()")
        try await wait("reading retains draft") { (try? await web.evaluateJavaScript("document.getElementById('source-editor-bar').hidden && document.getElementById('source-edit').textContent === 'Resume editing'")) as? Bool == true }
        let recoveryRetained = try await web.evaluateJavaScript("localStorage.getItem('specdown.sourceDrafts.v1').includes('# My draft')") as? Bool
        XCTAssertEqual(recoveryRetained, true)
        XCTAssertEqual(try String(contentsOf: url, encoding: .utf8), "# Changed\r\n\r\n  tail  \r\n")
        _ = try await web.evaluateJavaScript("document.getElementById('source-edit').click()")
        try Data("# External".utf8).write(to: url)
        _ = try await web.evaluateJavaScript("document.getElementById('source-save').click()")
        try await wait("conflict choices") { (try? await web.evaluateJavaScript("!!document.querySelector('[data-editor-choice=overwrite]')")) as? Bool == true }
        XCTAssertEqual(try String(contentsOf: url, encoding: .utf8), "# External")
        _ = try await web.evaluateJavaScript("document.querySelector('[data-editor-choice=overwrite]').click()")
        try await wait("explicit overwrite") { (try? String(contentsOf: url, encoding: .utf8)) == "# My draft" }
        try await wait("final save acknowledgment") { (try? await web.evaluateJavaScript("document.getElementById('source-status').textContent")) as? String == "No unsaved changes" }
        _ = try await web.evaluateJavaScript("const source=document.querySelector('#source-editor-host textarea:not([hidden])'); source.value='# Rollout plan\\n\\nShip the reading experience first.\\n\\n## Release checks\\n- [x] Validate the shared viewer\\n- [ ] Test file-provider saving\\n'; source.dispatchEvent(new Event('input'))")
        let screenshot = try await web.takeSnapshot(configuration: nil)
        let attachment = XCTAttachment(image: screenshot)
        attachment.name = "contextual-editor-native"
        attachment.lifetime = .keepAlways
        add(attachment)
        _ = try await web.evaluateJavaScript("document.getElementById('source-more').click(); document.getElementById('source-cancel').click()")
        try await wait("discard confirmation") { (try? await web.evaluateJavaScript("!!document.querySelector('[data-editor-choice=discard]')")) as? Bool == true }
        let directDiscard = try await web.evaluateJavaScript("document.querySelector('dialog h2').textContent === 'Discard changes?' && document.querySelectorAll('dialog button').length === 2 && !document.querySelector('dialog [data-editor-choice=save]')") as? Bool
        XCTAssertEqual(directDiscard, true)
        let discardLayout = try await web.evaluateJavaScript("(()=>{const d=document.querySelector('dialog[open]'), r=d.getBoundingClientRect(), s=getComputedStyle(d); return parseFloat(s.padding)>=16 && r.left>=8 && r.top>=8 && r.right<=innerWidth-8 && r.bottom<=innerHeight-8 && Math.abs(r.left-(innerWidth-r.width)/2)<=2 && Math.abs(r.top-(innerHeight-r.height)/2)<=2;})()") as? Bool
        XCTAssertEqual(discardLayout, true, "Discard confirmation must be centered, padded and inside the native viewport")
        let discardScreenshot = try await web.takeSnapshot(configuration: nil)
        let discardAttachment = XCTAttachment(image: discardScreenshot)
        discardAttachment.name = "discard-confirmation-native"
        discardAttachment.lifetime = .keepAlways
        add(discardAttachment)
        _ = try await web.evaluateJavaScript("document.querySelector('[data-editor-choice=keep]').click()")
        let keptDraft = try await web.evaluateJavaScript("document.getElementById('source-status').textContent === 'Unsaved changes' && localStorage.getItem('specdown.sourceDrafts.v1').includes('# Rollout plan')") as? Bool
        XCTAssertEqual(keptDraft, true)
        _ = try await web.evaluateJavaScript("document.getElementById('source-more').click(); document.getElementById('source-cancel').click(); document.querySelector('[data-editor-choice=discard]').click()")
        try await wait("discard restores saved reading view") { (try? await web.evaluateJavaScript("document.getElementById('source-editor-bar').hidden && document.getElementById('markdown-content').textContent.includes('My draft') && !document.querySelector('dialog[open]')")) as? Bool == true }
        XCTAssertEqual(try String(contentsOf: url, encoding: .utf8), "# My draft")

    }

    func testWordOpenAndMarkdownExport() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        // Same synthetic, deflated DOCX corpus used by the Electron open-panel probe.
        let bytes = try XCTUnwrap(Data(base64Encoded: "UEsDBBQAAAAIALeVcl33S4B1wgAAAHYBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbH2QuQ7CMAyGX6XKiqgRAwOiLMAKDLyAlbptRC7FLsfbk3INCBjt//gsLw7XSFxcnPVcqU4kzgFYd+SQyxDJZ6UJyaHkMbUQUR+xJZhOJjPQwQt5GcvQoZaLNTXYWyk2l7xmE3ylEllWxephHFiVwhit0ShZh5OvPyjjJ6HMybuHOxN5lA0KvhIG5TfgmdudKCVTU7HHJFt02QXnkGqog+5dTpb/a77cGZrGaHrnh7aYgiZm41tny7fi0PjX/XB/9/IGUEsDBBQAAAAIALeVcl1hey9DiQAAAPIAAAALAAAAX3JlbHMvLnJlbHONzzsOAiEQBuCrEA6ws1pYGKCy2dZ4AQLDIy6PDBj19lJYrMbCcuaffH9GnHHVPZbcQqyNPdKam+Sh93oEaCZg0m0qFfNIXKGk+xjJQ9Xmqj3Cfp4PQFuDK7E12WIlp8XuOLs8K/5jF+eiwVMxt4S5/6j4uhiyJo9d8nshC/a9ngbLQQn4eFG9AFBLAwQUAAAACAC3lXJdEYnG0QMBAAA7AgAAEQAAAHdvcmQvZG9jdW1lbnQueG1shZJNbsMgEIWvgjhAJ8miC2R70cZSK1VVVecCxExiSxgsmJT49sW/SaNE3TAwfO/NjCAJQtny1KAhdm608SKkvCJqBYAvK2ykf7Itmnh3sK6RFI/uCME61Tpbove1OTYaNqvVMzSyNjxLgthb1fWxHZYvN4SCOo0siB+pU/6GUkXlmkOWwMIMC2VFZ6hCqktWjViP0AC6EV/MJ8ULxu6Q/eGCqI2P9WqV8jWPG3miyrqUL/b8yuH9s8i/d/n2tlT06AGFerLa/GMVyR2eKdvmH/nkN6curjFzVZvJA6G7OyTtB5BGsryd+xW1ZtbgHS3M/AMVBftYBWNJmBqA+Unh8l2yX1BLAQIUAxQAAAAIALeVcl33S4B1wgAAAHYBAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAgAt5VyXWF7L0OJAAAA8gAAAAsAAAAAAAAAAAAAAIAB8wAAAF9yZWxzLy5yZWxzUEsBAhQDFAAAAAgAt5VyXRGJxtEDAQAAOwIAABEAAAAAAAAAAAAAAIABpQEAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAADAAMAuQAAANcCAAAAAA=="))
        let url = fixture.appendingPathComponent("Report.docx")
        try bytes.write(to: url)
        _ = try await web.evaluateJavaScript("document.getElementById('browse-button').click()")
        let presenter = try XCTUnwrap(retainedWindow?.rootViewController)
        try await wait("Word open picker") { presenter.presentedViewController is UIDocumentPickerViewController }
        let openPicker = try XCTUnwrap(presenter.presentedViewController as? UIDocumentPickerViewController)
        openPicker.dismiss(animated: false)
        bridge.documentPicker(openPicker, didPickDocumentsAt: [url])
        try await wait("Word reading view") { bridge.currentDocumentName == "Report.docx" }
        let heading = try await web.evaluateJavaScript("document.querySelector('#markdown-content h1')?.textContent") as? String
        XCTAssertEqual(heading, "Synthetic heading")
        _ = try await web.evaluateJavaScript("document.getElementById('source-edit').click(); const wordInput=document.querySelector('#source-editor-host textarea:not([hidden])'); wordInput.value += 'Edited on iOS'; wordInput.dispatchEvent(new Event('input')); document.getElementById('source-save').click()")
        try await wait("Markdown export picker") { presenter.presentedViewController is UIDocumentPickerViewController }
        let exportPicker = try XCTUnwrap(presenter.presentedViewController as? UIDocumentPickerViewController)
        let folders = try FileManager.default.contentsOfDirectory(at: FileManager.default.temporaryDirectory, includingPropertiesForKeys: nil)
        let prepared = try XCTUnwrap(folders.filter { $0.lastPathComponent.hasPrefix("specdown-markdown-") }.map { $0.appendingPathComponent("Report.md") }.first { (try? String(contentsOf: $0, encoding: .utf8))?.contains("Edited on iOS") == true })
        let destination = fixture.appendingPathComponent("Exported.md")
        try FileManager.default.copyItem(at: prepared, to: destination)
        exportPicker.dismiss(animated: false)
        bridge.documentPicker(exportPicker, didPickDocumentsAt: [destination])
        try await wait("exported Markdown tab") { (try? await web.evaluateJavaScript("document.getElementById('file-name').textContent")) as? String == "Exported.md" }
        let text = try String(contentsOf: destination, encoding: .utf8)
        XCTAssertTrue(text.contains("# Synthetic heading") && text.contains("INSERTED") && !text.contains("DELETED") && text.contains("| Cell one | Cell two |"))
        XCTAssertEqual(try Data(contentsOf: url), bytes)
    }

    func testPDFOpenAndMarkdownExport() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        let presenter = try XCTUnwrap(retainedWindow?.rootViewController)
        func makePDF(_ name: String, pages: [String?]) throws -> URL {
            let url = fixture.appendingPathComponent(name)
            let renderer = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 500, height: 700))
            try renderer.writePDF(to: url) { context in
                for text in pages {
                    context.beginPage()
                    if let text {
                        (text as NSString).draw(at: CGPoint(x: 25, y: 25), withAttributes: [.font: UIFont.systemFont(ofSize: 16)])
                    } else {
                        let image = UIGraphicsImageRenderer(size: CGSize(width: 360, height: 80)).image { renderer in
                            UIColor.white.setFill()
                            renderer.fill(CGRect(x: 0, y: 0, width: 360, height: 80))
                            ("Project Atlas 425" as NSString).draw(at: CGPoint(x: 12, y: 14), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 32), .foregroundColor: UIColor.black])
                        }
                        image.draw(at: CGPoint(x: 25, y: 25))
                    }
                }
            }
            return url
        }
        let simple = try makePDF("text.pdf", pages: ["First selectable paragraph."])
        bridge.openDocument(at: simple)
        try await wait("text PDF") { bridge.currentDocumentName == "text.pdf" }
        let mixed = try makePDF("Report.pdf", pages: ["First selectable paragraph.", nil, "Last selectable paragraph."])
        let original = try Data(contentsOf: mixed)
        _ = try await web.evaluateJavaScript("document.getElementById('browse-button').click()")
        try await wait("PDF open picker") { presenter.presentedViewController is UIDocumentPickerViewController }
        let picker = try XCTUnwrap(presenter.presentedViewController as? UIDocumentPickerViewController)
        picker.dismiss(animated: false)
        bridge.documentPicker(picker, didPickDocumentsAt: [mixed])
        try await wait("mixed PDF") { bridge.currentDocumentName == "Report.pdf" }
        _ = try await web.evaluateJavaScript("document.getElementById('source-edit').click(); const pdfInput=document.querySelector('#source-editor-host textarea:not([hidden])'); pdfInput.value += 'Edited PDF text'; pdfInput.dispatchEvent(new Event('input')); document.getElementById('source-save').click()")
        try await wait("PDF Markdown export picker") { presenter.presentedViewController is UIDocumentPickerViewController }
        let exportPicker = try XCTUnwrap(presenter.presentedViewController as? UIDocumentPickerViewController)
        let folders = try FileManager.default.contentsOfDirectory(at: FileManager.default.temporaryDirectory, includingPropertiesForKeys: nil)
        let prepared = try XCTUnwrap(folders.filter { $0.lastPathComponent.hasPrefix("specdown-markdown-") }.map { $0.appendingPathComponent("Report.md") }.first { (try? String(contentsOf: $0, encoding: .utf8))?.contains("Edited PDF text") == true })
        let destination = fixture.appendingPathComponent("Exported.md")
        try FileManager.default.copyItem(at: prepared, to: destination)
        exportPicker.dismiss(animated: false)
        bridge.documentPicker(exportPicker, didPickDocumentsAt: [destination])
        try await wait("exported Markdown") { (try? await web.evaluateJavaScript("document.getElementById('file-name').textContent")) as? String == "Exported.md" }
        let markdown = try String(contentsOf: destination, encoding: .utf8)
        XCTAssertTrue(markdown.contains("First selectable paragraph.") && markdown.contains("Last selectable paragraph."))
        XCTAssertTrue(markdown.range(of: #"First selectable paragraph\.[\s\S]*Project Atlas 425[\s\S]*Last selectable paragraph\."#, options: .regularExpression) != nil)
        XCTAssertEqual(try Data(contentsOf: mixed), original)
        bridge.openDocument(at: try makePDF("scan.pdf", pages: [nil]))
        try await wait("scan OCR text") { bridge.currentDocumentName == "scan.pdf" }
        let current = try await web.evaluateJavaScript("document.getElementById('file-name').textContent") as? String
        XCTAssertEqual(current, "scan.pdf")
    }

    func testAboutShowsNativeBundleBuildAndChannel() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        _ = try await web.evaluateJavaScript("document.getElementById('about-button').click()")
        let version = try XCTUnwrap(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String)
        let build = try XCTUnwrap(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String)
        let displayedVersion = try await web.evaluateJavaScript("document.getElementById('about-version').textContent") as? String
        let displayedTitle = try await web.evaluateJavaScript("document.getElementById('about-title').textContent") as? String
        XCTAssertEqual(displayedVersion, "Version \(version) (build \(build))")
        XCTAssertEqual(displayedTitle, "SpecDown — Development")
    }

    func testNativeURLEntryFocusErrorsCancellationAndSuccess() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        try await wait("URL renderer bridge") { (try? await web.evaluateJavaScript("typeof window.specdownSubmitURL === 'function'")) as? Bool == true }
        let inlineHidden = try await web.evaluateJavaScript("document.getElementById('inline-url-entry').hidden") as? Bool
        XCTAssertEqual(inlineHidden, true)
        // Reproduce a first tap before the native readiness acknowledgement.
        bridge.pageWillLoad()
        _ = try await web.evaluateJavaScript("document.getElementById('ios-open-url-button').click()")
        XCTAssertNil(bridge.urlInputController)
        bridge.pageDidLoad()
        try await wait("native URL form") { bridge.urlInputController?.presentingViewController != nil }
        let form = try XCTUnwrap(bridge.urlInputController)
        XCTAssertEqual(form.modalPresentationStyle, web.traitCollection.horizontalSizeClass == .regular ? .popover : .pageSheet)
        XCTAssertEqual(form.model.url, "")
        func textFields(_ view: UIView) -> [UITextField] {
            (view as? UITextField).map { [$0] } ?? view.subviews.flatMap(textFields)
        }
        try await wait("native URL keyboard focus") { textFields(form.view).contains { $0.isFirstResponder } }
        let field = try XCTUnwrap(textFields(form.view).first)
        XCTAssertEqual(field.keyboardType, .URL)
        XCTAssertEqual(field.autocapitalizationType, .none)
        XCTAssertEqual(field.autocorrectionType, .no)
        let rect = field.convert(field.bounds, to: retainedWindow)
        XCTAssertTrue(retainedWindow!.bounds.contains(rect), "URL input must remain inside the visible native window")
        let image = UIGraphicsImageRenderer(bounds: retainedWindow!.bounds).image { _ in
            retainedWindow!.drawHierarchy(in: retainedWindow!.bounds, afterScreenUpdates: true)
        }
        let attachment = XCTAttachment(image: image)
        attachment.name = "native-url-entry-focused"
        attachment.lifetime = .keepAlways
        add(attachment)

        form.model.url = "http://example.com/invalid.md"
        form.submit()
        try await wait("adjacent URL error") { !form.model.loading && !form.model.error.isEmpty }
        XCTAssertTrue(form.model.error.contains("https://"))
        XCTAssertEqual(form.model.url, "http://example.com/invalid.md")
        form.cancel()
        try await wait("dismissed URL form") { form.presentingViewController == nil }
        XCTAssertNil(bridge.urlInputController)

        bridge.loadFile(name: "retained.md", content: "# Retained")
        try await wait { bridge.hasLoadedDocument }
        _ = try await web.evaluateJavaScript("window.fetch = () => new Promise(resolve => { window.finishURLFixture = resolve; }); true")
        bridge.presentURLInput(from: web)
        let pending = try XCTUnwrap(bridge.urlInputController)
        pending.model.url = "https://example.com/late.md"
        pending.submit()
        try await wait { (try? await web.evaluateJavaScript("typeof window.finishURLFixture === 'function'")) as? Bool == true }
        pending.cancel()
        _ = try await web.evaluateJavaScript("window.finishURLFixture(new Response('# Late document', { status: 200 }))")
        try await wait { pending.presentingViewController == nil }
        let retained = try await web.evaluateJavaScript("document.getElementById('markdown-content').textContent") as? String
        XCTAssertTrue(retained?.contains("Retained") == true)
        XCTAssertFalse(retained?.contains("Late document") == true)

        _ = try await web.evaluateJavaScript("window.fetch = async () => new Response('# URL success', { status: 200 }); true")
        bridge.presentURLInput(from: web)
        let success = try XCTUnwrap(bridge.urlInputController)
        success.model.url = "https://example.com/success.md"
        success.submit()
        try await wait("accepted URL content and dismissed form") {
            guard bridge.urlInputController == nil else { return false }
            return (try? await web.evaluateJavaScript("document.getElementById('markdown-content').textContent.includes('URL success')")) as? Bool == true
        }
        XCTAssertNil(success.presentingViewController)
    }

    func testImmediateURLCancelNeverStartsARequest() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        bridge.loadFile(name: "kept.md", content: "# Kept")
        try await wait { bridge.hasLoadedDocument }
        _ = try await web.evaluateJavaScript("window.urlFixtureRequests = 0; window.fetch = async () => { window.urlFixtureRequests++; return new Response('# Cancelled content', {status:200}); }; true")
        bridge.presentURLInput(from: web)
        let form = try XCTUnwrap(bridge.urlInputController)
        try await wait { form.presentingViewController != nil && !form.isBeingPresented }
        form.model.url = "https://example.com/cancelled.md"
        form.submit()
        form.cancel()
        try await wait { form.presentingViewController == nil }
        let requests = try await web.evaluateJavaScript("window.urlFixtureRequests") as? Int
        XCTAssertEqual(requests, 0)
        let text = try await web.evaluateJavaScript("document.getElementById('markdown-content').textContent") as? String
        XCTAssertTrue(text?.contains("Kept") == true)
        XCTAssertFalse(text?.contains("Cancelled content") == true)
    }

    func testOpenControlsAddTwoURLTabs() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        try await wait { (try? await web.evaluateJavaScript("typeof window.specdownSubmitURL === 'function'")) as? Bool == true }
        _ = try await web.evaluateJavaScript("window.urlFixtureNumber = 0; window.fetch = async () => new Response('# URL ' + (++window.urlFixtureNumber), {status:200}); true")
        _ = try await web.evaluateJavaScript("document.getElementById('ios-open-url-button').click()")
        try await wait { bridge.urlInputController?.presentingViewController != nil }
        let first = try XCTUnwrap(bridge.urlInputController)
        first.model.url = "https://example.com/first.md"
        first.submit()
        try await wait { bridge.urlInputController == nil }
        let welcomeHidden = try await web.evaluateJavaScript("getComputedStyle(document.getElementById('drop-zone')).display === 'none'") as? Bool
        XCTAssertEqual(welcomeHidden, true)
        let regular = web.traitCollection.horizontalSizeClass == .regular
        _ = try await web.evaluateJavaScript(regular ? "window.setIOSLayoutMode('pad')" : "window.setIOSLayoutMode('phone')")
        let openVisible = try await web.evaluateJavaScript("getComputedStyle(document.getElementById('ios-action-bar')).display !== 'none'") as? Bool
        XCTAssertEqual(openVisible, !regular)
        _ = try await web.evaluateJavaScript(regular ? "document.querySelector('#tab-bar .tab-new').click()" : "document.getElementById('ios-open-button').click()")
        let choicesVisible = try await web.evaluateJavaScript("getComputedStyle(document.getElementById('ios-open-sheet')).display !== 'none'") as? Bool
        XCTAssertEqual(choicesVisible, true)
        try await wait("URL choice inside visible viewport") {
            (try? await web.evaluateJavaScript("(() => { const r = document.getElementById('ios-open-url-choice').getBoundingClientRect(); const v = window.visualViewport; return r.height > 0 && r.top >= (v?.offsetTop || 0) && r.bottom <= (v ? v.offsetTop + v.height : innerHeight); })()")) as? Bool == true
        }
        let snapshot = WKSnapshotConfiguration()
        snapshot.afterScreenUpdates = true
        let image: UIImage = try await withCheckedThrowingContinuation { continuation in
            web.takeSnapshot(with: snapshot) { image, error in
                if let image { continuation.resume(returning: image) }
                else { continuation.resume(throwing: error ?? NSError(domain: "NativeURLSnapshot", code: 1)) }
            }
        }
        let attachment = XCTAttachment(image: image)
        attachment.name = "open-another-url-after-first-document"
        attachment.lifetime = .keepAlways
        add(attachment)
        _ = try await web.evaluateJavaScript("document.getElementById('ios-open-url-choice').click()")
        try await wait { bridge.urlInputController?.presentingViewController != nil }
        let second = try XCTUnwrap(bridge.urlInputController)
        XCTAssertFalse(first === second)
        second.model.url = "https://example.com/second.md"
        second.submit()
        try await wait { bridge.urlInputController == nil }
        let tabs = try await web.evaluateJavaScript("Array.from(document.querySelectorAll('#tab-bar .tab-filename')).map(x => x.textContent)") as? [String]
        XCTAssertEqual(tabs, ["first.md", "second.md"])
        _ = try await web.evaluateJavaScript("document.querySelector('#tab-bar .tab').click()")
        try await wait { (try? await web.evaluateJavaScript("document.getElementById('markdown-content').textContent.includes('URL 1')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelectorAll('#tab-bar .tab')[1].click()")
        try await wait { (try? await web.evaluateJavaScript("document.getElementById('markdown-content').textContent.includes('URL 2')")) as? Bool == true }
    }

    func testColdOpenRecentRestartAndRealWKImageAuthority() async throws {
        let defaults = UserDefaults(suiteName: suite)!
        let bridge = WebBridge(defaults: defaults)
        let document = fixture.appendingPathComponent("README.md")
        try "# Synthetic\n\n![Space](./my%20diagram.png)".write(to: document, atomically: true, encoding: .utf8)
        let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
        try png.write(to: fixture.appendingPathComponent("my diagram.png"))
        bridge.openDocument(at: document)
        // Force a queued open before the first WebView/page exists.
        try await Task.sleep(nanoseconds: 300_000_000)
        let web = try await host(bridge)
        try await wait { bridge.recentFiles.count == 1 }
        XCTAssertEqual(bridge.currentDocumentName, "README.md")
        let src = try await web.evaluateJavaScript("document.querySelector('#markdown-content img').src") as! String
        XCTAssertTrue(src.hasPrefix("specdown-resource:"))
        let ungrantedWidth = try await web.evaluateJavaScript("document.querySelector('#markdown-content img').naturalWidth") as? Int
        XCTAssertEqual(ungrantedWidth, 0)
        let token = URL(string: src)!.host!
        XCTAssertTrue(bridge.documentResources.grant(root: fixture, token: token))
        _ = try await web.callAsyncJavaScript("window.specdownReloadImages(token)", arguments: ["token": token], in: nil, contentWorld: .page)
        try await wait { (try? await web.evaluateJavaScript("document.querySelector('#markdown-content img').naturalWidth")) as? Int == 1 }
        let restarted = WebBridge(defaults: defaults)
        XCTAssertEqual(restarted.recentFiles.count, 1)
        XCTAssertEqual(restarted.recentFiles[0].name, "README.md")
        restarted.reopenRecent(restarted.recentFiles[0])
        _ = try await host(restarted)
        try await wait { restarted.hasLoadedDocument }
        XCTAssertEqual(restarted.currentDocumentName, "README.md")
    }

    func testNativeExportChooserAndCancellationCleanRealFiles() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        bridge.loadFile(name: "synthetic.md", content: "# Diagram\n\n```mermaid\ngraph TD\nA-->B\n```")
        try await wait("Mermaid SVG rendered") { (try? await web.evaluateJavaScript("!!document.querySelector('#markdown-content .diagram-wrapper svg')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('#markdown-content .diagram-expand').click()")
        _ = try await web.evaluateJavaScript("document.querySelector('#fullscreen-overlay .export-svg').click()")
        try await wait("native export chooser") { self.retainedWindow?.rootViewController?.presentedViewController is UIAlertController }
        let chooser = retainedWindow!.rootViewController!.presentedViewController as! UIAlertController
        XCTAssertEqual(chooser.title, "Export Diagram")
        XCTAssertTrue(chooser.actions.contains { $0.title == "Save to Files…" })
        XCTAssertTrue(chooser.actions.contains { $0.title == "Share…" })
        let temp = FileManager.default.temporaryDirectory
        let staged = try FileManager.default.contentsOfDirectory(at: temp, includingPropertiesForKeys: nil).filter { $0.lastPathComponent.hasPrefix("specdown-diagram-") }
        XCTAssertEqual(staged.count, 1)
        // A new accepted document invalidates the chooser and its staged file.
        bridge.loadFile(name: "next.md", content: "# Next synthetic document")
        try await wait { !FileManager.default.fileExists(atPath: staged[0].path) }
        XCTAssertEqual(bridge.currentDocumentName, "next.md")
    }
    func testFilesAndSharePresentationCancellationAndStaleCallbacks() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        _ = try await host(bridge)
        let presenter = retainedWindow!.rootViewController!
        let exporter = NativeDiagramExport()
        let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10 10\"><text>Synthetic</text></svg>"
        exporter.begin(format: "svg", payload: svg, token: "view-a", requestID: "first", presenter: presenter)
        let firstID = Mirror(reflecting: exporter).children.first { $0.label == "requestID" }!.value as! String
        exporter.choose(.files, lifecycleID: firstID)
        try await wait("Files export picker") { presenter.presentedViewController is UIDocumentPickerViewController }
        let oldPicker = presenter.presentedViewController as! UIDocumentPickerViewController
        exporter.documentPickerWasCancelled(oldPicker)
        oldPicker.dismiss(animated: false)
        try await wait { presenter.presentedViewController == nil }
        exporter.begin(format: "svg", payload: svg, token: "view-a", requestID: "second", presenter: presenter)
        let secondID = Mirror(reflecting: exporter).children.first { $0.label == "requestID" }!.value as! String
        exporter.choose(.files, lifecycleID: firstID) // stale chooser A action must not operate B
        XCTAssertTrue(presenter.presentedViewController is UIAlertController)
        exporter.choose(.share, lifecycleID: secondID)
        try await wait("native Share sheet") { presenter.presentedViewController is UIActivityViewController }
        let share = presenter.presentedViewController as! UIActivityViewController
        exporter.documentPickerWasCancelled(oldPicker) // must not clean the newer share
        let temp = FileManager.default.temporaryDirectory
        let staged = try FileManager.default.contentsOfDirectory(at: temp, includingPropertiesForKeys: nil).filter { $0.lastPathComponent.hasPrefix("specdown-diagram-") }
        XCTAssertEqual(staged.count, 1)
        share.completionWithItemsHandler?(nil, false, nil, nil)
        XCTAssertFalse(FileManager.default.fileExists(atPath: staged[0].path))
        share.dismiss(animated: false)
    }

    func testRealPNGExportStagesPNGBytes() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        bridge.loadFile(name: "png.md", content: "# PNG\n\n```mermaid\ngraph TD\nA-->B\n```")
        try await wait("PNG diagram rendered") { (try? await web.evaluateJavaScript("!!document.querySelector('#markdown-content .diagram-wrapper svg')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('#markdown-content .diagram-expand').click(); document.querySelector('#fullscreen-overlay .export-png').click()")
        try await wait("PNG native chooser") { self.retainedWindow?.rootViewController?.presentedViewController is UIAlertController }
        let staged = try FileManager.default.contentsOfDirectory(at: FileManager.default.temporaryDirectory, includingPropertiesForKeys: nil).filter { $0.lastPathComponent.hasPrefix("specdown-diagram-") }
        XCTAssertEqual(staged.count, 1)
        let files = try FileManager.default.contentsOfDirectory(at: staged[0], includingPropertiesForKeys: nil)
        XCTAssertEqual(files[0].pathExtension, "png")
        let bytes = try Data(contentsOf: files[0])
        XCTAssertEqual(Array(bytes.prefix(8)), [137,80,78,71,13,10,26,10])
        bridge.loadFile(name: "next.md", content: "# Next")
        try await wait { !FileManager.default.fileExists(atPath: staged[0].path) }
    }

    func testStaleFolderPickerCannotConsumeNewViewAuthority() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
        try png.write(to: fixture.appendingPathComponent("image.png"))
        let a = fixture.appendingPathComponent("a.md")
        let b = fixture.appendingPathComponent("b.md")
        try "# A\n![Image](./image.png)".write(to: a, atomically: true, encoding: .utf8)
        try "# B\n![Image](./image.png)".write(to: b, atomically: true, encoding: .utf8)
        bridge.openDocument(at: a)
        try await wait { bridge.recentFiles.count == 1 }
        let sourceA = try await web.evaluateJavaScript("document.querySelector('#markdown-content img').src") as! String
        bridge.authorizeImageFolder(token: URL(string: sourceA)!.host!)
        let presenter = retainedWindow!.rootViewController!
        try await wait { presenter.presentedViewController is UIDocumentPickerViewController }
        let oldPicker = presenter.presentedViewController as! UIDocumentPickerViewController
        bridge.openDocument(at: b)
        try await wait { bridge.currentDocumentName == "b.md" && presenter.presentedViewController == nil }
        let sourceB = try await web.evaluateJavaScript("document.querySelector('#markdown-content img').src") as! String
        bridge.authorizeImageFolder(token: URL(string: sourceB)!.host!)
        try await wait { presenter.presentedViewController is UIDocumentPickerViewController }
        let newPicker = presenter.presentedViewController as! UIDocumentPickerViewController
        bridge.documentPicker(oldPicker, didPickDocumentsAt: [fixture])
        bridge.documentPickerWasCancelled(oldPicker)
        let denied = try await web.evaluateJavaScript("document.querySelector('#markdown-content img').naturalWidth") as? Int
        XCTAssertEqual(denied, 0)
        XCTAssertEqual(bridge.currentDocumentName, "b.md")
        bridge.documentPicker(newPicker, didPickDocumentsAt: [fixture])
        try await wait { (try? await web.evaluateJavaScript("document.querySelector('#markdown-content img').naturalWidth")) as? Int == 1 }
        newPicker.dismiss(animated: false)
    }

    func testNewerNativeReadMayFinishAfterOlderAcceptedRead() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        _ = try await host(bridge)
        let first = fixture.appendingPathComponent("first.md")
        let newer = fixture.appendingPathComponent("newer.md")
        try "# First accepted".write(to: first, atomically: true, encoding: .utf8)
        try "# Newer request".write(to: newer, atomically: true, encoding: .utf8)
        let writing = expectation(description: "hold newer provider read")
        let release = DispatchSemaphore(value: 0)
        DispatchQueue.global().async {
            NSFileCoordinator().coordinate(writingItemAt: newer, options: [], error: nil) { _ in
                writing.fulfill()
                release.wait()
            }
        }
        defer { release.signal() }
        await fulfillment(of: [writing], timeout: 5)
        bridge.openDocument(at: first)
        bridge.openDocument(at: newer)
        try await wait("older native request accepted before newer read") { bridge.currentDocumentName == "first.md" }
        release.signal()
        try await wait("newer native request remains eligible after older acceptance") { bridge.currentDocumentName == "newer.md" }
        XCTAssertEqual(bridge.recentFiles.map(\.name), ["newer.md", "first.md"])
    }

    func testMovedRecentUsesAcknowledgedImageBase() async throws {
        let bridge = WebBridge(defaults: UserDefaults(suiteName: suite)!)
        let web = try await host(bridge)
        let original = fixture.appendingPathComponent("original")
        let moved = fixture.appendingPathComponent("moved")
        try FileManager.default.createDirectory(at: original, withIntermediateDirectories: true)
        let document = original.appendingPathComponent("README.md")
        try "# Synthetic moved recent\n![Image](./image.png)".write(to: document, atomically: true, encoding: .utf8)
        let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
        try png.write(to: original.appendingPathComponent("image.png"))
        bridge.openDocument(at: document)
        try await wait { bridge.recentFiles.count == 1 }
        let entry = bridge.recentFiles[0]
        try FileManager.default.moveItem(at: original, to: moved)
        bridge.reopenRecent(entry)
        try await wait("moved recent accepted at its new location") { bridge.recentFiles[0].location == moved.path }
        let source = try await web.evaluateJavaScript("document.querySelector('#markdown-content img').src") as! String
        let token = URL(string: source)!.host!
        XCTAssertTrue(bridge.documentResources.grant(root: moved, token: token), "Moved recent retained its old image base")
        _ = try await web.callAsyncJavaScript("window.specdownReloadImages(token)", arguments: ["token": token], in: nil, contentWorld: .page)
        try await wait { (try? await web.evaluateJavaScript("document.querySelector('#markdown-content img').naturalWidth")) as? Int == 1 }
    }

}
