# Session 05 · Explain conversations

iPhone TestFlight feedback on 1.0.6 (262) reported trouble continuing an explanation, requested a way to clear the conversation and asked whether the model could search the web.

## Follow-up questions

Build 262 passed the latest question and recent conversation text to the Apple model. A live comparison on Mac held the question and passages constant and varied only the prior conversation. The model resolved “Who approves it?” to the right person and cited the corresponding source in each case.

The app nevertheless lost information readers could see. Each answer numbered its citations for display, but the history sent on the next turn contained only the prose. In the actual Mac Beta, the overview cited a 12-minute Cedar window as Source 1 and a 47-minute Quartz window as Source 2. Asking what Sources 1 and 2 referred to returned a citation-verification error. The iPhone report did not give the exact question as text, so its failure may have followed a different path.

The Beta acceptance check uses a passage with two distinguishable sources. Ask a question, open its second citation, then ask about that citation by number and check that the next answer points back to the same passage. Repeat with a pronoun and after a failed answer. Check that New conversation keeps the same document and source, clears earlier messages and draft text, and discards a late answer from the previous conversation.

The candidate returned the right passages when their order in the answer was reversed. The local Mac model resolved the Quartz follow-up to 47 minutes. On a harder question where its interpretation failed verification, the app showed the relevant Cedar passage and explicitly identified it as source text. A Chromium interaction check with a simulated native bridge opened a fresh conversation, typed a question and sent it at a 750 × 126 viewport to cover the compact keyboard layout.

A longer test in the signed 264 Mac Beta exposed a second citation failure. The model selected the correct Quartz passage but enclosed its verbatim evidence in typographic quotation marks. The verifier looked for the entire string including the outer marks. The supplemental check first tests the full quote and then, for one matching pair of surrounding quotation marks, tests the text inside against the same passage. A paraphrase or a quote assigned to the wrong passage still fails verification.

## Optional web search

The design proposal gives each search its own editable query and confirmation step, names the service that will receive it, and links web results to their publishers. Document-only explanations keep using the selected source on the device. Provider choice, query retention and cost are open decisions ahead of implementation. [Functional plan and acceptance cases in Linear](https://linear.app/zilla151/issue/ZIL-267/plan-opt-in-web-search-for-explain)
