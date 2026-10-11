---
type: state
status: active
updated: 2026-10-11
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

Each area keeps its own section so edits do not collide. Who owns what is not settled yet. The
proposal's split is not authoritative.

### Graph and agent (back end)
- Repo and vault initialized on 2026-10-10.
- **Toy app built** (2026-10-11) in `examples/todo-app/`, with 8 tests passing. [[Build the toy app]] is in `review`.
- **Next: build the first graph from the toy app's code** (encode v0). The approach is being
  brainstormed in [[Encoder Spec]], and its five decisions are listed there.

### Interface
- Nothing recorded yet.

### Evaluation
- Nothing recorded yet.

## Blocked

- The Doppelgänger tool's own code (schema, encode, decode) is blocked on open decisions 1 and 3.

---

**Parent:** [[Doppelganger]]
