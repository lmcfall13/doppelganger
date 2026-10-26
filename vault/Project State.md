---
type: state
status: active
updated: 2026-10-26
---

# Project State

**What is true right now.** Overwrite your section when it changes. Do not append. History goes in
[[Log]] and reasons go in [[Decisions]].

## This week: 2026-W42 (week of Oct 11)

**Goal, set at the group meeting:**

1. Build a small, bare-bones **toy web app**. It is the codebase the first graph is built
   *from*. It is not the Doppelgänger interface.
2. Build v0 of the graph from it, and experiment with how we **encode** (code → graph) and
   **decode** (graph → code) it. See [[Glossary]].

## Open decisions

These block the code skeleton. Each one becomes a note in [[Decisions]] once it is made.

| # | Decision | Proposed |
|---|---|---|
| 1 | Stack for the Doppelgänger tool | **Editor decided:** Electron + React + React Flow, in TypeScript ([[0008 Graph editor is Electron React and React Flow]]). **Open:** whether encode uses TypeScript too, so everything can share one schema type |
| 2 | Stack for the target apps | **Toy app decided:** React Native + Node ([[0002 Toy app stack is React Native and Node]]). **Open:** whether the ten eval tasks use the same stack, plus the details in [[Toy App Spec]] |
| 3 | Graph granularity in v0 (**next up**) | Repository → file → function/component. No statements yet |
| 4 | Where the repo is hosted, and who owns it | **Decided:** `lmcfall13/doppelganger` (private). **Open:** adding teammates as collaborators |
| 5 | Does everyone use Obsidian? | If not, the board degrades to plain markdown, which is still usable |
| 6 | Tasks in this vault or in GitHub Issues | This vault ([[0001 Team vault lives in the repo]]) |
| 7 | Which AI tools teammates use | Decides whether `AGENTS.md` and `CLAUDE.md` are enough |

## In flight

**Since [[Meeting 2026-10-14]] the work is split into two pairs**
([[0004 Work splits into encode and decode pairs]]). Both target the **top two abstraction levels**
first, using the toy app as the shared baseline. **Full-team check-in: Tue Oct 20, after class.**
**Checkpoint presentation: Tue Oct 27** (outline on Canvas).

### Encode: code → graph (Tim, Jerry)
- **Toy app built** (2026-10-11) in `examples/todo-app/`, with 8 tests passing. [[Build the toy app]] is in `review`.
- **Next:** [[Build encode v0 for agents and users]] and [[Set up encode and decode evals]].
  [[Encoder Spec]] is Luke's earlier brainstorm, with five open decisions. It is a starting point.

### Decode: graph → code (Luke, Urja)
- **Graph editor v2 runs** (2026-10-26) in `packages/editor`: `npm run editor` from the repo root
  opens the Electron app ([[0008 Graph editor is Electron React and React Flow]]). The graph is
  split into stacked **App, Server and Database** lanes that reshape to wrap their nodes, screens sit on the graph, and clicking a
  screen element traces its flow
  ([[0009 The graph is split into App Server and Database sections]]). **Every logic node comes
  from a catalog** with fixed pins, settings shown as badges (POST, insert, 201) and a color per
  family. A palette places them, and a Node library view shows them all
  ([[0010 Nodes come from a catalog with fixed pins]]).
- **Not built yet:** any agent call (no node has code under it), the mode doing more than
  relabeling scaffolds, and offering catalog nodes when a wire is dropped.
- **Levels named (2026-10-20):** Level 1 = app states (screens), Level 2 = transition logic
  between them ([[0006 Level 1 is app states and Level 2 is transition logic]]).
- **Next:** design the catalog's nodes one at a time, then
  [[Explore how users build a graph]] and [[Review startup interfaces for graph editors]].
- **Open design questions:** the palette, which nodes the catalog needs next, whether the user
  ever types natural language beyond a node's intent line, and who the user is. The Figma file
  *CS329 Designs* is a mockup, not the spec. **Decode does not read the toy app code**
  ([[0005 Decode work does not read the toy app code]]).

## Blocked

- The shared schema (`packages/schema`) and encode are blocked on open decision 3. The editor keeps
  its own schema until then.

---

**Parent:** [[Doppelganger]]
