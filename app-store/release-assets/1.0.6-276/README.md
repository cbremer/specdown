# SpecDown 1.0.6 (276) production release packet

The Apple production candidate for iPhone, iPad and Mac uses source revision `2b69de5fa0419ab647bca7624ea67fd231e3ce35`. The direct desktop production candidates use version 0.0.236, build 276.

## App Store copy

| Field | iPhone and iPad | Mac |
| --- | --- | --- |
| What’s New | [iOS text](ios-whats-new.txt) | [Mac text](mac-whats-new.txt) |
| App Review notes | [iOS instructions](ios-review-notes.txt) | [Mac instructions](mac-review-notes.txt) |
| Full description | [iOS text](ios-description.txt) | [Mac text](mac-description.txt) |

The [privacy policy addition](privacy-policy-addition.txt) describes the local voice preference and on-device Explain behavior. It is prepared for the public policy update when the release goes live.

## Read Aloud gallery image

The [medium iPhone screenshot](screenshots/iphone-medium/09-read-aloud.png) shows an actual reading session in the production configuration on an iPhone 17 Pro Max simulator. The second sentence in the reader’s count is highlighted. The pause button, sentence count, and playback speed are visible. The source is the original [Tide pool field guide](samples/Tide%20pool%20field%20guide.md). [Raw frame](source-captures/iphone-09-read-aloud.png) and [sizes and SHA-256 hashes](screenshots/iphone-medium/manifest.json).

The image replaces slot 09 in the English (U.S.) 6.1/6.3-inch gallery. The [previous slot 09](../1.0.6-263/screenshots/iphone-medium/09-read-aloud.png) is available for rollback. Run `python3 compose.py` with Pillow and Chrome to rebuild the 1179 × 2556 PNG from the native frame.

## App Review submission

On December 5, 2026, Apple received the [iPhone and iPad submission](https://appstoreconnect.apple.com/apps/6822086808/distribution/reviewsubmissions/details/cdb5ae0f-588b-4831-8d2f-ce5d430b90b3) and the [Mac submission](https://appstoreconnect.apple.com/apps/6822086808/distribution/reviewsubmissions/details/485dacf8-14a4-4d74-be65-11f6f65bcf1e). Both receipts showed **Waiting for Review** for version 1.0.6 (276). Both versions use automatic release after approval. The English (U.S.) medium iPhone gallery had nine screenshots, ending with Read Aloud.

App Store Connect saved No for both Shared Location and Dating and Relationships. The displayed global age rating was 4+. The review notes describe the system model availability check, installed speech voices and local copying of answers. The existing mainland China declarations stayed in effect. The [prepared question for Apple](china-review-question.txt) records the remaining regional interpretation. [Apple's mainland China requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/view-china-mainland-compliance-information/).

The direct desktop candidates are staged as [workflow artifacts](https://github.com/cbremer/specdown/actions/runs/47599883300). Promoting version 0.0.236 to the direct download channel requires the repository’s reviewed version tag and protected signing and publication workflow.
