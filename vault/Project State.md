---
type: state
status: active
updated: 2026-10-20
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
| 1 | Stack for the Doppelgänger tool | TypeScript monorepo, so the front end, extractor and tests share one schema type |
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
- **Next:** [[Vibe code a graph editor and define the top two levels]],
  [[Explore how users build a graph]], [[Review startup interfaces for graph editors]].
- **Levels named (2026-10-20):** Level 1 = app states (screens), Level 2 = transition logic
  between them ([[0006 Level 1 is app states and Level 2 is transition logic]]).
- **Open design questions:** what fields a node carries, whether
  the user ever types natural language (Luke wants a visual editor, not a chat box), and who the
  user is.
- **Graph editor mockups** started 2026-10-20 (Luke) in the Figma file *CS329 Designs*. They are
  bare-bones: the to-do screen beside a graph for saving a new to-do. **Decode does not read the toy
  app code** ([[0005 Decode work does not read the toy app code]]).

## Blocked

- The Doppelgänger tool's own code (schema, encode, decode) is blocked on open decisions 1 and 3.

---

**Parent:** [[Doppelganger]]
