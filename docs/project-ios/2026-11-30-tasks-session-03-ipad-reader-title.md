# Session 03 — iPad reader title

The iPad split view showed the active filename in its native navigation bar, the viewer tab and the document toolbar. The tab and toolbar already identify the active file. The native sidebar provides access to samples, files and recent documents.

The iPad detail pane omits the native filename. With the sidebar visible, the shared viewer starts below the status area. A regular-width window that hides the sidebar uses the native navigation bar for the Show Sidebar button.

## Acceptance

On the 13-inch iPad Pro simulator, the viewer began 32 points from the top with the sidebar visible, compared with 86 points in the previous build. The native Hide Sidebar and Show Sidebar buttons both worked. Reopening the sidebar and selecting a second bundled sample updated the active document. The existing iPhone safe-area regression also passed.
