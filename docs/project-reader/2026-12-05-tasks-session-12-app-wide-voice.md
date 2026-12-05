# Session 12 · App-wide reading voice in the header menu

Build 271 stored a single voice on the device, but it exposed the picker in the document menu and playback controls. The welcome screen also placed Settings next to Open File.

On iPhone and iPad, the top-right app menu now places Settings between Allow Local Images… and About SpecDown. Settings contains App Icon and Reading Voice. Preview, Use voice, and Automatic are available in Reading Voice. Choosing a voice applies to every document on this device. The saved voice identifier from build 271 carries forward.

The native cold-start test opened Settings from the header before any document was loaded. The renderer tests checked the menu order, keyboard focus after dismissal, voice persistence across documents, and the absence of a voice picker in the document menu and playback controls.
