# Session 102 · Read Aloud and Explain Store packet

The English (U.S.) listing material is ready for SpecDown 1.0.6 (263). The [release packet](../../app-store/release-assets/1.0.6-263/README.md) contains the release notes for both Store listings, shared description addition, tester notes, App Review instructions and new screenshots.

## Capture and gallery checks

- The packet links to the first eight 1.0.5 images for each display. The new pair adds Read Aloud at position 09 and Explain at position 10.
- Mac shows native narration and a generated answer with sources. The mobile Explain artwork shows a sequence walkthrough that the reader can use without Apple Intelligence.
- Visually checked the captions, reader controls and document content in all eight new exports. Two further exports fit the original iPhone captures proportionally into the existing medium-display gallery at 1179 × 2556. The PNG dimensions and SHA-256 hashes matched the five manifests.
- The approved tester notes cover the Diagram Showcase follow-up. On a physical iPad with Dev build 261, the question about the fullscreen explorer’s two export formats returned SVG and PNG with one citation. The shorter “Which export formats?” submitted successfully and returned a citation-verification error. The test notes retain that limitation.

The release-packet checkout passed all 1,704 Jest tests, ESLint and JavaScript type checking.

The source for the reader changes is [PR #472](https://github.com/cbremer/specdown/pull/472). Native builds, App Store Connect processing, TestFlight availability and App Review progress are tracked separately from this packet.
