# Explain the bundled Diagram Showcase

## Reproduction

In SpecDown Dev 1.0.5 (258), open **Diagram Showcase** and choose **More → Explain…** with no selection. The user reported an error on both iPhone and iPad. The initial scope at the top of the file is the introductory section. The first flowchart can also be selected individually in the scope picker.

The captured request from the unchanged viewer contained 24 excerpts and 942 UTF-16 units of source text. The build 258 Mac reader rejected the same request on three runs. In two instrumented runs, the model returned a quote from the introduction with the heading’s source ID. The native verifier rejected that pair. The shared viewer replaced the citation failure with the generic Retry message.

An isolated WebKit test on a physical iPhone reproduced the generic message for both the initial scope and the first flowchart using the original native source and bundled viewer. A second run captured the native citation-verification error for both scopes. The precise ID or quote that failed on the phone was not captured.

## Correction

For an automatic overview, SpecDown labels the available passages and keeps the link from each label to its exact source occurrence. The on-device model chooses from these labels when citing each claim. SpecDown checks the choices and returns the original source links to the viewer. Repeated text at two locations has two distinct labels. A follow-up question uses the existing question-answering path, which checks the model’s quoted evidence against the cited passage and can report that the source does not contain an answer.

If generation fails, the viewer can now show the specific reason the app supplies for known errors, including an unverifiable citation or an oversized passage. Unexpected diagnostic text stays out of the answer.

## Device acceptance

- Open **Diagram Showcase** and choose **Explain…**. Verify that the initial answer cites a passage and that following the citation reveals its source.
- Choose **Diagram · 1. Flowchart — system architecture**. Verify that its answer cites the diagram and that the source opens at the cited location.
- Exercise a question the scope cannot answer and verify that Explain can report insufficient information.
