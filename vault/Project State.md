---
type: state
status: active
updated: 2026-11-17
---

# Project State

**What is true right now.** Overwrite your section when it changes. Do not append. History goes in
[[Log]] and reasons go in [[Decisions]].

## This week: 2026-W46 (week of Nov 9)

**Goal:** design what the agent adds on top of the graph, then connect the agent. Both done on
2026-11-14, in `Jerry`, not yet in `main`.

1. **The feature model is settled.** A feature is something a person does to an object, keyed by
   the function it runs. Its routes, subgraph and tables are computed, never stored
   ([[0009 Features are what a person does, plus the code it reaches]],
   [[0017 Features are keyed by the function an interaction runs]],
   [[0018 Routes and tables are read from the code, never stored]]).
2. **Doppelgänger stores only what the code cannot say,** in a local database: each feature's
   description, test numbers and layout, the project glossary, annotations, selections and
   proposals. `features.json` is the committed seed ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]).
3. **Tests belong to the mini-app,** numbered and written as headers of data. Doppelgänger runs them
   on demand and never stores results
   ([[0020 The mini-app owns its tests, written as headers of data]]).
4. **The Workstation is built on the real app** and is the page's first tab: inspect an object, open
   its feature, edit its description, see its subgraph, run its tests and replay what each step ran
   ([[0016 Workstation is a self-contained tab over the live graph]],
   [[0021 Test steps record which functions ran, and Replay shows only those]],
   [[0022 The app is served on the page's port so it can be inspected]]).
5. **The agent's work on top of the graph has three levels:** intentions, explanations and
   operations. **Explanations are decided:** the agent sets each function's stage and part from a
   per-project glossary, and names selections such as outcomes. They are drawn at three zooms,
   Story, Parts and Code ([[0023 Features are explained by stage and part, with a project glossary]]).
   **Operations are built:** show a feature, select, propose (drawn over the graph, with Approve and
   Cancel) and cancel a proposal, as MCP tools ([[Agent Tools and Storage Spec]]). Intentions are
   not modes: every task uses the same tools.
6. **The agent panel works:** Claude Code in the app's folder, with the doppelganger skill and MCP
   server, no shell, and citations in its replies that light up the graph ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]).

**Final report and presentation: Tue Dec 1.**

## Open decisions

Each one becomes a note in [[Decisions]] once it is made.

| # | Decision | Proposed |
|---|---|---|
| 1 | Stack for the Doppelgänger tool | **Decided:** TypeScript only, ts-morph, in `doppelganger_util/` ([[0012 The tool is TypeScript-only, built on ts-morph]]) |
| 2 | Stack for the target apps | **Toy app decided:** React Native + Node ([[0002 Toy app stack is React Native and Node]]). **Open:** whether the ten eval tasks use the same stack |
| 3 | The graph's file format, and how it is shown to the agent | **File decided:** `doppelganger_util/graph.json` ([[0013 The graph file is the source of truth, served and watched on port 4000]]). **Built:** the agent reaches the graph, features and tests through an MCP server and a skill ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]) |
| 4 | The feature format | **Decided:** [[0009 Features are what a person does, plus the code it reaches]], [[0017 Features are keyed by the function an interaction runs]], [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]], [[0020 The mini-app owns its tests, written as headers of data]], and explanations in [[0023 Features are explained by stage and part, with a project glossary]]. **Open:** constraints ([[Add constraints]]) |
| 5 | The team's work split for the new plan | Open. The encode/decode pairs no longer apply |
| 6 | Where the repo is hosted, and who owns it | **Decided:** `lmcfall13/doppelganger`. **Open:** confirm every teammate can push |
| 7 | Tasks in this vault or in GitHub Issues, and does everyone use Obsidian | This vault ([[0001 Team vault lives in the repo]], still `proposed`) |
| 8 | When `Jerry` merges into `main` | **Decided:** when Jerry says so. PR #5 was merged on 2026-11-04 |
| 9 | The intention and operation levels | **Operations decided and built** ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]). **Intentions:** not modes; whether more is needed is open ([[Design the intention and operation levels]]) |

## In flight

### Workstation and features
- **Built** (2026-11-02 and 2026-11-03) and **in `main`** since PR #5 was merged on 2026-11-04. It
  includes Urja's first Workstation (PR #4), merged in and then reworked, so #4 shows as merged.
  `doppelganger_util/README.md` says how to run it (`npm run dg`) and lists the API.
- **Checked:** `npm run dg:test` and `npm run todo:test` pass, the typechecks are clean, and the
  whole flow was tried by hand in Edge.
- **Explanations and operations are built** in `Jerry` (2026-11-14), not yet in `main`: the
  database, the rules for when the code changes, the zooms, selections, the Glossary tab, proposals
  over the graph, the MCP server, the agent panel and `show_feature`
  ([[Show feature explanations in the Workstation]], [[Connect the agent through an MCP and a skill]],
  both in `review`). Decision 0023 started as Urja's PR #6, merged into `Jerry` and rewritten on
  2026-11-13.
- **Checked:** `npm run dg:test` (58 extractor, 81 server, 20 MCP, 54 page) and `npm run todo:test`
  pass, the typechecks are clean, and the whole flow, including one real agent conversation, was
  run on a copy in Edge.
- **Front-end polish:** Urja owns [[Polish the Workstation front end]] and plans to start with
  edges and wrapping labels. Her PR #7 (popup placement, empty states, feature card) has changes
  requested.
- **Next:** merge into `main` when Jerry says so, then [[Add constraints]] and
  [[Add end-to-end tests that press buttons]]. Sharing the database between teammates is not designed.

### Building apps in Doppelgänger (Luke)
- **Built** (2026-11-14) on branch `Luke-new-app`, not merged
  ([[Start a new app from scratch in Doppelganger]],
  [[0026 Apps are started in Doppelganger, written from templates and read back from code]]).
  The page opens on the Composer, which builds the app in `../doppelganger-apps/<slug>/`, outside
  the repo, from an Expo template. The Build tab
  shows the running app and its screen graph. Adding a screen or a link writes code.
- **Checked:** `npm run dg:test` passes, and the flow was tried by hand: create, link, add a screen,
  switch to the to-do app and back.
- **Agent writer** (2026-11-14): click a screen, describe it, and the Claude Code CLI rewrites that
  file ([[0027 The agent writes a screen through the Claude Code CLI]]). Tested with fakes, and one
  real run confirmed on 2026-11-14 (a habit checklist on Today, 13 seconds, worked in the phone).
- **Workstation for any app** (2026-11-14): it reads whichever app is open. A built app's buttons
  show as features, but its graph is empty because only server code is graphed (0010).
- **Client path** (2026-11-14): a feature shows the code it runs in the app, then wires its
  requests into the server graph ([[0028 A feature's client path is read from the code, beside the server graph]]).
  `graph.json` is unchanged.
- **Logic graph** (2026-11-14): prototype of building with the graph. Double-click a screen on
  Build, draw Button / Set state / Show state / Go to screen / Scaffold nodes, then Build
  ([[0029 A screen's logic graph is a draft that Build writes into marked blocks]]). Worked end to
  end on a Counter app.
- **Next:** agree 0026–0030 with the team. Then data pins, so a scaffold gets the value it should.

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
  Level 1 (screens) is now built from the graph for built apps (0026); level 2 is still deferred.
  The Figma mockups in *CS329 Designs* are kept as reference. [[Explore how users build a graph]]
  and [[Review startup interfaces for graph editors]] are parked.

## Blocked

Nothing.

---

**Parent:** [[Doppelganger]]
