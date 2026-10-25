---
type: state
status: active
updated: 2026-10-24
---

# Project State

**What is true right now.** Overwrite your section when it changes. Do not append. History goes in
[[Log]] and reasons go in [[Decisions]].

## This week: 2026-W43 (week of Oct 18)

**Goal:** fix the shared schema and the feature model on the backend, then build them.

1. **The plan was reset on 2026-10-24.** The backend comes first, and the frontend and decode are
   deferred ([[0010 Backend first, frontend and decode deferred]]).
2. **The schema is fixed:** processes and `invokes` edges, with containers as attributes
   ([[0008 Graph schema v0]]).
3. **The feature model is fixed:** an entry plus its reachable set, with data as a separate layer
   ([[0009 Features are an entry plus its reachable set]]).
4. Everything is written up in [[Graph and Feature Spec]], including the exact graph the extractor
   must produce for the toy server.

**Checkpoint presentation: Tue Oct 27** (outline on Canvas).

## Open decisions

Each one becomes a note in [[Decisions]] once it is made.

| # | Decision | Proposed |
|---|---|---|
| 1 | Stack for the Doppelgänger tool | TypeScript and ts-morph (the TypeScript compiler API), in the same npm workspace |
| 2 | Stack for the target apps | **Toy app decided:** React Native + Node ([[0002 Toy app stack is React Native and Node]]). **Open:** whether the ten eval tasks use the same stack |
| 3 | The graph's file format, and how it is shown to the agent | Open |
| 4 | The feature format: description owner, the test-to-constraint tag, the path annotation format | Open. See [[Graph and Feature Spec]] |
| 5 | The team's work split for the new plan | Open. The encode/decode pairs no longer apply |
| 6 | Where the repo is hosted, and who owns it | **Decided:** `lmcfall13/doppelganger`. **Open:** confirm every teammate can push |
| 7 | Tasks in this vault or in GitHub Issues, and does everyone use Obsidian | This vault ([[0001 Team vault lives in the repo]], still `proposed`) |

## In flight

### Process graph and features (backend)
- **Next:** [[Build the process graph extractor]], [[Define the feature annotation format]].
- `code-to-graph/structure_graph.py` (folders, files and `contains` edges only) is superseded by
  [[0008 Graph schema v0]]. It is deleted when the new extractor lands.

### Toy app
- **Built** (2026-10-11) in `examples/todo-app/`. [[Build the toy app]] is in `review`.
- **SQLite store built** (2026-10-24): two tables (`users`, `todos`), and the login token is the
  user id ([[0011 The toy app stores data in SQLite]]). 9 tests pass, including a restart test.
  [[Add a SQLite store to the toy app]] is in `review`.

### Evaluation
- [[Set up encode and decode evals]] is still open. Decode is deferred, so the encode side comes
  first.

### Deferred
- **Frontend and decode** ([[0010 Backend first, frontend and decode deferred]]). The Figma
  mockups in *CS329 Designs* are kept as reference. [[Explore how users build a graph]] and
  [[Review startup interfaces for graph editors]] are parked until the frontend comes back.

## Blocked

- [[Build the process graph extractor]] needs open decision 1 (the tool's stack) to be confirmed.

---

**Parent:** [[Doppelganger]]
