# Session 08 · Tap a flowchart node and follow its arrows

Open Diagram Showcase and tap **Cache hit?** in the system architecture flowchart. Ask **Where does it go on no?** and then **And on yes instead?** The first answer should trace the arrow to PostgreSQL. The second should move the highlight to Redis. Incoming and Outgoing show the adjacent arrows for a node. Tapping another node starts a new walkthrough there.

The viewer binds the displayed nodes and arrows to Mermaid’s parsed flowchart. It uses those same connections to write the answer and draw the highlight. Direct navigation runs locally. On supported Apple devices, additional question phrasings can use an on-device model with a read-only tool for looking up connections. Opening a walkthrough and asking a question use no web search. This first version covers directed Mermaid flowcharts that can be matched to the rendered arrows. Other diagram types keep their existing viewer.

## Comparison with iOS Beta 1.0.6 (267)

Three previously unused diagrams exercise a branch change, a change in direction and a retry loop. Each pair of questions was sent in one conversation. Build 267 received the node name in a separate introductory question because tapping the node opens fullscreen there. A successful walkthrough names the expected endpoints and highlights precisely the arrows below. The final question checks whether an unsupported answer clears the prior route.

| Selected node | Question | Expected visible route |
| --- | --- | --- |
| Parcel Switch | Where does it go on express? | Parcel Switch → Juniper Chute (express) |
| Same node | And on standard instead? | Parcel Switch → Marble Shelf (standard) |
| Signal Mixer | What feeds this node? | Copper Sensor → Signal Mixer and Ivory Sensor → Signal Mixer |
| Same node | And where does it send the result? | Signal Mixer → Evening Log |
| Glaze Check | Which path does it take on retry? | Glaze Check → Warm Kiln (retry) |
| Same node | What if it passes instead? | Glaze Check → Ready Rack (pass) |
| Same node | How many minutes does it take? | Timing is unspecified. No arrow should be highlighted. |

On an iPhone, the 267 viewer from the signed archive and its matching native source highlighted zero of the six requested routes. Its text correctly answered five of the six. For the kiln retry it named Warm Kiln but also said that passing could loop back to Glaze Check. The drawn pass arrow goes to Ready Rack. On the timing question it asked for clarification.

The new viewer traced all six expected routes in a real Chromium run using the Mac on-device model for question interpretation where needed. The harness inspected the actual Mermaid SVG path elements, checked their direction and endpoints, and verified that obsolete highlights disappeared when the question changed. For the timing question it reported that it could not trace an answer and cleared the last arrow.

Additional graph tests cover parallel labeled edges to the same destination, a unique two-hop route, ambiguous routes, and changing the selected node or document during an in-flight answer.

An iPhone 17 Pro Max simulator on iOS 26.4 also exercised the actual software keyboard. The test tapped **Cache hit?**, typed **What if no?**, tapped Send, then asked **What about the other branch?**. The screenshots showed only the PostgreSQL arrow for the first answer and only the Redis arrow for the follow-up. Send was visible above the keyboard for both taps.

A further native simulator run exposed a dependency on the model for plainly labeled branches. Apple reported the model available but logged a missing safety-model prompt template at generation time. That first candidate traced only the incoming sensor question in this environment. The revised viewer resolves ordinary “on [branch]” questions, branch switches, action inflections and outgoing result questions directly against the diagram. Questions about unrecorded facts still produce no route.

The literal-branch change brought the native simulator to six correct routes. On the physical iPhone it also traced all six, but the model interpreted the unsupported kiln-duration question as a request to show both outgoing branches. The renderer now checks whether a question asks about a relationship before passing it to the model. A regression test supplies a model reply containing real graph edges for an unrelated question and checks that the viewer clears the prior path. A route selected by an actual numerical branch label remains valid.

On the physical iPhone the final candidate passed every assertion. All six route questions named the expected endpoints and highlighted exactly the specified SVG nodes and arrows. The duration question explained that the walkthrough shows how nodes connect, cleared both kiln arrows and retained the selected node. A separate physical UI run verified the visible software keyboard before both Send taps, with the composer and button fully above the keys. The screenshots showed the route changing from PostgreSQL to Redis.
