---
type: decision
status: proposed
updated: 2026-11-15
decided-by: luke
---

# 0030 A screen's description is its purpose, and a person's edit is the truth

## Context

A screen's code says what it shows, not what it is for. When an agent rewrites a screen, or a
person changes it months later, the intended use is what has to survive. Luke, 2026-11-15:
preserving a screen's intended use is very important, a new screen's description should be
generated, and a person's edit should be marked as truth.

## Decision

- **Every screen of a built app has a description: what a person uses it for.** It is kept in the
  app's `.doppelganger/screens.json`, keyed by route name, beside the logic drafts. Doppelgänger
  stores only what the code cannot say. Not yet in the app's SQLite store, which
  [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]] made the home for that knowledge: moving it there is open. Every screen list the server sends carries it (`ScreenInfo` in
  `doppelganger_util/server/src/builtApps.ts`).
- **A description records where it came from.**
  - `generated`: the agent wrote it when the screen was made, as a best guess.
  - `person`: someone wrote or edited it, and it is the truth.
  - `generating` and `none` are shown while one is being written and when there is none.
- **A new screen's description is generated in the background**, one at a time. The agent answers
  in words only, with no tools, from the app's description, the other screens and the screen's
  code so far.
- **Generating never replaces a person's description.** It refuses unless asked with `force`, and
  the inspector asks to confirm first. A description someone saves while the agent is still
  writing wins.
- **The agent works to it.** When the agent writes a screen
  ([[0027 The agent writes a screen through the Claude Code CLI]]), a person's description is given
  as the requirement it must not work against. A generated one is given as a best guess.
- **The name is editable too.** Renaming changes the title in `src/screens/index.ts` and, while it
  still reads the old title, the screen's heading. The route name stays, so links and the
  description stay with the screen.

## Alternatives considered

- **The description as a field in `src/screens/index.ts`.** Not taken. It would make every edit a
  code change that reloads the app, and the agent could rewrite it with the code.
- **Regenerating descriptions whenever the code changes.** Not taken. The point is that intent
  outlives the code; a person decides when it changes.

## Consequences

- Each new screen costs one short agent call. With no agent, descriptions are written by hand.
- Descriptions are not yet shown in the Workstation, nor checked against what the code does.

---

**Parent:** [[Decisions]]
