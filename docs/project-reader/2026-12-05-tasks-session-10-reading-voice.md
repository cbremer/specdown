# Session 10 · Choose a Read Aloud voice on iPhone and iPad

Build 269 used the system voice. The reader can now choose from the voices iOS makes available to the app and preview a sample before applying a choice. SpecDown stores the voice identifier on this device. System Default returns voice selection to iOS. When a saved voice is unavailable, narration falls back to the system voice.

## iPhone simulator acceptance

- Opened the picker from More before playback and from the Read Aloud controls during playback.
- Previewed Samantha and Daniel. Apple's speech synthesizer reported the requested voice for each sample. The previews preserved the saved preference and reading position.
- Applied Daniel. Playback resumed at the same sentence, and a fresh app process read the document in Daniel.
- Dismissed an unsaved change and confirmed Daniel was still selected. Choosing System Default cleared the stored voice and preserved the paused state.
- Resized the compact Explain panel while the picker was open and verified the picker controls remained reachable.
