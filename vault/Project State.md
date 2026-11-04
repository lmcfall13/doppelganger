---
type: state
status: active
updated: 2026-11-03
---

# Project State

**What is true right now.** Overwrite your section when it changes. Do not append. History goes in
[[Log]] and reasons go in [[Decisions]].

## This week: 2026-W45 (week of Nov 2)

**Goal:** make the Workstation work on the real app, with features, tests and the subgraph all
read from the code. Then connect the agent.

1. **The feature model is settled.** A feature is something a person does to an object, keyed by
   the function it runs. Its routes, subgraph and tables are computed, never stored
   ([[0009 Features are what a person does, plus the code it reaches]],
   [[0017 Features are keyed by the function an interaction runs]],
   [[0018 Routes and tables are read from the code, never stored]]).
2. **Doppelgänger stores only what the code cannot say:** each feature's description, test numbers
   and layout, in `doppelganger_util/features.json` ([[0019 Features are stored in features.json]]).
3. **Tests belong to the mini-app,** numbered and written as headers of data. Doppelgänger runs them
   on demand and never stores results
   ([[0020 The mini-app owns its tests, written as headers of data]]).
4. **The Workstation is built on the real app** and is the page's first tab: inspect an object, open
   its feature, edit its description, see its subgraph, run its tests and replay what each step ran
   ([[0016 Workstation is a self-contained tab over the live graph]],
   [[0021 Test steps record which functions ran, and Replay shows only those]],
   [[0022 The app is served on the page's port so it can be inspected]]).

**Final report and presentation: Tue Dec 1.**

## Open decisions

Each one becomes a note in [[Decisions]] once it is made.

| # | Decision | Proposed |
|---|---|---|
| 1 | Stack for the Doppelgänger tool | **Decided:** TypeScript only, ts-morph, in `doppelganger_util/` ([[0012 The tool is TypeScript-only, built on ts-morph]]) |
| 2 | Stack for the target apps | **Toy app decided:** React Native + Node ([[0002 Toy app stack is React Native and Node]]). **Open:** whether the ten eval tasks use the same stack |
| 3 | The graph's file format, and how it is shown to the agent | **File decided:** `doppelganger_util/graph.json` ([[0013 The graph file is the source of truth, served and watched on port 4000]]). **Planned:** the agent reaches the graph, features and tests through an MCP server and a skill ([[Connect the agent through an MCP and a skill]]) |
| 4 | The feature format | **Decided:** [[0009 Features are what a person does, plus the code it reaches]], [[0017 Features are keyed by the function an interaction runs]], [[0019 Features are stored in features.json]], [[0020 The mini-app owns its tests, written as headers of data]]. **Open:** constraints ([[Add constraints]]) |
| 5 | The team's work split for the new plan | Open. The encode/decode pairs no longer apply |
| 6 | Where the repo is hosted, and who owns it | **Decided:** `lmcfall13/doppelganger`. **Open:** confirm every teammate can push |
| 7 | Tasks in this vault or in GitHub Issues, and does everyone use Obsidian | This vault ([[0001 Team vault lives in the repo]], still `proposed`) |
| 8 | When `Jerry` merges into `main` | Held until Jerry says so |

## In flight

### Workstation and features
- **Built** (2026-11-02 and 2026-11-03) on branch `Jerry`, which is local and not pushed. It
  includes Urja's first Workstation (PR #4), merged in and then reworked.
  `doppelganger_util/README.md` says how to run it (`npm run dg`) and lists the API.
- **Checked:** `npm run dg:test` and `npm run todo:test` pass, the typechecks are clean, and the
  whole flow was tried by hand in Edge.
- **PR #4** (`Urja` into `main`) is open and reviewed. Urja is holding off until this work lands.
  [[Build the Workstation tab]] and [[Define the feature annotation format]] are in `review`.
- **Next:** [[Connect the agent through an MCP and a skill]], then [[Add constraints]] and
  [[Add end-to-end tests that press buttons]]. Front-end polish waits
  ([[Polish the Workstation front end]]).

### Process graph
- **Built** (2026-10-24): the extractor ([[Build the process graph extractor]]) and the Stack
  Overview ([[Build the Stack Overview]]), both in `review`. The toy server's graph is unchanged:
  29 processes, 24 `calls`, 4 `next`, 0 unresolved ([[Graph and Feature Spec]]).

### Toy app (the mini-app)
- **Built** (2026-10-11) in `examples/todo-app/`, with a SQLite store since 2026-10-24
  ([[0011 The toy app stores data in SQLite]]). [[Build the toy app]] and
  [[Add a SQLite store to the toy app]] are in `review`.
- **Two tests:** T001 (login is safe from SQL injection) and T002 (rejects an empty title). More are
  added one at a time.
- **Two known holes in stub auth:** no password, and a token that never expires
  ([[Toy App Spec]], [[Test the two authentication holes]]).

### Evaluation
- [[Set up encode and decode evals]] is still open. Decode is deferred, so the encode side comes
  first. The `Tim-evals` branch holds decision 0015 and is not merged.

### Deferred
- **Decode, and client code as graph nodes** ([[0010 Backend first, frontend and decode deferred]]).
  The Figma mockups in *CS329 Designs* are kept as reference. [[Explore how users build a graph]]
  and [[Review startup interfaces for graph editors]] are parked.
- **The Composer** (Urja's start screen) is held off until its function is clear.

## Blocked

Nothing.

---

**Parent:** [[Doppelganger]]
