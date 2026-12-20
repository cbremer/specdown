# Changelog

## v0.0.240 — 2026-12-20

### Chores

- **deps:** bump chokidar from 6.0.0 to 6.0.1
- **deps:** bump marked from 18.4.1 to 18.4.2
- **deps:** bump highlight.js from 11.12.0 to 11.13.0
- **deps-dev:** bump the dev-dependencies group with 2 updates
- **deps:** bump actions/upload-pages-artifact from 5.0.0 to 5.0.1

## v0.0.239 — 2026-12-15

### Chores

- **deps:** bump fflate from 0.8.3 to 0.8.4
- **deps:** bump marked from 18.1.3 to 18.4.1

### Other Changes

- Update dev dependencies with verified Electron checksums (ZIL-290)

## v0.0.238 — 2026-12-15

### Bug Fixes

- Patch Vite and default dev to localhost (ZIL-272) (#520)

### Other Changes

- Refresh the README and document sponsor card maintenance
- Underline only the Sponsor label on hover and keyboard focus
- Give the sponsor profile rounded corners, avatar spacing and automatic height
- Allow the GitHub Sponsors bio to wrap on smaller screens

## v0.0.237 — 2026-12-11

### Features

- Add a GitHub Sponsors card to SpecDown Web
- Enable GitHub Sponsors

### Chores

- **deps-dev:** bump cross-spawn from 7.0.6 to 7.1.2
- **deps:** bump dompurify from 3.4.17 to 3.5.1
- **deps:** bump mermaid from 12.3.0 to 12.4.1
- **deps:** bump actions/setup-node from 7.1.0 to 7.2.0

### Other Changes

- Set the sponsor frame source through the element attribute
- Remove the redundant sponsor heading and outer panel
- Clarify web app installation heading
- Fit the sponsor frame to its visible content
- Show the full GitHub Sponsors card inline
- Integrate the compact GitHub Sponsors button above the footer
- Use a compact sponsor link in the footer
- Keep the web app frame policy intact for the sponsor card
- Feature desktop Live Reload on the web landing page
- Align Support and Privacy links with the web app home
- Link from SpecDown Web back to MosaicPando
- Improve inline link contrast on the web landing page
- Trim the web app installation copy
- Remove desktop platform testing aside from web copy
- Clarify the web home diagram and desktop download link
- Update SpecDown Web landing copy for coding-agent workflows
- Open bundled samples from SpecDown Web links

## v0.0.236 — 2026-12-10

### Features

- Add app-wide Reading Voice settings to desktop editions
- Add opt-in web retrieval and cited on-device answers to Explain
- Add Read Aloud and source-grounded Explain conversations across SpecDown

### Bug Fixes

- Resolve explicit branch follow-ups when on-device generation is unavailable
- Fix on-device Explain citations for bundled diagram overviews

### Other Changes

- Notarize the final Mac disk image before generating updater metadata
- Keep Mac voice choices through first preview and load Linux voice names
- Release keyboard focus when leaving Explain and compact its new conversation control
- Keep Reading Voice in the app header Settings menu
- Bring App Icon and Reading Voice together in iOS Settings
- Preview and remember Read Aloud voices on iPhone and iPad
- Keep Explain follow-ups on the selected subject and remove the manual web picker
- Limit diagram highlights to questions about graph relationships
- Trace verified Mermaid paths from a tapped diagram node
- Ground Explain follow-ups in the current topic and show web citations
- Clear unchecked results when the reader edits a web lookup
- Verify source text inside matching citation quotation marks
- Preserve cited follow-up context and add New conversation to Explain
- Remove the duplicate document title from the iPad reader
- Check iPhone follow-ups against the visible keyboard bounds
- Keep Explain follow-up controls visible on iPhone
- Apply the shared Explain rail and Read Aloud playback design
- Run reader citation and WebKit bridge tests on a disposable iPhone simulator
- Publish SpecDown viewer discovery files and link the Markdown example (#492)

## v0.0.235 — 2026-11-21

### Features

- ship Word and PDF imports with local OCR on direct desktop
- Enable document imports in production Apple Store apps
- Enable the reviewed Dev design in Beta 256
- Add the C+ brand moments design as a Dev-build preview (#462)
- Enable document import in local Beta test builds
- Add the SpecDown design system as the UI source of truth
- Support sandboxed Markdown saves and map the four app platforms
- Add Markdown source editing and safe local save Dev builds

### Bug Fixes

- Fix search highlight contrast and correct the dark-logo finding (#458)
- Fix bounded recovery restore and retryable direct file grants
- Fix iOS background at the bottom safe area

### Documentation

- Document device-specific TestFlight install verification

### Other Changes

- Make C+ brand moments the default on every surface (ZIL-237) (#466)
- Record the submitted 1.0.5 Store listings and review status
- Recapture branded import diagrams for the 1.0.5 Store galleries
- Prepare App Store 1.0.5 listing and refreshed screenshot galleries
- Promote the approved design to the Apple Store release candidate
- Move dialogs onto a shared Modal and close dialog accessibility gaps (#460)
- Keep toasts above dialogs and fix dark-theme Save contrast (#452)
- Define TestFlight delivery for SpecDown Beta requests
- Flush staged Markdown through its writable handle on Windows
- Retain local Apple builds by platform and channel outside worktrees
- Recognize scanned PDF pages in Dev and document build channels
- Import PDF text into editable Markdown copies in Dev
- Open Word documents as editable Markdown copies in Dev
- Refine contextual editor controls and discard confirmation

## Upcoming App Store release · 1.0.5

- A quieter toolbar and a reading-progress bar make it easier to follow longer documents.
- Open Word (.docx) and PDF files on iPhone, iPad and Mac. SpecDown recognizes English text on scanned pages and flags pages that need review.
- Edit and preview Markdown, save changes to writable Markdown files, or save an imported document as a separate .md file.
- Improved security when restoring annotation backups by checking their size before expanding nested records.

## v0.0.234 — 2026-11-11

### Bug Fixes

- verify desktop runtime downloads through the official asset API

### Documentation

- record shipped Store 1.0.3 build 242 on main

### Chores

- **deps-dev:** bump Electron from 45.1.0 to 45.2.3 (#436)
- **deps-dev:** bump ESLint, globals and Vite
- **deps:** bump mermaid from 12.2.0 to 12.3.0
- **deps:** bump marked from 18.1.2 to 18.1.3

## v0.0.233 — 2026-11-09

### Features

- isolate Mac Store development and beta channels

### Bug Fixes

- verify Electron downloads with pinned vendor checksums
- Repair isolated credential probe certificate-chain setup

### Documentation

- reflect live Mac App Store availability
- Document completed release credential scope cleanup
- audit privacy and harden repository guidance
- add platform testing and 1.0.2 implementation handoffs
- retain approved Duo artwork and iOS resubmission
- record current tooling advisory blockers
- record Dev and Beta 230 delivery and acceptance handoff
- record artwork and published desktop release

### Other Changes

- Align direct desktop with the submitted Apple 1.0.2 feature batch
- Make AGENTS.md the single agent-instructions source
- Protect and validate existing desktop release credentials

## v0.0.232 — 2026-11-02

### Tests

- make Mac security contracts portable to Windows

### CI

- add explicit owner approval for desktop releases

## v0.0.231 — 2026-11-02

### Features

- Add Close Folder with scoped workspace lifecycle
- Add a separate Light app icon choice for iOS

### Bug Fixes

- **desktop:** clean up destroyed windows without native getter access
- validate Chokidar 6 watcher compatibility
- record desktop recents only after renderer acceptance
- **desktop:** preserve accepted tabs when refresh is rejected
- bound Find highlights while preserving document text
- preserve accepted document state when an open is rejected
- keep deferred annotations inactive on native iOS
- keep diagrams centered and Find usable on Duo
- keep note actions and render results with their document
- **security:** update Electron within version 44
- **annotations:** preserve unreadable stores and recovery backups
- **security:** validate cached desktop update filenames
- **ios:** preserve documents across adaptive viewer layouts
- **security:** enforce document and native file boundaries
- **ci:** require reviewed immutable release candidates

### Documentation

- retain Store submission records and Mac artwork
- prepare approved App Store copy sync packet
- refine copy proposal from owner feedback
- record refreshed Store 230 TestFlight handoff
- clarify desktop platform testing coverage
- clarify Mac App Store launch availability
- include Store metadata in the copy proof
- refresh README and add consistent Store copy proof
- preserve historical recovery and desktop artifact handoff
- record centered viewer desktop artifact validation
- **web:** announce iOS launch and track release follow-ups

### Tests

- validate real Marked rendering and document admission

### Build System

- **ios:** use 1.0.1 for the security update
- **ios:** prepare 1.1 (228) for owner-signed TestFlight testing
- update compatible tooling and validate desktop packages

### Chores

- **deps-dev:** bump the dev-dependencies group across 1 directory with 7 updates
- **deps:** bump chokidar from 5.0.0 to 6.0.0
- **deps:** bump marked from 18.0.14 to 18.1.2

### Styles

- address release review formatting nits

### Other Changes

- Update approved public support and privacy copy
- Update browser homepage with approved reading copy
- Publish reviewed Store release proof and artwork
- Prepare aligned iOS and Mac Store build 230
- Remove unsupported diagram share-link action
- Prepare aligned iOS and Mac Store 1.0.1 build 229
- Preserve unresolved startup files until accepted or explicitly dismissed
- Guard Mac Store installer profile and payload permissions
- Wait for trusted viewer readiness before startup file delivery
- Align Mac Store version with iOS security update
- Separate iOS development and beta app identities
- Remove the extra inset from six iOS alternate icons
- Clarify support email and GitHub reporting requirements
- Close obsolete diagram overlays at accepted view replacement
- Integrate reviewed viewer focus and desktop acceptance fixes

<!-- Released versions are prepended below automatically on each release by
     scripts/generate-changelog.js (wired into .github/workflows/version-bump.yml).
     Use Conventional-Commit subjects (feat:, fix:, docs: …) to get grouped
     sections; otherwise commits are listed as a flat bullet list. -->

## v0.0.229 — 2026-11-01

### Chores

- **deps:** fix high audit warnings (#344)

## v0.0.228 — 2026-10-24

### Chores

- **deps-dev:** bump brace-expansion from 1.1.18 to 1.1.21

## v0.0.227 — 2026-10-24

### Chores

- **deps-dev:** bump @xmldom/xmldom from 0.8.13 to 0.8.15
- **deps-dev:** bump http-cache-semantics from 4.2.0 to 4.3.0
- **deps-dev:** bump source-map-js from 1.2.1 to 1.2.2
- **deps-dev:** bump browserslist from 4.28.2 to 4.29.4
- **deps:** bump js-yaml from 4.2.0 to 4.3.2

## v0.0.226 — 2026-10-24

### Chores

- **deps:** bump mermaid from 11.17.2 to 12.0.0
- **deps:** bump marked from 18.0.11 to 18.0.14

## v0.0.225 — 2026-10-24

### Chores

- **deps:** bump dompurify from 3.4.14 to 3.4.17

## v0.0.224 — 2026-10-24

### Chores

- **deps-dev:** bump undici from 6.28.0 to 6.29.1
- **deps-dev:** bump electron from 44.0.0 to 44.9.1

## v0.0.223 — 2026-10-24

### Chores

- **deps-dev:** bump vite from 8.2.2 to 8.2.4
- **deps-dev:** bump fast-uri from 3.1.5 to 3.1.9

## v0.0.222 — 2026-10-24

### Chores

- **deps:** bump actions/upload-artifact from 4.6.2 to 7.0.2
- **deps:** bump actions/setup-node from 7.0.0 to 7.1.0
- **deps:** bump actions/deploy-pages from 5.0.0 to 5.0.1
- **deps:** bump softprops/action-gh-release from 3.0.2 to 3.0.3

## v0.0.221 — 2026-10-24

### Chores

- **deps-dev:** bump baseline-browser-mapping from 2.10.37 to 2.11.32

## v0.0.220 — 2026-10-14

### Documentation

- **appstore:** queue Dependabot merges until after App Review

## v0.0.219 — 2026-10-13

### Documentation

- **appstore:** session 03 — 1.0 submitted, 1.1 backlog

## v0.0.218 — 2026-10-13

- support page is accurate about relative images on iOS

## v0.0.217 — 2026-10-13

- app-store: review notes mention the sample's HTML comments

## v0.0.216 — 2026-10-13

- add HTML comments to the bundled sample

## v0.0.215 — 2026-10-13

### Features

- clear Show/Hide HTML Comments labels (iOS 1.0)

## v0.0.214 — 2026-10-13

- stop Find (and other text fields) from zooming the page

## v0.0.213 — 2026-10-13

### Bug Fixes

- **mas:** build the Store package as a universal app

## v0.0.212 — 2026-10-13

### Bug Fixes

- **mas:** require macOS 13, Electron 44's minimum
- **mas:** keep every file of a moved folder reachable
- **mas:** keep grants from a Finder cold start
- **desktop:** keep the native bridge on the bundled viewer only

### Tests

- anchor the .claude ignore patterns to the repo root

## v0.0.211 — 2026-10-13

- app-store: note the web-content HTTP exception in review notes

## v0.0.210 — 2026-10-13

- close review findings before App Store submission

## v0.0.209 — 2026-10-13

- hide annotations and recent files for 1.0 (back in 1.1)

## v0.0.208 — 2026-10-13

- Viewer Actions sheet scrolls and fits; add Find in Document

## v0.0.207 — 2026-10-13

- stop double-insetting the header on iOS 27.2 devices

## v0.0.206 — 2026-10-13

### Build System

- **mas:** Mac App Store and mas-dev packaging (AS-026)

## v0.0.205 — 2026-10-13

### Features

- **desktop:** sandbox file grants for the Mac App Store build (AS-022/023)

## v0.0.204 — 2026-10-13

- stop the keyboard from shoving the page under the Dynamic Island

## v0.0.203 — 2026-10-13

### Features

- **desktop:** keep updates out of the Mac App Store build (AS-024)

### Documentation

- **appstore:** record MAS sandbox spike and access contract (AS-021)

## v0.0.202 — 2026-10-13

### Bug Fixes

- give the Theme picker its own palette icon

## v0.0.201 — 2026-10-12

- keep the header clear of the Dynamic Island on device

## v0.0.200 — 2026-10-12

- app-store: recapture screenshots without header version (build 1.0 (2))

## v0.0.199 — 2026-10-12

- show App Store version in About; stamp versions from build settings

## v0.0.198 — 2026-10-12

### Features

- move version and links from the header into About SpecDown

## v0.0.197 — 2026-10-12

- app-store: add required iPhone 6.3" screenshot set; recapture at v0.0.196

## v0.0.196 — 2026-10-12

- add privacy and support pages; move site URLs to specdown.mosaicpando.com

## v0.0.195 — 2026-10-12

### Features

- Add draft App Store listing assets and screenshots

### Documentation

- add App Store release preparation plan and tracker

### Other Changes

- app-store: recapture screenshots without alpha label
- show the app name as SpecDown
- change bundle ID to com.mosaicpando.specdown

## v0.0.194 — 2026-10-02

### Bug Fixes

- drop the alpha label from the header version (#258)

## v0.0.193 — 2026-09-14

### Bug Fixes

- simplify welcome and document actions

## v0.0.192 — 2026-09-14

- Normalize alternate app icon geometry and clean extraction edges

## v0.0.191 — 2026-09-11

### Features

- Add native app icon choices for desktop and iOS (#245)

## v0.0.190 — 2026-09-08

### Bug Fixes

- match bookmark button to shared toolbar styling

## v0.0.189 — 2026-09-07

### Bug Fixes

- Fix macOS signing keychain password handling

## v0.0.188 — 2026-09-06

### Features

- add persistent document bookmarks with moved-file recovery

### Bug Fixes

- support bookmark recall in older browser runtimes

## v0.0.187 — 2026-09-06

### Bug Fixes

- Fix small macOS icons with verified prebuilt ICNS

## v0.0.186 — 2026-09-01

### Features

- Add HTML staging rail so runtime work cannot ship as a release

### Bug Fixes

- Fix nested backticks in the editorial-diagrams brainstorm table

### Documentation

- brainstorm viewing diagram-design HTML in SpecDown (#223)
- add HTML staging rail so runtime work cannot ship as a release
- keep Specular, Lantern, and four tagline options in the kit
- link sharing kit to HTML names and press council
- council names, taglines, and press drafts
- reject blob/srcdoc preview; use a bundled host page
- add platform-seat gates to Session 01
- tighten Session 01 after product and UX council seats
- council-amend the HTML plan (CSP, print XSS, honest chrome)
- plan HTML documents as a forked viewer runtime

### Chores

- **deps:** bump mermaid from 11.17.0 to 11.17.2
- **deps-dev:** bump the dev-dependencies group with 3 updates
- **deps:** bump dompurify from 3.4.13 to 3.4.14
- **deps:** bump marked from 18.0.10 to 18.0.11

### Other Changes

- Launch desktop:html via a Node wrapper so the env var is portable
- Limit html-staging.yml GITHUB_TOKEN to contents:read and actions:write

## v0.0.185 — 2026-08-22

### Chores

- **deps:** bump marked from 18.0.9 to 18.0.10

## v0.0.184 — 2026-08-22

### Chores

- **deps:** bump highlight.js from 11.11.1 to 11.12.0

## v0.0.183 — 2026-08-22

### Chores

- **deps-dev:** bump the dev-dependencies group across 1 directory with 4 updates

## v0.0.182 — 2026-08-22

### Chores

- **deps:** bump mermaid from 11.16.1 to 11.17.0

## v0.0.181 — 2026-08-22

### Features

- add Aurora and Blueprint empty-state themes

## v0.0.180 — 2026-08-22

### Features

- web product showcase and LinkedIn sharing kit (#218)

## v0.0.179 — 2026-08-15

### Bug Fixes

- resolve dropped/opened file paths via bridge, not removed File.path

### Tests

- make handleFile path-resolution test deterministic

## v0.0.178 — 2026-08-15

### Features

- infer "Generated by" tool in File info from document content
- add File info panel showing on-disk path and metadata

## v0.0.177 — 2026-08-14

### Chores

- **deps-dev:** bump the dev-dependencies group across 1 directory with 5 updates (#206)
- **deps:** bump marked from 18.0.6 to 18.0.9 (#204)
- **deps-dev:** bump brace-expansion from 1.1.15 to 1.1.18 (#208)
- **deps-dev:** bump fast-uri from 3.1.2 to 3.1.5 (#209)
- **deps:** bump actions/checkout from 7.0.0 to 7.0.1 (#203)
- **deps:** bump actions/setup-node from 6.5.0 to 7.0.0 (#191)
- **deps:** bump actions/github-script from 8.0.0 to 9.0.0 (#190)

## v0.0.176 — 2026-08-08

### Chores

- **deps:** bump mermaid from 11.16.0 to 11.16.1 (#213)
- **deps-dev:** bump postcss from 8.5.16 to 8.5.26 (#212)
- **deps-dev:** bump tar from 7.5.16 to 7.5.22 (#202)
- **deps-dev:** bump undici from 6.27.0 to 6.28.0 (#210)
- **deps:** bump dompurify from 3.4.11 to 3.4.13 (#211)

## v0.0.175 — 2026-07-25

### Bug Fixes

- keep fullscreen diagram centered when using the zoom slider

## v0.0.174 — 2026-07-24

### Bug Fixes

- fullscreen diagram minimap rendered an empty box

## v0.0.173 — 2026-07-23

### Bug Fixes

- fix diagram fullscreen layout, inline expand button, and Reload from disk

## v0.0.172 — 2026-07-22

### Features

- Add portable SpecDown Xcode skill

## v0.0.171 — 2026-07-22

- render inline as static content, move interactivity to fullscreen

## v0.0.170 — 2026-07-19

- fix desktop Cmd+P showing no dialog — print from the visible window, not a hidden one

## v0.0.169 — 2026-07-18

- render one standalone printable document on every surface + desktop Export as PDF

## v0.0.168 — 2026-07-18

- make diagram-showcase the primary diagram sample
- add diagram-showcase.md — one of every Mermaid diagram type

## v0.0.167 — 2026-07-18

### Bug Fixes

- presentation mode presented the reset icon instead of the diagram

## v0.0.166 — 2026-07-18

### Bug Fixes

- route desktop drag-and-drop by absolute path (live reload for drops)

## v0.0.165 — 2026-07-15

### Documentation

- docs/tests: address Copilot review on #184 (stale comments, test reload hygiene)

### Tests

- desktop overflow variant runs in its own describe (single init per test)

## v0.0.164 — 2026-07-15

### CI

- file a macos-release-failure issue when the macOS release lane fails

### Other Changes

- live-reload chip beside the filename + manual Reload from disk

## v0.0.163 — 2026-07-15

### Bug Fixes

- space-free electron-builder artifact names so auto-update downloads work
- one dialog per failed update check + friendly still-packaging message

### Documentation

- session-27 record + hard-won update-pipeline gotchas in CLAUDE.md

## v0.0.162 — 2026-07-15

### Documentation

- document '=' as the shift-free zoom-in alternative
- address Copilot review nits from #181

## v0.0.161 — 2026-07-15

### Documentation

- sync AGENTS.md and README with current toolchain and features

## v0.0.160 — 2026-07-15

### Chores

- simplification pass — consolidate button CSS, drop dead code and deps

## v0.0.159 — 2026-07-14

### Bug Fixes

- resolve PR #178 review findings (CodeQL alert #10, repo-browser listener stacking)

## v0.0.158 — 2026-07-14

### Refactoring

- Wave C hygiene — render race fix, main.js split, zero warnings

### Documentation

- evaluation v2 — independent re-audit of the modernized app at v0.0.154

### Other Changes

- Wave B consolidation — icons, toolbar, dark theme, focus traps
- Wave A hardening — update integrity, release lanes, containment

## v0.0.157 — 2026-07-14

### Build System

- Bump marked from 18.0.5 to 18.0.6
- Bump marked from 18.0.5 to 18.0.6

## v0.0.156 — 2026-07-14

### Build System

- Bump the dev-dependencies group across 1 directory with 6 updates

## v0.0.155 — 2026-07-14

### Build System

- Bump mermaid from 11.15.0 to 11.16.0

## v0.0.154 — 2026-06-25

### Documentation

- expand iOS distribution setup (step-by-step + App Store)

### Other Changes

- Surface presentation mode on iPhone via the action sheet

## v0.0.153 — 2026-06-24

- Durable annotation anchoring (store schema v2)

## v0.0.152 — 2026-06-22

### Features

- Add visible desktop update UX: check + restart

### Other Changes

- Group the changelog from descriptive commit subjects

## v0.0.151 — 2026-06-22

- Open a folder dragged onto the web app as a workspace

## v0.0.150 — 2026-06-22

- Add "Open in SpecDown" / file associations (web + desktop + iOS)

## v0.0.149 — 2026-06-22

- Fix TS2882 from the TypeScript 6 bump on the CSS side-effect import
- Bump the dev-dependencies group across 1 directory with 4 updates

## v0.0.148 — 2026-06-22

- Bump actions/checkout from 6 to 7
- Bump actions/setup-node from 4 to 6

## v0.0.147 — 2026-06-22

- Bump actions/setup-node from 4 to 6

## v0.0.146 — 2026-06-22

- Add desktop auto-update via electron-updater

## v0.0.145 — 2026-06-22

### CI

- surface Swift warnings hidden by xcpretty

## v0.0.144 — 2026-06-22

- Scaffold iOS TestFlight release lane (inert until secrets added)

## v0.0.143 — 2026-06-22

- Resolve js-yaml DoS advisory via scoped override
- Stop diagram zoom buttons triggering page double-tap zoom
- Fix diagram controls covering the diagram on phones

## v0.0.142 — 2026-06-20

### Documentation

- modernization retrospective + capture learnings in agent docs

## v0.0.141 — 2026-06-20

- fix iPad print presentation + silence Xcode warnings

## v0.0.140 — 2026-06-19

- Fix iOS horizontal drift while scrolling a document

## v0.0.139 — 2026-06-19

- surface Comments + Annotations in the More sheet (iPhone parity)

## v0.0.138 — 2026-06-19

- Bump undici from 6.26.0 to 6.27.0

## v0.0.137 — 2026-06-19

- Bump dompurify from 3.4.10 to 3.4.11

## v0.0.136 — 2026-06-18

- Reveal HTML comments in the preview (fix) + a show/hide toggle

## v0.0.135 — 2026-06-16

- in-app editor (fixes desktop) + annotations list panel

## v0.0.134 — 2026-06-16

- collapsible tree + web folder support (File System Access)

## v0.0.133 — 2026-06-16

### Documentation

- scope iOS/iPadOS distribution (TestFlight + App Store)

### Other Changes

- macOS squircle app icon (rounded + padded)

## v0.0.132 — 2026-06-16

### Documentation

- scope iOS/iPadOS distribution (TestFlight + App Store)

## v0.0.131 — 2026-06-16

- Fix annotations: render saved badges + make the mode discoverable

## v0.0.130 — 2026-06-16

### Documentation

- rewrite README for the current multi-surface app

## v0.0.129 — 2026-06-16

- build a universal (Intel + Apple Silicon) macOS DMG

## v0.0.128 — 2026-06-16

- add app icon for mac/win/linux builds

## v0.0.127 — 2026-06-16

### Documentation

- mark macOS signing secrets configured (signed pipeline live)

## v0.0.126 — 2026-06-15

- Consolidate the window.specdown bridge into one seam

## v0.0.125 — 2026-06-15

### Documentation

- Electron-vs-Tauri spike (Phase 3 decision)
