---
type: decision
status: proposed
updated: 2026-11-17
decided-by: luke
---

# 0026 Apps are started in Doppelganger, written from templates and read back from code

## Context

The final project is building apps with the graph, not only reading an existing codebase. Until
now Doppelgänger could only open the to-do app, and building from the graph (decode) was deferred
([[0010 Backend first, frontend and decode deferred]]). Urja's Composer showed the start screen,
but its build step was an animation over the to-do app, and
[[0016 Workstation is a self-contained tab over the live graph]] dropped it until its function was
clear. Starting a new app is that function.

## Decision

- **A new app is a folder outside the repo**, in `../doppelganger-apps/<slug>/` beside it, or
  wherever `DG_APPS_DIR` points (`appsDir` in `doppelganger_util/extractor/src/config.ts`). Luke,
  2026-11-17: apps people make in Doppelgänger should never land in the team's repo. It starts
  from `doppelganger_util/templates/expo-app/`: an Expo client with React Navigation and no server
  ([[0002 Toy app stack is React Native and Node]]).
- **The apps folder is an npm workspace of its own,** with its own `node_modules`, so Expo, Babel
  and TypeScript find an app's packages the usual way. Before a built app first starts,
  Doppelgänger runs `npm install --prefer-offline` there: the first app installs Expo and React
  Native (mostly from npm's cache, filled by the repo's own install), and each later one is only
  linked in. Until 2026-11-17 apps were under `apps/<slug>/` in the repo, as a workspace of the
  repo itself.
- **The code is the only record of what the app contains.** Doppelgänger writes ordinary code and
  reads the app back from it (`doppelganger_util/extractor/src/screens.ts`), the same way as
  [[0018 Routes and tables are read from the code, never stored]]:
  - A **screen** is an entry in `src/screens/index.ts`. The first entry opens first.
  - A **link** is a `navigation.navigate('Name')` call in a screen's file.
- **Code is written from templates, not by an agent, for now**
  (`doppelganger_util/server/src/builtApps.ts`). Adding a screen writes its file and its registry
  entry. Drawing a link writes a button above the marker comment the screen template leaves. If a
  hand edit removed that comment, Doppelgänger refuses and says so instead of guessing where the
  button goes.
- **One app runs at a time**, on the client port 8081, so the page's phone at `/app/` always shows
  the open app (`doppelganger_util/server/src/appRunner.ts`). Opening another app stops this one
  first. `DG_APP=<slug>` opens a built app at start instead of the to-do app.
- **The Workstation reads whichever app is open** (`doppelganger_util/server/src/workspace.ts`).
  Opening an app rebuilds its graph, features and explanations, tests, database and agent chat,
  and the page's live feed, the API and the MCP tools switch to them. The to-do app keeps its
  files in `doppelganger_util/`
  ([[0013 The graph file is the source of truth, served and watched on port 4000]],
  [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]). A built app keeps its `graph.json` and its own SQLite store
  (`doppelganger.sqlite`, git-ignored) in its own `.doppelganger/` folder, so they travel with it.
- **The page opens on the Composer** ("New app"): describe the app, confirm its name and first
  screens, then build. Apps built here get a **Build** tab: the phone, and a graph of screens and
  links (level 1, app states). The Stack Overview is shown only for the to-do app, the one app
  with a server graph.

## Alternatives considered

- **An agent writes each screen now.** Not taken yet. The agent connects through the MCP task
  ([[Connect the agent through an MCP and a skill]]). The plan step (name and first screens) is
  where an agent can fill in a proposal from the description later.
- **Store the screens and links in a JSON file beside the app.** Not taken. It would drift from the
  code the moment someone edits a screen by hand.
- **Apps outside the repo.** Not taken. Each app would need its own `npm install`.
- **Start the app with an Express server and shared types.** Not taken. The first screens need
  neither, and a server can be added when a screen needs data.

## Consequences

- Decode is no longer fully deferred: level 1 (screens) can be built from the graph. Level 2, the
  logic between two screens, is still undesigned.
- A built app has no server, and the graph holds only server code (0010). So in its Workstation,
  Inspect finds its buttons as features, but every feature says it doesn't reach the server. Client
  code as graph nodes is what would show the code behind a button.
- Screen positions on the graph are computed each time and not saved.
- Revisit if the template's marker comment proves too fragile once agents and people both edit
  screens.

---

**Parent:** [[Decisions]]
