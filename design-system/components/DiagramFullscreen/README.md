# DiagramFullscreen

Diagram fullscreen: a Mermaid diagram expanded to fill the window, with zoom, export and a minimap.

**Source:** `.fullscreen-*`, `index.html`. Static rendition. (Presentation mode is similar: a full `bg-primary` surface at z 10002.)

- **A full-surface viewer, not a modal:** `bg-secondary` with a 10px backdrop blur, z-index 1000. Escape exits.
- The controls bar holds + / − / a zoom slider and % / reset / SVG / PNG / close. The minimap sits bottom-right on `bg-primary` with `shadow-md`, and its viewport rectangle uses an old accent `rgba(74,144,226,.1)`.
- iOS hides SVG/PNG export.
- **Target:** keep it as its own pattern. Align the control buttons with the ToolbarButton spec and move it to the shared overlay layer.

## Flowchart walkthrough

Tap a supported Mermaid flowchart node in the document to expand the diagram with that node selected. In the expanded view, node controls support pointer, Enter and Space. Select another node to start from it. Panning and pinch-to-zoom stay available. **Incoming** and **Outgoing** trace the connections next to the selected node. **Ask about this path** accepts follow-up questions about the diagram.

The viewer frames the highlighted nodes and edges in the available diagram area. The selected node has a dashed outline. Path nodes and arrows use a solid accent stroke. The text below names the route for readers who cannot distinguish the highlight. The question field and Send sit below the diagram and follow the visible viewport when the keyboard opens. Closing the diagram or opening a different document ends the walkthrough.
