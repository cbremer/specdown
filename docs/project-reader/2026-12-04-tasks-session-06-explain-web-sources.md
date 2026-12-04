# Session 06 · Opt-in web sources in Explain

Readers can open **Web sources…**, search English Wikipedia, or retrieve a public HTTPS page by address. The dialog starts with an empty field and identifies the destination. The app requests sources only after the reader submits that field. Results show their publisher, link and passage on every platform.

On an Apple device with local explanations available, select up to three passages with **Use in answers**, close the dialog and ask a question. The on-device model receives document and web passages with distinct origins. Each generated finding needs an exact supporting quotation from every passage it cites. Numbered web sources open their URLs and numbered document sources reveal the passage in the open file. When sources disagree, Explain can report both accounts. Starting a new conversation drops the retrieved passages and cancels pending work.

## Provider and data flow

English Wikipedia's anonymous Action API combines a search and plain-text article introductions in one lookup. The app links to the retrieved article revisions and credits Wikipedia contributors. This provider needs no account, API key, paid search plan or SpecDown proxy. It searches English Wikipedia. For another publisher, the reader can enter its public HTTPS URL. The renderer fetches that address directly and honors browser cross-origin restrictions. Redirecting pages, binary files and sites that disallow cross-origin reading can be unavailable. The app limits response bytes, times out slow retrieval and reads HTML as inert text. It can rank the returned page's passages locally with the unsent question.

A confirmed Wikipedia query goes to Wikimedia. A confirmed URL request goes to its publisher. Both receive ordinary connection information, including the IP address. SpecDown omits cookies and referrers and retains web passages in conversation memory. The regular document, question and history stay on the device. Wikimedia publishes its own retention timelines. [Wikimedia privacy policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy) · [Data retention guidelines](https://foundation.wikimedia.org/wiki/Legal:Wikimedia_Foundation_Data_Retention_Guidelines) · [MediaWiki anonymous cross-origin requests](https://www.mediawiki.org/wiki/API:Cross-site_requests)

## Acceptance

Open **Diagram Showcase → Explain… → Web sources…**. Type a search, close the dialog, and reopen it. The field should be empty. Submit “Mermaid diagram”, open an article revision, and select a passage if local explanations are available. Ask how the selected passage relates to the open diagram. Inspect the separately labeled document and web citations. Reset and verify the conversation, draft and selected passages clear. Repeat with a public text page, an offline request, and a publisher that disallows cross-origin reading.

The live provider returned the Mermaid software article and revision-linked results. The Apple model was exercised with a 14-day document policy and a 30-day web policy, a question with no source support, and an imperative embedded in a retrieved passage. [Product plan](https://linear.app/zilla151/issue/ZIL-267/plan-opt-in-web-search-for-explain)

In the production viewer bundle, Chromium retrieved live Wikipedia revisions and a public Mermaid README, displayed both citation types with a test model bridge, and cleared the sources on reset. The browser issued no Wikipedia search on open, edit, dismissal or reset. Compact checks covered a 390-pixel viewport and a 750 × 126 keyboard-sized viewport. Using the actual iOS web view on iPhone 17 Pro and iPad Pro 13-inch (M5) simulators running 26.4, a search for “Saturn” returned three revision links on each. Native model tests ran separately on a compatible Mac.
