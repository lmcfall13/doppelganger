---
type: state
status: active
updated: 2026-10-28
---

# Project State

**What is true right now.** Overwrite your section when it changes. Do not append. History goes in
[[Log]] and reasons go in [[Decisions]].

## This week: 2026-W43 (week of Oct 18)

**Goal:** fix the shared schema and the feature model on the backend, then build them.

1. **The plan was reset on 2026-10-24.** The backend comes first, and the frontend and decode are
   deferred ([[0010 Backend first, frontend and decode deferred]]).
2. **The schema is fixed:** processes, with `calls` and `next` edges and containers as attributes
   ([[0008 Graph schema v0]]).
3. **The feature model is fixed:** an entry plus its reachable set, with data as a separate layer
   ([[0009 Features are an entry plus its reachable set]]).
4. **The process graph is built and shown.** The extractor writes `doppelganger_util/graph.json`
   for the toy server (29 processes, 24 `calls`, 4 `next`, 0 unresolved, exactly as the
   [[Graph and Feature Spec]] expects). The Stack Overview shows it live on
   `http://localhost:4000` (`npm run dg`).

**Checkpoint presentation: Tue Oct 27** (outline on Canvas).

## Open decisions

Each one becomes a note in [[Decisions]] once it is made.

| # | Decision | Proposed |
|---|---|---|
| 1 | Stack for the Doppelgänger tool | **Decided:** TypeScript only, ts-morph, in `doppelganger_util/` ([[0012 The tool is TypeScript-only, built on ts-morph]]) |
| 2 | Stack for the target apps | **Toy app decided:** React Native + Node ([[0002 Toy app stack is React Native and Node]]). **Open:** whether the ten eval tasks use the same stack |
| 3 | The graph's file format, and how it is shown to the agent | **File decided:** `doppelganger_util/graph.json`, read directly by agents ([[0013 The graph file is the source of truth, served and watched on port 4000]]). **Open:** how it is put in the agent's context |
| 4 | The feature format: description owner, the test-to-constraint tag, the path annotation format | Open. See [[Graph and Feature Spec]] |
| 5 | The team's work split for the new plan | Open. The encode/decode pairs no longer apply |
| 6 | Where the repo is hosted, and who owns it | **Decided:** `lmcfall13/doppelganger`. **Open:** confirm every teammate can push |
| 7 | Tasks in this vault or in GitHub Issues, and does everyone use Obsidian | This vault ([[0001 Team vault lives in the repo]], still `proposed`) |

## In flight

### Process graph and features (backend)
- **Built** (2026-10-24): the extractor ([[Build the process graph extractor]]) and the Stack
  Overview ([[Build the Stack Overview]]), both in `review`. See `doppelganger_util/README.md`.
- **Library targets** (2026-10-26, not committed): what a library's API files export are
  entries ([[0015 Library entries are what its API files export]], `proposed`). chart.js is graphed
  locally through the gitignored `target.local.json`, and the committed target stays the toy
  server. On chart.js, 757 of 1,151 processes are in `request` and 366 are still `unreached`.
  [[Extract library entries for chart.js]] is `doing`.
- **JavaScript libraries** (2026-10-28, not committed): a target with `"js": true` also extracts
  `.js` and `.jsx` files, for grommet (`doppelganger_util/extractor/src/extract.ts`). grommet
  gives 1,049 processes, 996 calls and 3,200 unresolved, but only 1 entry: its `export *`
  re-exports resolve to the hand-written `.d.ts` files, not the `.js` code.
- **Next:** [[Define the feature annotation format]], then the Workstation tab, which is not
  designed yet.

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

Nothing.

---

**Parent:** [[Doppelganger]]
