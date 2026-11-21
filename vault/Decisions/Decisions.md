---
type: map
status: active
updated: 2026-11-14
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
- [[0026 Apps are started in Doppelganger, written from templates and read back from code]]:
  `proposed`. New apps live outside the repo, in `../doppelganger-apps/<slug>/`, start from an Expo template, and are changed by
  templates. Screens and links are read back from the code. One app runs at a time.
- [[0027 The agent writes a screen through the Claude Code CLI]]: `proposed`. `claude -p` with the
  person's own login, file tools only, one screen per run plus any new screens it needs, which
  Doppelgänger adds to the app. Other files are put back, problems are reported, and one Undo is kept.
- [[0028 A feature's client path is read from the code, beside the server graph]]: `proposed`. The
  route finder records the code a button runs in the app (functions, state, effects, navigation,
  requests). Never stored; `graph.json` unchanged. Requests wire into the server graph.
- [[0029 A screen's logic graph is a draft that Build writes into marked blocks]]: `proposed`.
  Level 2: Button, Set state, Show state, Go to screen and Scaffold nodes with exec wires. Build
  writes two marked blocks from templates; the agent fills in scaffolds; the screen is read back.
- [[0030 A screen's description is its purpose, and a person's edit is the truth]]: `proposed`.
  Each screen has a description in `.doppelganger/screens.json`, generated when it is made and
  marked `person` once edited. Generating never replaces a person's; the agent works to it.


---

**Parent:** [[Doppelganger]]
