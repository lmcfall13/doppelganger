---
type: state
status: active
updated: 2026-12-01
---

# Project State

**What is true right now.** Overwrite your section when it changes. Do not append. History goes in
[[Log]] and reasons go in [[Decisions]].

## This week: 2026-W47 (week of Nov 16)

**Goal:** work on more than the to-do app. Luke's PR #8 (Build) was reviewed on 2026-11-20,
merged into `Jerry` and reworked there to the agreed story ([[Projects and Build Spec]]). Not yet
in `main`.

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
6. **The agent panel works:** Claude Code in the open project's folder, with the doppelganger skill
   and two MCP servers, no shell, and citations in its replies that light up the graph ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]],
   [[0035 Build's tools are a second MCP server]]).
7. **Projects are folders in `projects/`,** one open at a time, all with the to-do app's layout. The
   page opens on the list; a switcher changes project
   ([[0031 Projects are folders in projects, one open at a time, with the same layout]]). Every
   project's knowledge is in the one database, under its id
   ([[0032 One database holds every project's knowledge, keyed by project]]).
8. **Build designs screens; only the agent writes code.** Drawing proposes; the code decides what is
   built. Building a proposed screen hands it to the agent panel
   ([[0033 Build designs proposed screens, and only the agent writes code]]). With no feature for
   the work, the agent chooses what the graph shows with a scope
   ([[0034 The agent chooses what the graph shows with a scope]]).

**Final report and presentation: Tue Dec 1.**

## Open decisions

Each one becomes a note in [[Decisions]] once it is made.

| # | Decision | Proposed |
|---|---|---|
| 1 | Stack for the Doppelgänger tool | **Decided:** TypeScript only, ts-morph, in `doppelganger_util/` ([[0012 The tool is TypeScript-only, built on ts-morph]]) |
| 2 | Stack for the target apps | **Toy app decided:** React Native + Node ([[0002 Toy app stack is React Native and Node]]). **Open:** whether the ten eval tasks use the same stack |
| 3 | The graph's file format, and how it is shown to the agent | **File decided:** each project's `.doppelganger/graph.json` ([[0013 The graph file is the source of truth, served and watched on port 4000]]). **Built:** the agent reaches the graph, features and tests through an MCP server and a skill ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]) |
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

### Projects and Build

- **Built, proposed (Luke, 2026-11-26):** three agents and design briefs
  ([[0040 Each part of Doppelganger has its own agent, and design hands off to build with a brief]]):
  - The Build tab is now **Design** (labels only; code names stay).
  - Three setups of the one agent (`server/src/agent/roles.ts`), each with its own plugin of skills,
    the files it may change (enforced in `canUseTool`) and its own conversations (schema v7):
    Design (`design-plugin`: `frontend-design`, `mobile-design`; `mobile/` and `shared/` only),
    Build (Jerry's `doppelganger` skill; the whole app) and Test (`test-plugin`: `contract-tests`;
    test files only).
  - The Design tab's panel is the Design agent; the Workstation's switches between Build and Test.
    Drawn screens, links and annotations go to the Design agent.
  - Design briefs: drafted by the Design agent (`draft_brief`), handed off from **Briefs** on the
    Design tab, built by the Build agent, checked by the Test agent. The contract is worked out
    from `fake.ts` and the graph's handlers.
  - Not tried yet with a real agent run.
- **Built (Luke, 2026-11-26):** the tests read a frozen copy of the to-do app
  (`doppelganger_util/extractor/test/fixtures/todo-app`), so the live app can be designed in. The
  live app has friends and profiles on the phone; its server has `GET /friends` only, and four
  routes are still fakes, waiting for a design brief.
- **PR #8** (Luke's Build tab) was reviewed on 2026-11-20 and merged into `Jerry` (`4c479e9`). The
  parts the review turned down were taken out, and the rest reworked on `Jerry`
  ([[0031 Projects are folders in projects, one open at a time, with the same layout]] to
  [[0035 Build's tools are a second MCP server]], which replace Luke's 0026 to 0030). PR #8 itself
  is still open on GitHub; pushing `Jerry` to `main` will show it as merged.
- **Built** on `Jerry` (2026-11-20):
  - projects in `projects/`, New project from `doppelganger_util/templates/project`, and the
    switcher
  - schema version 2, with a project in every key
  - Build on proposed, built and gone screens, read from the navigator
  - the hand-off to the agent panel
  - scopes
  - `@doppelganger/mcp-build`
  - Build marks no screen as opening first, and a screen with no recorded links says so (`250f649`)
  - Build's links are records only, never read from the code; schema version 3 dropped the ones
    that were (`19af096`)
  - the test list is a live stream, so a new test shows in the Workstation without a refresh
- **Checked:**
  - `npm run dg:test` and `npm run todo:test` pass, and the typechecks are clean.
  - On a copy at port 4100: a new project (Counter) was made, started and typechecked, and its T001
    passed. Build showed its Home as built and a drawn Stats as proposed, with no file written.
    Double-clicking Stats sent the hand-off; double-clicking Home opened the Workstation. The to-do
    app showed Login, Todos and Stats. A scope opened with its banner, and took a proposal.
  - One real agent run built Counter's Stats screen from Build. The agent set a scope on
    `createApp` and proposed a tap store, routes and service. After Approve it wrote them, the
    screen and the link, and Build showed both built; the code typechecked and its 3 tests passed.
    The proposal stayed `approved`, because it drew calls from the router function instead of its
    handlers; the skill now says handlers are their own nodes.
- **Built (Luke, 2026-11-24):** annotations on Build's phone: boxes, comments and drawings with a
  note, under the phone, kept in schema version 5 and handed to the agent ([[Build Agent Spec]]).
- **Proposed (Luke, 2026-11-24):** a design-only Build agent with layouts and comments as records
  ([[Build Agent Spec]], [[0036 Build has a design-only agent, and layouts and comments are records]]),
  on `Luke-build`, for Jerry and Zirui to review. Not built ([[Build the Build agent and screen layouts]]).
- **Built, proposed (Luke, 2026-11-24):** data on Build, on `Luke-build`, for Jerry and Zirui to review
  ([[0037 Build records the data each screen needs and provides]]):
  - Data items, needs and provides, and wires between screens, as records (schema v4).
    Storage isn't on Build; where the app keeps data is for the Workstation.
  - Shown in each screen's inspector under **Data**, not on the map (moved off the map the same day).
  - A Build MCP tool for every Build route, with a test that keeps it so.
  - `npm run dg:test` passes. The to-do app's login story was drawn through the tools and shows
    on Build. Not yet tried in a real agent run.
- **Built, proposed (Luke, 2026-11-25):** gates and scopes on Build's map, on `Luke-build`
  ([[0038 Build shows gates and scopes as areas]]):
  - An `app` or `server` data item can be a gate ("signed in") or a scope ("a workspace is
    chosen"), schema v6. It is set in the inspector's Data list, or with `update_data_item`.
  - The screens that need it are drawn inside a shaded area labelled with the condition. Where
    the area would take in another screen, or past two areas, they carry chips instead.
  - The hand-off says which gate or scope a screen sits in.
  - Not yet: a data lens in the bottom bar, or pattern presets.
- **Built, proposed (Luke, 2026-11-25):** build mode ([[0039 Build runs the app in build mode with fake data]]):
  - Build's phone loads the app with `?doppelganger=build`. Every screen is registered, a fake
    user is signed in, and `request()` answers from `mobile/src/api/fake.ts`.
  - It's in the project template, and in the to-do app with a fake user, Sam, and three to-dos.
    The skill and the hand-off tell the agent to keep the fakes up to date.
  - The Workstation's phone still runs against the real server.
- **Built (Luke, 2026-11-25):** Build's map has a bottom bar with **Add screen** and zoom. Add
  screen opens a dialog for the name, description and the screen it is opened from.
- **Owners:** Luke owns `doppelganger_util/mcp-build`
  ([[Wrap the Build tools as an MCP server]]). [[Show the agent's scope in the Workstation]] is in
  `review`.
- **Next:** Jerry decides when `Jerry` goes to `main`. Sharing Build screens and descriptions
  between teammates is not designed (each person's database is local).
- **Adapters, partly built** (2026-11-27): PR #9 is the plan after Jerry's review: 10 types
  ([[Adapters]]), the lab1 and TripN evidence ([[Adapter Trial lab1-todoApp]]), the Import plan
  ([[Import Spec]]) and the draft [[0041 Each project gets its own adapters, and Doppelganger reads only their output]].
  Branch `urja-adapter-runner` (no PR yet) builds the runner, the contracts, six stock adapters and the
  agent's `list_adapters` and `run_adapter`; the workspace reads the graph, interactions, table use, tests
  and screens only through them, and the to-do app opens that way with the same graph. Also built there: the
  import core (clone, out of git, `log_change`, the log check, the agent's write guard). Also built: `propose_adaptation`, one Approve, and the install step. The app runner now
  starts a project from its Run adapter. The tests now run through a stock Test results adapter (contract with per-step
  data), and any project's Jest or Vitest through `stock:test-results-runner` (lab1: 430 Jest tests, 10 not
  testing the app; 43 Vitest tests, 35 with stand-ins). Also built: the before and after test check and the accuracy table
  (API calls). The SQLite Database adapters (schema from `.sql` migrations, rows from a file) exist. The Import page (a tab) shows all this.
  Not built or not tried: the database viewer going through the adapters; the page in a browser; the model agent
  on a real import (the whole chain has been run on lab1-todoApp with scripted steps in its place). Merge note: `Luke-build`
  also rewrites `workspace.ts` (agent chats, screen options); the conflict is mechanical, and the screens
  service there needs `read: adapters.screens` where it reads the navigator. The types, where adapters live and the Jest hook
  are still Urja's proposals for Jerry to confirm.
- **Adapters, reworked and tried on a real app** (Jerry, 2026-12-01; branch `Jerry-adaptation-test` from
  `urja-adapter-runner`, local only, no PR): every project has its own adapter scripts in
  `.doppelganger/adapters/`, listed in `adapters.json`, and there are no stock adapters. The scripts call a kit
  (`adapters/src/kit`). Routes come from the Routes adapter, each project installs in its own folder, and keys are
  given by name ([[0041 Each project gets its own adapters, and Doppelganger reads only their output]], [[Adapters]],
  [[Import Spec]]). **Tried on Mirador,** a bar point-of-sale with 56 routes, 17 tables and 184 tests: all ten
  adapters work, the graph, routes, table use and schema match the code, and the Workstation was used by hand
  ([[Adapter Trial Mirador]]). **The Build agent** has `table_use` and `list_routes` and a "Fixing a bug" section in
  its skill. **Bug fix trials** against plain Claude Code on bugs planted in Mirador: In the final sweep, with everything frozen, 12 bugs were each run once: Doppelgänger's agent fixed all 12 and raw Claude Code fixed 7 (five wins, seven draws, no losses). The 23 trials before it, while the tools and the protocol were still changing, gave 5 wins, 17 draws and 1 loss.
  ([[Bug Fix Trials Mirador]]). Every suite passes on Windows. Not in `main`.
- **Not in this lane:** importing an existing app. It is onboarding, needs adapters, and is not
  built ([[Projects and Build Spec]]). Imported apps would go in `projects/<slug>/`, beside the
  to-do app.

### Process graph
- **Built** (2026-10-24): the extractor ([[Build the process graph extractor]]) and the Stack
  Overview ([[Build the Stack Overview]]), both in `review`. The toy server's graph, since passwords
  were added: 34 processes, 30 `calls`, 4 `next`, 0 unresolved ([[Graph and Feature Spec]]).

### Toy app (the mini-app)
- **Built** (2026-10-11) in `projects/todo-app/`, with a SQLite store since 2026-10-24
  ([[0011 The toy app stores data in SQLite]]). [[Build the toy app]] and
  [[Add a SQLite store to the toy app]] are in `review`.
- **Four tests:** T001 (login is safe from SQL injection), T002 (rejects an empty title), T003
  (login needs the right password) and T004 (an old database gets a password column). More are
  added one at a time.
- **Passwords** were added to login (edits from 2026-11-15, committed on 2026-11-20 as `73857bd`).
  The token still never expires ([[Toy App Spec]], [[Test the two authentication holes]]).

### Evaluation
- [[Set up encode and decode evals]] is still open. Decode is deferred, so the encode side comes
  first. The `Tim-evals` branch holds decision 0015 and is not merged.

### Deferred
- **Decode, and client code as graph nodes** ([[0010 Backend first, frontend and decode deferred]]).
  Screens are now designed on Build ([[0033 Build designs proposed screens, and only the agent writes code]]);
  client code is still not in the process graph.
  The Figma mockups in *CS329 Designs* are kept as reference. [[Explore how users build a graph]]
  and [[Review startup interfaces for graph editors]] are parked.

## Blocked

Nothing.

---

**Parent:** [[Doppelganger]]
