# App Store Connect questionnaires — proposed answers (owner must confirm; AS-040)

> Historical questionnaire proposal. Revalidate against the exact candidate and current MAS access/update rules; the September checklist below is not a new declaration or account-action instruction. See [the MAS contract](../../docs/project-appstore/mas-interface.md).

Evidence: code audit 2026-09-29 of `markdown-viewer/src`, `desktop/main.js`,
`ios/SpecDown` at main `b9ea264`. Recheck against the frozen candidate.

## App Privacy ("nutrition label")

Explain in the candidate following iOS Beta 268 uses the open document locally. Earlier betas include a manual source picker. In those builds, an explicit Wikipedia search sends the reader's entered words to English Wikipedia. Reading a supplied public URL sends the request directly to its publisher. The destination also receives ordinary connection data such as the IP address. SpecDown omits credentials, referrer, document and conversation from retrieval. It holds passages in conversation memory and generates supported answers on the device. Review the questionnaire for the candidate carrying this feature against [the policy source](../../markdown-viewer/public/privacy.html) and [Wikimedia's retention guidelines](https://foundation.wikimedia.org/wiki/Legal:Wikimedia_Foundation_Data_Retention_Guidelines).

- **Proposed: Data Not Collected.** No analytics/ads/crash SDKs; `PrivacyInfo.xcprivacy`
  declares `NSPrivacyTracking=false`, no collected data types.
- User-initiated fetches (web/GitHub links via `file-loading.js`, `landing.js`,
  `repo-browser.js` → api.github.com / raw.githubusercontent.com; remote images in
  documents) go directly device → host; the developer receives nothing.
- iOS skips the GitHub release check (`version-check.js` returns early on iOS).
- **Mac Store build must remove electron-updater + GitHub polling (AS-024)** before
  "Data Not Collected" is true for the Mac record.

## Encryption (export compliance)

- iOS `Info.plist` already declares `ITSAppUsesNonExemptEncryption = false` (HTTPS only).
  Mac Store build needs the same key. Owner confirms.

## Age rating (proposed answers; owner submits)

- All content categories: None. Gambling/contests: No. User-generated content shared
  with others: No. Social media features: No.
- **Unrestricted web access: needs decision.** The app opens arbitrary Markdown URLs
  and renders links/images but does not browse the web freely (external links open in
  the system browser). Proposed "No"; if Apple disagrees the rating rises to 17+/18+.

## Other

- Sign-in required: No. Demo account: not needed.
- Content rights: bundled samples are original project content.
- EU DSA trader status: owner must declare in App Store Connect → Business (banner is
  currently showing). Individual developer: trader info (address/phone/email) becomes
  public on the EU storefront if you declare trader.
