# Explain keyboard dismissal and New conversation

Two iPhone screenshots from beta 272 show the iOS form toolbar covering the document controls after leaving Explain. When Explain closes, the iOS viewer now releases a focused field before hiding the panel. This also covers jumping from an answer to a citation. Two regression cases exercise the order in which focus is released. On iOS 26.4 and 27.0 simulators the original panel dismissed the toolbar normally. The iOS 27.3 screenshot remains the reference for device acceptance.

The source row now has a 44-point plus button. Its accessible name and tooltip are “New conversation”. It keeps the current source and starts a blank conversation. The macOS reader helper build includes the shared voice preferences source used by the native speech service.
