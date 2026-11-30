# Read Aloud and Explain · Dev build 258

Built [PR #472](https://github.com/cbremer/specdown/pull/472) at `d79a05b4548ff7761b4cef76796d0f4bd88a379d`. The branch includes all of `main` at `48aa03a68772`. Build 258 follows the previously retained Apple build 257 and identifies this local test build across platforms.

## Retained builds

Paths below are relative to `~/Builds/SpecDown/`. Each app has a sibling manifest with its full source revision and checksum.

| Platform | Version | App |
| --- | --- | --- |
| Direct Mac, Apple silicon | 0.0.235 (258) | `mac-direct/dev/0.0.235-258-d79a05b4548f-mac-arm64-45d02e5a72a2/SpecDown Dev.app` |
| Mac App Store Dev, Apple silicon | 1.0.5 (258) | `mac-store/dev/1.0.5-258-d79a05b4548f-mac-arm64-a991cb01eb0c/SpecDown Store Dev.app` |
| iPhone and iPad, signed device app | 1.0.5 (258) | `ios/dev/1.0.5-258-d79a05b4548f-device-arm64-cbed53001010/Specdown.app` |
| iPhone and iPad simulators | 1.0.5 (258) | `ios/dev/1.0.5-258-d79a05b4548f-simulator-arm64-x86_64-664c452a8e44/Specdown.app` |

The matching directories under `ipados/dev/` link to the shared mobile products.

## Checks

- The direct Mac app passed strict signature verification after local ad-hoc signing. The sandboxed Store Dev app and its reader helper passed strict signature verification with development signing.
- Both retained Mac apps opened the [retry-policy fixture](../../tests/fixtures/reader-retry-policy.md), generated a local explanation with a citation and emitted native start and end events for Read selection. With the whole document selected, both apps answered “Are permission errors retried?” with “Permission errors are not retried.” Following the citation selected both sentences in the Permission errors section. The direct Mac app required one press of Retry for that answer.
- The iPhone and iPad device app passed signing checks. The retained mobile products contained all 304 files from the shared viewer build. The simulator app launched on an iPhone 17 Pro and an iPad Pro 13-inch (M5), both on 26.4. The iPad rendered the bundled Markdown sample. Five native reader tests passed on a disposable iPhone simulator.
- The production viewer build, ESLint, TypeScript and all 1,697 Jest tests passed. Xcode reported three Swift concurrency warnings in speech delegate callbacks.
- In headless Chrome 158 on macOS, the checked-in browser test initially read the previous window height after resize. The panel settled to the requested height, and opening directly at phone width passed. The full browser scenario passed with a temporary test runner that waited for the three geometry assertions to settle and used the documented Mac shortcuts. The browser scenario uses a simulated voice and model.

Physical iPhone and iPad playback and model answers remain open, as does a listening check on Mac. The [acceptance guide](2026-11-27-tasks-session-01-reader-acceptance.md) describes the reading, citation and diagram checks.
