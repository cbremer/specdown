# SideRail

**Implementation** (ZIL-255, 258). One right-hand rail that hosts **Explain** and **Notes** as tabs. Replaces the standalone Notes panel (`.annotation-panel`). Built on the Modal system's Drawer variant.

**CSS:** `.sd-rail*` in the reader components at the end of `components/bundle.css`.

## Anatomy

1. **Resize handle** (`.sd-rail-resize`): 6px hit area on the leading edge. Hover or focus shows a 6px `accent-color` line.
2. **Header** (`.sd-rail-header`): tabs, an optional playback chip (compact only), then the 34px close pill. A hairline below.
3. **Tabs** (`.sd-rail-tab`): "Explain" and "Notes", 1rem/600. The selected tab uses `accent-tint` with `accent-color` text, like other C+ active toggles. Notes carries a count pill.
4. **Body:** the selected tab's content. Only the body scrolls.

## Size

- Default `rail-width` 360px. Drag between `rail-width-min` 320px and `rail-width-max` 480px.
- Persist the width per device under `specdown.railWidth`. Double-clicking the handle restores 360px.
- The handle is a `role="separator"` with `aria-orientation="vertical"`, `aria-valuemin`, `aria-valuemax` and `aria-valuenow`. Left/Right move it 16px; Home/End jump to min/max.
- The document pane shrinks; it never goes under ~480px. If it would, cap the rail.
- The native phone layout uses the compact rail in portrait and landscape. Other layouts switch to compact below 700px. A wide iPad in the tablet layout keeps the docked rail.
- The compact rail fills the visible viewport at `z-rail`, follows the software keyboard and respects safe-area insets. Hide the resize handle. Hide the phone’s document action bar until the rail closes, including when a reader follows a citation.

## Behaviour

- More → Explain… (⌥⌘E) opens the rail on Explain. The toolbar's Notes toggle opens it on Notes. Both toggles show the active state while their tab is visible.
- Switching tabs keeps each tab's state (thread, scroll position, draft text).
- Tabs follow the ARIA tabs pattern: `role="tablist"`, arrow keys move between tabs, and each panel is `role="tabpanel"`.
- Escape or the close pill closes the rail and restores focus to the opener, plus the reading position and selection.
- The docked rail leaves the document available and the compact rail traps focus like a Sheet.
- Open and close slide 200ms from the trailing edge. Reduced motion: no slide.

## Compact playback chip

In compact mode the rail covers the document and hides the Read aloud transport. Its header shows `.sd-rail-playback-chip` while the rail is open.

- While playing: a pause icon and "Reading". Tap to pause.
- While paused: a play icon and "Paused". Tap to resume.
- After listening to an answer: "Resume document", which resumes at the saved sentence.
- Closing the rail brings the transport back in the same state.
