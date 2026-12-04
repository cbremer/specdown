# Project: Specdown for iOS & iPad

An iOS and iPad application bringing the Specdown markdown viewer to Apple's mobile platforms. This document is the entry point for understanding the project's goals, status, and history.

---

## What It Is

SpecDown for iOS & iPad is a native mobile app that renders markdown files with the same capabilities as the web and desktop versions:
- GitHub Flavored Markdown rendering
- Interactive Mermaid diagrams with touch-friendly zoom/pan
- Syntax-highlighted code blocks
- Light/dark theme (with system appearance support)

The goal is to bring the Specdown viewing experience to iPhone and iPad, taking advantage of mobile-specific capabilities like Share Sheet integration, Files app support, and iPad multitasking.

---

## Why iOS & iPad

The web version works in mobile Safari but isn't optimized for touch. Desktop downloads support macOS, Windows and Linux. The iOS/iPad app adds:
1. Let users view markdown files on the go
2. Integrate with the iOS/iPadOS Files app and Share Sheet
3. Support iPad multitasking (Split View, Slide Over)
4. Provide a touch-optimized experience for Mermaid diagram interaction

---

## Timeline

| Date | Type | Document | Summary |
|---|---|---|---|
| Feb 23, 2026 | Brainstorm | [2026-02-23-brainstorm-ios.md](2026-02-23-brainstorm-ios.md) | Problem framing, framework options, touch considerations, code sharing strategy, MVP scope |
| Mar 16, 2026 | Spec | [2026-03-16-spec-ios-v1.md](2026-03-16-spec-ios-v1.md) | Full technical specification: Swift + WKWebView architecture, IPC contract, 4-session feature scope, touch interaction plan |
| Mar 16, 2026 | Tasks | [2026-03-16-tasks-session-01-project-setup.md](2026-03-16-tasks-session-01-project-setup.md) | Session 1 checklist — Xcode project, WKWebView shell, web assets bundled, JS bridge skeleton, CI workflow |
| May 15, 2026 | Spec | [2026-05-15-spec-ios-v2.md](2026-05-15-spec-ios-v2.md) | Adaptive shell revision for iPadOS: native split layout, layout-mode bridge, shared viewer retained in detail pane |
| May 15, 2026 | Tasks | [2026-05-15-tasks-session-02-ipados-shell.md](2026-05-15-tasks-session-02-ipados-shell.md) | Session 2 checklist — iPad regular-width split shell, sidebar actions, shared viewer layout-mode switching |
| Jun 21, 2026 | Spec | [2026-06-21-spec-ios-distribution-setup.md](2026-06-21-spec-ios-distribution-setup.md) | TestFlight lane scaffolded (workflow + ExportOptions); one-time App Store Connect setup checklist to activate it |
| Nov 30, 2026 | Tasks | [2026-11-30-tasks-session-03-ipad-reader-title.md](2026-11-30-tasks-session-03-ipad-reader-title.md) | Session 3 — iPad reader title and sidebar navigation |

---

## Current guidance (reviewed November 2, 2026)

The Swift + WKWebView shell is implemented, with adaptive iPad layout and
separate Dev, Beta and production identities. Use [ios/README.md](../../ios/README.md)
for setup and [the channel contract](../project-appstore/2026-10-31-spec-ios-development-channels.md)
for identity/signing boundaries. CI validates unsigned simulator builds; the June
distribution setup guide below is historical and does not activate uploads.
Apple delivery and device acceptance are tracked separately in
[project-appstore](../project-appstore/README.md).

---

## Documentation Conventions

Files in this folder follow the naming pattern:

```
YYYY-MM-DD-<type>-<detail>.md
```

**Types:**
- `brainstorm` — pre-code exploration, problem framing, framework comparisons
- `spec` — technical specification (create a new versioned file for major revisions)
- `tasks` — session-level implementation checklists (one file per working session)

**Examples:**
```
2026-02-23-brainstorm-ios.md
2026-03-01-spec-ios-v1.md                          ← future
2026-03-05-tasks-session-01-project-setup.md       ← future
```

New sessions: add a tasks file with the next session number and a short topic slug. Update the timeline table in this README.
