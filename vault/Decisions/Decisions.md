---
type: map
status: active
updated: 2026-11-24
---

# Decisions

**One file per choice someone could reasonably undo.** This is how an agent learns that something
was deliberate before it "fixes" it. Make one from `Templates/Decision Template.md`, number it,
and add it to the list below in the same edit.

`status` is `proposed` or `accepted`. **When a decision stops being true, delete it.** The decision
that replaces it says what it replaced. Git history keeps the old text. Numbers are never reused,
so a gap in the list is a deleted decision. 0015 is in use on the `Tim-evals` branch, which is not
merged. 0019 (features stored in `features.json`) was replaced by 0024.

## Decisions

- [[0001 Team vault lives in the repo]]: `proposed`. The team's notes and task board are an
  Obsidian vault in `vault/`, with one file per task.
- [[0002 Toy app stack is React Native and Node]]: `accepted`. The toy app is a React Native
  client and a Node.js server.
- [[0003 Toy app setup]]: `accepted`. Expo with a web target, React Navigation (not Expo
  Router), Express, a `Store` interface, TypeScript, and code before graph.
- [[0008 Graph schema v0]]: `accepted`. One node kind (`process`), two edge kinds (`calls`,
  `next`). Containers are attributes. Collapse levels are repository → package → directory →
  owner → process, and `file` is an attribute.
- [[0009 Features are what a person does, plus the code it reaches]]: `accepted`. Features, data
  and the graph are separate layers. A feature is something a person does to an object. Its graph
  mapping is computed from the routes its triggers reach. Paths are recorded, not annotated.
  Replaces "features are an entry plus its reachable set".
- [[0010 Backend first, frontend and decode deferred]]: `accepted`. The graph holds server code
  only. The client is read for features but not graphed. Decode is deferred. Replaces the
  encode/decode split (0004) and decode's levels (0005–0007), which were deleted.
- [[0011 The toy app stores data in SQLite]]: `accepted`. `node:sqlite` behind the existing
  `Store` interface, inside the server package, with literal SQL. Stub auth's two holes are kept on
  purpose.
- [[0012 The tool is TypeScript-only, built on ts-morph]]: `accepted`. The extractor reads
  TypeScript: the server for the graph, the client for interactions and routes, and the tests for
  their headers.
- [[0013 The graph file is the source of truth, served and watched on port 4000]]: `accepted`.
  `graph.json` is the graph's truth, and what the code doesn't say is in Doppelgänger's database
  (0024). Port 4000 serves the page, the API and the app.
- [[0014 Stack Overview is a collapsible React Flow page]]: `accepted`. React Flow and ELK,
  collapsing by the levels in 0008, colored by role. The second tab.
- [[0016 Workstation is a self-contained tab over the live graph]]: `accepted`. The first tab: the
  real app, a feature opened by inspecting it, its card, subgraph, tests and tables. Replaces the
  first version's mock backend, Composer and hardcoded tests.
- [[0017 Features are keyed by the function an interaction runs]]: `accepted`. Interactions are
  `on…` events on built-in elements. Those that run the same named function are one feature.
- [[0018 Routes and tables are read from the code, never stored]]: `accepted`. The route finder
  follows a handler to `request(…)` calls. Chosen over watching requests. Tables come from literal
  SQL.
- [[0020 The mini-app owns its tests, written as headers of data]]: `accepted`. Numbered
  integration and unit tests with headers of data, run on demand by number, results never stored.
- [[0021 Test steps record which functions ran, and Replay shows only those]]: `accepted`. V8
  coverage around each step, mapped to graph nodes. Replay draws only what ran.
- [[0022 The app is served on the page's port so it can be inspected]]: `accepted`. The app under
  `/app/` on port 4000, inspected through React's development record with Alt held.
- [[0023 Features are explained by stage and part, with a project glossary]]: `accepted`. The agent
  explains a feature by setting each function's stage and part from a per-project glossary, and by
  naming selections such as outcomes. Drawn at three zooms: Story, Parts and Code.
- [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]: `accepted`. Features, the glossary, annotations, selections and proposals in
  `doppelganger_util/doppelganger.sqlite`, local and git-ignored. `features.json` is a read-only
  seed. Annotations follow the code by fingerprint. Replaces 0019.
- [[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]: `accepted`. The agent panel runs Claude Code in the app's folder, with
  the doppelganger skill and the `@doppelganger/mcp` server over the API. No shell; chat history is
  Claude Code's own sessions; citations are `dg:cite` links. Intentions are not modes.
- [[0031 Projects are folders in projects, one open at a time, with the same layout]]: `accepted`.
  Every project is a folder in `projects/` in the repo, with the to-do app's layout (mobile,
  server, shared). New project copies `templates/project`. One open at a time, on the same ports;
  a switcher changes project. Replaces 0026.
- [[0032 One database holds every project's knowledge, keyed by project]]: `accepted`. Schema
  version 2: a `project` table and a `project_id` in every key, plus `screen`, `screen_link` and
  `scope`. Version 1 rows became `todo-app`. Amends 0024.
- [[0033 Build designs proposed screens, and only the agent writes code]]: `accepted`. Drawing on
  Build proposes; the code decides what is built or gone. Building hands the work to the
  Workstation's agent, which proposes before it writes. A person's screen description is the
  truth. Replaces 0027, 0028, 0029 and 0030.
- [[0034 The agent chooses what the graph shows with a scope]]: `accepted`. With no feature for
  the work, `set_scope` picks the nodes to show (or none). Proposals go over a feature or a scope.
- [[0035 Build's tools are a second MCP server]]: `accepted`. `@doppelganger/mcp-build`, attached
  to the agent panel beside `@doppelganger/mcp`, owned by Luke. Amends 0025.
- [[0036 Build has a design-only agent, and layouts and comments are records]]: `proposed`. A
  second setup of the one agent, with design skills and Build's design tools, that never writes
  code. A proposed screen gets a layout of elements; comments are pinned to elements.
- [[0037 Build records the data each screen needs and provides]]: `proposed`. Data items, what
  each screen needs and provides, and wires between screens, as records (schema v4).
  Shown in each screen's inspector, not on the map; anything a person records, the agent can
  record through `mcp-build`.
- [[0038 Build shows gates and scopes as areas]]: `proposed`. An `app` or `server` data item can
  be a gate ("signed in") or a scope ("a workspace is chosen"), schema v6. The screens that need it
  are drawn inside a shaded area on the map, or carry chips where an area wouldn't be honest.
- [[0039 Build runs the app in build mode with fake data]]: `proposed`. Build's phone loads the app
  with `?doppelganger=build`: every screen is registered, a fake user is signed in, and `request()`
  answers from `mobile/src/api/fake.ts`. The Workstation keeps the real server.
- [[0040 Each part of Doppelganger has its own agent, and design hands off to build with a brief]]:
  `proposed`. The Build tab becomes Design. Three setups of the one agent: Design (frontend only,
  on fakes), Build (Jerry's skill, after Approve) and Test. Design hands off with a brief whose
  contract is the fake routes no server route answers yet. Amends 0033; replaces part of 0036.
- [[0041 Each project gets its own adapters, and Doppelganger reads only their output]]:
  `proposed`. Each project gets its own adapters and Doppelgänger reads only their output. Rules are
  Jerry's (no guessing, no refactoring the app, one install per project, one Approve); the 10 types are
  Urja's proposal. Would amend 0031.

---

**Parent:** [[Doppelganger]]
