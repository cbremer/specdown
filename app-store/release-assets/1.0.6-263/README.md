# SpecDown 1.0.6 (263) App Store packet

English (U.S.) copy and artwork for the iPhone, iPad and Mac App Store listings. This packet contains the release copy and two additional gallery images per display. App Store Connect tracks delivery, review and availability separately.

## Listing and test copy

| Field | Copy |
| --- | --- |
| What’s New on iPhone and iPad | [iOS release notes](ios-whats-new.txt) |
| What’s New on Mac | [Mac release notes](mac-whats-new.txt) |
| Description | [Reader features to append](description-addition.txt) to the existing [iOS](../1.0.5-257/ios-description.txt) and [Mac](../1.0.5-257/mac-description.txt) descriptions |
| TestFlight What to Test | [Approved tester notes](beta-test-notes.txt) |
| App Review notes | [Steps for the bundled Diagram Showcase](review-notes.txt) |

## Screenshot order

Keep positions 01–08 from the prior gallery. Add **09 · Listen as you read** and **10 · Ask about a passage** on Mac. On iPhone, iPhone Duo and iPad, position 10 is **Follow a sequence diagram**.

| Display | Existing positions 01–08 | Position 09 | Position 10 | New export dimensions |
| --- | --- | --- | --- | --- |
| Mac | [Eight Mac images](../1.0.5-257/screenshots/mac/) | [Read Aloud](screenshots/mac/09-read-aloud.png) | [Explain](screenshots/mac/10-explain.png) | 2880 × 1800 |
| iPhone, medium display | [Eight iPhone images](../1.0.5-257/screenshots/iphone/) | [Read Aloud](screenshots/iphone-medium/09-read-aloud.png) | [Sequence walkthrough](screenshots/iphone-medium/10-explain.png) | 1179 × 2556 |
| iPhone, full capture size | [Previous iPhone gallery](../1.0.5-257/screenshots/iphone/) | [Read Aloud](screenshots/iphone/09-read-aloud.png) | [Sequence walkthrough](screenshots/iphone/10-explain.png) | 1320 × 2868 |
| iPhone Duo | [Eight Duo images](../1.0.5-257/screenshots/duo/) | [Read Aloud](screenshots/duo/09-read-aloud.png) | [Sequence walkthrough](screenshots/duo/10-explain.png) | 2853 × 2007 |
| iPad | [Eight iPad images](../1.0.5-257/screenshots/ipad/) | [Read Aloud](screenshots/ipad/09-read-aloud.png) | [Sequence walkthrough](screenshots/ipad/10-explain.png) | 2064 × 2752 |

The medium-display set holds the eight earlier iPhone images at 1179 × 2556. Its new editions use the same gallery template and fit the full 1320 × 2868 source image proportionally in the frame. The separate 1320 × 2868 exports retain the native capture dimensions. The earlier Duo gallery includes both portrait and landscape.

## Capture evidence

The Mac shows native narration of the [System Architecture sample](../../demo/system-architecture.md) and an on-device answer with a source link after a follow-up about its diagram. The captures came from the sandboxed Apple silicon Mac App Store app, locally development-signed with the production bundle ID, version 1.0.6 (263), at commit `55ced8774ca1`.

For mobile, the production-channel Debug build from the same commit ran in a foreground native web view on three simulators. The iPhone 17 Pro Max and iPad Pro 13-inch (M5) ran 26.4.1 in light appearance. The iPhone Duo ran 27.1 with its unfolded inner display in landscape and dark appearance. Read Aloud used native narration, then paused on the [Stargazing guide](samples/Stargazing%20guide.md). The [Finding a target sample](samples/Finding%20a%20target.md) contains the Telescope alignment Mermaid sequence used in Explain. The viewer builds the numbered walkthrough directly from the diagram, so this scene is available independently of Apple Intelligence.

The [source captures](source-captures/) preserve the app images at capture resolution. Each gallery manifest includes the captions, pixel dimensions and SHA-256 digests for the capture and the export. [Mac manifest](screenshots/mac/manifest.json) · [iPhone manifest](screenshots/iphone/manifest.json) · [medium iPhone manifest](screenshots/iphone-medium/manifest.json) · [Duo manifest](screenshots/duo/manifest.json) · [iPad manifest](screenshots/ipad/manifest.json)

To rebuild from approved inputs, run the compositor in this folder with Python, Pillow and Chrome installed.

```sh
python3 compose.py mac iphone iphone-medium ipad duo
```
