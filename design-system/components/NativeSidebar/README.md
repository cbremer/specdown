# NativeSidebar

iPad/iPhone sidebar: the SwiftUI `NavigationSplitView` column beside the viewer.

**Source:** `ios/SpecDown/ContentView.swift`. A static rendition with Apple system colours. It's native UI and isn't styled with SpecDown tokens.

- The list uses `.listStyle(.sidebar)` and the title "SpecDown". It groups rows under Open, Samples, and Recent Files.
- Rows are `Label`s with SF Symbols (`link`, `doc.badge.plus`, `doc.text`, `chart.xyaxis.line`) in the system tint.
- Recent rows: name, with the location in `.caption` `.secondary` below. Empty state: "Open a file to remember it here."
- Picking a row brings the detail (viewer) column back even when collapsed.
