# Session 07 · Following the subject of a question

In the iPhone feedback for Beta 1.0.6 (266), the reader opened Diagram Showcase, asked “What is Postgres?” and then “Can it be a database?” Explain answered the first question and reported a citation verification failure on the second. The flowchart shows PostgreSQL on the cache-miss path. This exchange can be answered from the document alone.

## Test in the iOS beta

1. Open **Diagram Showcase → Explain** and ask **What is Postgres?**
2. Ask **Can it be a database?** Check that the answer follows Postgres and that its source opens the PostgreSQL line. Try **What role does it play when the cache misses?** Inspect the decision and its outgoing branch. The diagram also supports questions about where the load balancer sends requests. It gives no PostgreSQL version.
3. Open **Find web sources…**, search Wikipedia for **PostgreSQL**, and select a relevant passage. Ask what the selected article says about PostgreSQL. Inspect the answer’s sources to see which passages it cited.
4. Start a new conversation. Check that the composer returns to the document and the previous subject and web selections are cleared.

## Evidence

A live test of build 266’s model service reproduced the verification error when the preceding answer was reworded. Another run returned a correct-sounding answer with the Redis line as its citation. A third answered the same question and cited PostgreSQL. This variation is why the regression test checks the cited passage as well as the answer.

The revised reader labels each reply with the sources it actually cites. A live lookup in the shared viewer returned the PostgreSQL article from English Wikipedia. After selection, the on-device Mac model answered “relational database management system” and cited the article. Opening the lookup, typing the search and sending the subsequent chat question made no Wikipedia requests. Submitting the lookup made one.

On a physical iPhone 17 Pro Max, the build 266 Dev copy reproduced the feedback. The revised Dev copy answered “Yes. The diagram uses PostgreSQL as its database.” Its single document citation opened the cache-miss line that names PostgreSQL. In a separate real-model test using ordinary prose about two services, Explain followed “What is Cedar?” with “When does it publish its report?”, answered Friday and cited Cedar. Asked for the monthly price, it correctly reported insufficient information.

A separate physical iPhone UI test typed both Postgres questions with the on-screen keyboard open, tapped Send and verified the answer and source controls. The live iPhone also cited the selected PostgreSQL article after an explicit Wikipedia lookup.

Open-ended generation still needs source inspection. In the prose test, one automatic overview inferred that Harbor was also the neighborhood name. The text calls Harbor a neighborhood library and never names its neighborhood. The follow-up about Friday hours answered correctly.

In the longer iPhone conversation, the follow-up about routing named both app servers and cited their outgoing arrows. An explicit question about the selected Wikipedia passage displayed its definition with a web citation. The final reader restricts that question to the named publisher and labels a verbatim passage separately from a generated answer.
