# Session 11 · App Icon and Reading Voice in Settings

The iPhone and iPad Settings page brings together two preferences that apply to the app across documents. App Icon opens the existing native chooser. Reading Voice opens the picker also available during Read Aloud. Both entry points use the voice saved on the device, including a choice made in build 270.

Automatic delegates voice selection to iOS. Apple can substitute a voice in the same language when the system reading voice is Siri. The picker explains the substitution and lets the reader preview the result before saving. [Apple’s speech synthesis guidance](https://developer.apple.com/videos/play/wwdc2020/10022/?time=184)

## Verification

- An iPad simulator retained Samantha after an upgrade from build 270. The new Settings page displayed that selection.
- Both iPhone and iPad simulators opened the native App Icon chooser and displayed the explanation for Automatic. On iPhone, Read Aloud showed the voice saved through Settings.
- The native cold-start test opened both settings rows from the sidebar before a document loaded.
