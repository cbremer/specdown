# iPhone Explain follow-up field

## Reproduction in Dev build 259

Open **Diagram Showcase** on iPhone and choose **More → Explain…**. A portrait capture on a physical iPhone showed an answer and citations. With the keyboard closed, the fixed document action bar painted over most of “Ask a follow-up…” and the Send button. The compact rail had marked the action bar inert, which disabled interaction but left the bar visible above the rail.

In an iPhone 17 Pro simulator running iOS 26.4, the landscape web view measured 750 × 402 CSS pixels with the keyboard closed. At that width build 259 chose the docked rail. The field’s bottom edge reached y = 421, already below the viewport. Opening the software keyboard reduced the visible height to 126 CSS pixels.

## Layout change

iPhone now opens Explain full screen in either orientation. The rail hides the document action bar until the reader closes the rail or follows a citation. Its height follows the visible viewport. A wide iPad in the tablet layout keeps the docked rail.

When the compact rail has at least 32rem of width and at most 18rem of height, Explain places the scope and conversation side by side. Each scrolls independently above a full-width row containing the field, Send and the disclosure.

## Verification

The browser regression passed with a simulated native bridge and model reply. It checks that the field fits inside the visible viewport and clears the action bar, submits follow-ups at reduced heights, and verifies that a wide tablet still has a resize handle.

In the iPhone 17 Pro simulator, the production viewer kept the entire input and Send button above the open software keyboard in portrait and landscape. Pressing Send started a follow-up, and closing Explain restored the document actions.

The physical iPhone reported SpecDown Dev 1.0.5 (260) after installation. An on-device capture of the first flowchart answer shows the full follow-up field, Send button and disclosure with the keyboard closed.

On a physical iPhone 17 Pro Max, the test entered “Where does the user's HTTPS request go first?” and activated Send. The on-device model answered that it goes to the load balancer first. Opening the citation selected the exact flowchart edge from User to Load Balancer. The question field and Send were fully visible in this run. The physical test used programmatic input and did not present the software keyboard. The live regression checks the keyboard boundary whenever UIKit reports that the keyboard covers the window.
