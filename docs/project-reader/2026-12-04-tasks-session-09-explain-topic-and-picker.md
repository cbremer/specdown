# Session 09 · Explain topic changes and the source picker

Two iPhone TestFlight reports came from Beta 1.0.6 (268), on iOS 27.3. Both showed Explain on the bundled **Sample Markdown Document**. The document describes a formatting smoke test. It contains no mention of PostgreSQL.

In the first conversation, “What is the doc” and “What is postgres” received essentially the same description of the Markdown sample, each with a document citation. The citation supports the description of the sample. It supplies no evidence about the new subject.

In the other report, **Web sources** covered the Explain screen and **Reading** was active behind it. The tester reported unexpected speech and difficulty closing the picker. In an iPhone WKWebView using the signed build’s viewer resources, refreshing the compact layout marked the picker inert. The visible close control then failed hit testing, and a tap could reach the underlying rail. Opening the picker on its own did not start speech. A screenshot cannot establish which control received the tester’s original tap.

A second replay on an iPhone simulator confirmed a tap at the position of **Listen** reached the button behind the visible picker and sent one native speech request. Before that tap, opening the picker had sent none.

## Changes and checks

- Removed the manual web-source picker, its search and page retrieval, and its entry points in the shared Explain viewer. Document citations, scope selection, and explicit playback controls remain available.
- A direct named-subject question uses matching passages. If the subject is absent, Explain says so. A recognized pronoun follow-up uses the last named subject with a cited answer. Empty quote slots from the on-device model can be discarded when real quotes remain and every one of them verifies.
- In the iPhone simulator, the reported conversation returned the sample’s opening sentence with one citation and then “The selected passages do not mention ‘postgres’” with zero citations. The two questions made zero external fetches and sent zero speech requests. A separate check exercised the citations and Listen and Stop controls.
- With Apple’s on-device model on a Mac, the bundled Diagram Showcase did answer the PostgreSQL question and cited the flowchart edge. In a new document about a delivery cart, “Where does it take the bottles?” answered “the cold room” and cited the cart’s passage. These checks cover the observed exchange and additional examples. A long document can exceed the selected passage budget.
