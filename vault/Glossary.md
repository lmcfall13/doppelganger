---
type: note
status: active
updated: 2026-12-10
---

# Glossary

**One meaning per term.** Four people's agents will drift to four meanings unless this note
pins each term down. Add terms as they come up. To change a definition, record the reason in
[[Decisions]].

## The graph ([[0008 Graph schema v0]])

| Term | Meaning |
|---|---|
| **Shared engineering state** | The process graph, plus the features, explanations and data that point into it. Both the human and the agent read and edit it |
| **Process graph** | The graph extracted from the server's code. Its only nodes are processes and its only edges are `calls` and `next`. It never holds features or data. Written to `doppelganger_util/graph.json` |
| **Process** | The one node kind. An executable unit that request data passes through: a named function, a route handler, a middleware closure, or a store method |
| **Node** | A process. Nothing else is a node: not files, directories, types, tests, tables, interactions or features |
| **Calls** | An edge kind. A's code calls B, and B returns to A. A call through an interface goes to its one implementation |
| **Next** | An edge kind. Express hands the request from A to B because of registration order. No line of code calls B |
| **Collapse level** | One level of grouping, outermost first: repository → package → directory → owner → process. Collapsing merges the edges between groups into one edge with a count |
| **Package** | A folder with its own `package.json`, listed in the root `package.json` `workspaces`. The unit that is built and run on its own |
| **Owner** | The nearest enclosing class or function process. Module-level functions have none |
| **File** | An attribute of a process: where it is written (`file` and `lines`). Not a collapse level |
| **Role** | An attribute of a process: `handler` or `middleware` when the Routes adapter names it as a route's handler or as running before one (`before`, `global`); otherwise `implements <Interface>` or `plain`, from the Graph adapter. Shown as color |
| **Phase** | Worked out by Doppelgänger from the routes, never written by an adapter: `request` if a process is a handler or middleware, or reachable from one. Otherwise `setup` if module-level code reaches it. Otherwise `unreached` |
| **Route** | A handler's HTTP method and full path, for example `PATCH /todos/:id`. Read from the project's Routes adapter, which gives method, full path and the handler's node; the graph carries none |
| **Unresolved** | What the extractor or the route finder reports for code outside its supported patterns, instead of guessing |
| **Unreached** | A process nothing reaches: dead code, code only tests call, or code behind an unresolved call. Shown faded |
| **Encode** | Code → graph. The extractor reads source and emits the process graph |
| **Decode** | Graph → code. Deferred ([[0010 Backend first, frontend and decode deferred]]) |

## Features ([[0009 Features are what a person does, plus the code it reaches]])

| Term | Meaning |
|---|---|
| **Feature** | Something a person does to an object in the app, such as deleting a to-do. It has a description, triggers, tests, a graph mapping, and later constraints. Keyed by the function its triggers run ([[0017 Features are keyed by the function an interaction runs]]) |
| **Interaction** | One event on one built-in element in the client's code, such as the Delete button's `onPress`. Typing (`onChangeText` and the like) is not an interaction |
| **Interaction key** | `<file>#<Component>/<Element>[<name>]/<event>`, for example `mobile/src/components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress`. Data, such as a todo's title, is never part of it |
| **Feature key** | The function a feature's triggers run, as `<file>#<Owner>.<name>` (`mobile/src/screens/LoginScreen.tsx#LoginScreen.submit`). An inline handler's feature keeps the interaction key |
| **Trigger** | An interaction that runs a feature. Log in has two: the Log in button and Enter in the username field |
| **Handler** | Two senses. In the graph, the role of a route's function (`role: handler`). For a feature, the named client function its triggers run, which gives the feature key |
| **Current / new / stale** | A feature's status. Current: in the code and saved. New: in the code, not saved yet. Stale: saved, but its triggers are gone from the code |
| **Description** | One plain-words sentence per feature, stored in Doppelgänger's database. Edited from the feature card, or written by the agent |
| **Route finder** | `doppelganger_util/extractor/src/routes.ts`. Reads which routes a client function can call, following calls, props, contexts and state into effects ([[0018 Routes and tables are read from the code, never stored]]) |
| **Feature routes** | The routes a feature's triggers can call, found by the route finder. Computed, never stored |
| **Subgraph** | A feature's graph mapping: for each of its routes, the handler, the middleware that hands off into it, and every process reachable from there. The union of every outcome for any input. Computed, never stored. Also called its reachable set |
| **Path** | What one test step actually ran: the processes recorded during the step, in the order the graph's edges give. Not an HTTP route ([[0021 Test steps record which functions ran, and Replay shows only those]]) |
| **Constraint** | A rule a feature must keep, mapped to the tests that check it. Not built yet. The access rule (users only see and change their own todos) is the expected first one |
| **`features.json`** | `doppelganger_util/features.json`. The committed seed: an empty database is filled from it once, and nothing writes it ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]) |
| **Doppelgänger's database** | `doppelganger_util/doppelganger.sqlite`. What Doppelgänger knows that the code does not: features, the project glossary, annotations, selections and proposals. Local to each machine ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]) |
| **Provenance** | Where something came from: *extracted* from code, written by an *agent*, or a *human* judgment. The process graph, triggers, routes and tables are always extracted |

## Explanations ([[0023 Features are explained by stage and part, with a project glossary]])

| Term | Meaning |
|---|---|
| **The three levels** | The agent's work on top of the graph. **Intentions:** the scale of the task, which is a bug fix, a feature implementation or a refactor. They are not modes: every task uses the same tools. **Explanations:** what the agent adds so the user can understand the code. **Operations:** the basic actions the agent and the user use to act on the graph: show a feature, select, propose and cancel a proposal ([[Agent Tools and Storage Spec]]) |
| **Explanation** | A feature's annotations: each function's stage, part, key and note, the stage titles, and the selections. It only explains, never proposes, and never changes the graph |
| **Annotation** | Something written on top of the graph. There are two ways: setting a field on a node, or making a selection |
| **Stage** | A field on a node, per feature: the big step of the feature the function belongs to, such as Identify or Authorize. A term from the project glossary. Each stage also has a plain-words title per feature, such as "Check the to-do is yours" |
| **Part** | A field on a node, per feature: what the function does within its stage, such as Ownership rule or Data access. A term the project glossary lists under that stage |
| **Key** | A field on a node, per feature: the function is crucial in this feature. Marked ★ at the Code zoom |
| **Note** | A field on a node, per feature: free text about that one function. Never used for grouping |
| **Selection** | A named set of nodes and edges with optional text, saved per feature. Used for highlights and outcomes |
| **Outcome** | A selection naming one way a feature can end, such as "Not found": the nodes and edges that run when it happens |
| **Zoom** | How a feature's graph is drawn. **Story:** one box per stage. **Parts:** one box per part, inside its stage. **Code:** each function. Nothing is saved for it. Not the same as a collapse level, which groups by where the code is written |
| **Project glossary** | The tree of stages and the parts allowed under each, with a permanent ID and a plain explanation per term. One per project, built by the agent. Not this note |
| **Not explained yet** | A function in a feature's subgraph with no stage and part, such as one just added to the code |
| **Check** | The mark on an annotation whose function was edited, or on a selection that lost a node, since it was written |
| **Fingerprint** | A short hash of a function's parameters and body, without its name. Kept on each annotation, so a renamed or moved function keeps its explanation and an edited one is marked check |
| **Proposal** | A change to a feature's graph the agent draws for the user: nodes and edges to add or remove. It never changes the graph or the code. **Approve** makes the agent change the code; it is **done** once the rebuilt graph matches. Either side can **Cancel** |
| **Ghost node** | A node a proposal adds, drawn apart until the code has it. Its ID is the one it will have, `file#name` |
| **Citation** | A `dg:cite` link in the agent's reply. Clicking it lights up those nodes and edges once. Not stored anywhere but the message |

## Tests and data ([[0020 The mini-app owns its tests, written as headers of data]])

| Term | Meaning |
|---|---|
| **Data layer** | What tests put in and expect back, what a run returned, and the tables a feature touches. Never a node |
| **Test number** | A test's permanent id, `T` and three digits (`T002`). Features point at tests by number |
| **Test header** | The data a test is written as: `integrationTest({ id, name, given, steps, check? })` or `unitTest({ id, name, call, input, expect, check? })`, from `projects/todo-app/server/test/spec.ts`. The header is what runs, and Doppelgänger reads it from the code |
| **Integration test** | A test that sends requests to the API in steps, on its own in-memory database |
| **Unit test** | A test that calls one function with fixed input and checks what it returns |
| **End-to-end test** | A test that presses buttons in the app. Not built yet |
| **Unstructured test** | A numbered test written as a plain `it()` without a header. Listed, and flagged |
| **Step** | One request in an integration test: whose token it sends (`as`), the request (method, path, body), and what to expect (status, body). Only the body fields listed must match |
| **Given** | The users, and each user's todos, an integration test creates before its steps |
| **Placeholder** | A value filled in when a step runs: `{tokens.alice}` for a given user's token, `{steps.0.body.id}` for a value from an earlier response |
| **Table** | A table in `server/src/store/schema.sql` (`users`, `todos`). A feature's tables are read from the literal SQL in its subgraph |

## The tool

| Term | Meaning |
|---|---|
| **Graph server** | `doppelganger_util/server`, on `http://localhost:4000`. Watches the app, rewrites `graph.json`, serves the page, the API and the app, and runs the mini-app's tests ([[0013 The graph file is the source of truth, served and watched on port 4000]]) |
| **Workstation** | The tab for the open app, the to-do app or a built app: the live app, the open feature's card, its subgraph, and its tests and tables ([[0016 Workstation is a self-contained tab over the live graph]]) |
| **Stack Overview** | The second tab: the whole process graph, collapsible by level ([[0014 Stack Overview is a collapsible React Flow page]]) |
| **Live preview** | The Workstation's pane showing the real mini-app, served under `/app/` on port 4000 |
| **Inspect** | Holding Alt (⌥ on a Mac), or switching Inspect on, and clicking an object in the live preview to see its actions ([[0022 The app is served on the page's port so it can be inspected]]) |
| **Action picker** | The menu inspecting opens: each action on the object, with its feature. Choosing one opens that feature |
| **Feature card** | The panel under the phone for the open feature: description, key, triggers, routes, tables, tests and notes |
| **Replay** | Sending a dot through the subgraph along the processes one test step actually ran |
| **Step recorder** | `doppelganger_util/adapters/src/stock/stepRecorder.ts`, loaded into the test process to record which functions each step ran |
| **Project** | One app Doppelgänger works on: a folder in `projects/`, with a React Native app in `mobile/`, an Express server in `server/` and shared types in `shared/`. One is open at a time ([[0031 Projects are folders in projects, one open at a time, with the same layout]]) |
| **Projects folder** | `projects/` in the repo, beside `doppelganger_util/`. Every folder in it with a `mobile/package.json` is a project; the to-do app is `projects/todo-app` |
| **Project switcher** | The menu at the top left of the page: the open project, the others, All projects and New project |
| **Composer** | The Projects tab, the page's first screen: the list of projects, and New project, which asks for a description, a name and the screens, then makes the project from `doppelganger_util/templates/project` |
| **Design** | The tab where a project's screens and links are designed: the running app in the phone, in build mode, and its screen map. Called Build until 2026-11-26; code names (`BuildView`, `mcp-build`) keep the old name ([[0033 Build designs proposed screens, and only the agent writes code]], [[0040 Each part of Doppelganger has its own agent, and design hands off to build with a brief]]) |
| **Design / Build / Test agent** | Proposed: the three setups of the one agent. The Design agent changes only the phone app, on fakes, on the Design tab; the Build agent builds the whole app after Approve, in the Workstation; the Test agent writes and runs tests. Each has its own skills, files it may change, and conversations ([[0040 Each part of Doppelganger has its own agent, and design hands off to build with a brief]]) |
| **Suggested link** | Proposed: a way into a screen the Design agent suggests (`suggest_link`), with how it opens ("a row in the friends list"). Dashed on the map, with Accept or Dismiss, until the person accepts it |
| **Design notes** | Proposed: how the person wants a screen to look and feel, written when it's added or in its inspector. Kept apart from what the screen is for, and handed to the Design agent, which follows them |
| **Design brief** | Proposed: how a finished design goes from the Design agent to the Build agent. Its contract is the fake routes in `mobile/src/api/fake.ts` that no server route answers yet. `draft`, `building`, `needs_design`, `testing`, `done` |
| **Screen map** | Build's graph: a project's screens as cards and its links as wires. Which screens are built is read from `mobile/src/navigation/RootNavigator.tsx`; proposed screens and every link come from the database |
| **Proposed screen** | A screen drawn on Build and kept in the database, not in the code yet. Dashed, in the proposal colour. Building it hands it to the agent |
| **Built screen** | A screen the navigator registers as a `<Stack.Screen>`. Double-clicking it opens the Workstation |
| **Build agent** | Proposed: the one agent in a design-only setup on Build, which designs screens, layouts and flows and never writes code ([[0036 Build has a design-only agent, and layouts and comments are records]]) |
| **Suggested screen** | Proposed: a screen the agent suggests, in the new-project flow or on Build, awaiting the person's Add or Dismiss. Never handed to the agent to build until added |
| **Layout** | Proposed: a proposed screen's elements, top to bottom, kept in the database and shown as a wireframe in the phone. A built screen's layout is its code |
| **Element** | Proposed: one thing in a layout: its kind (field, button, list…), label, purpose, input type and, if a person drew it, its box |
| **Annotation** | A box, a comment or a drawing on a screen in Build's phone, with a note saying what should change there. Kept with the screen, never in the code. `open`, `addressed` (the agent says it's done, with a reply) or `resolved` (only a person resolves one) |
| **Data item** | Proposed: a piece of information the app passes or keeps, at a high level (Session, User profile), with a kind: `link` (passed when a screen opens), `app` (kept app-wide) or `server` (loaded from the server) ([[0037 Build records the data each screen needs and provides]]) |
| **Needs / provides** | Proposed: the data a screen uses, and the data it hands on or keeps. Shown in the inspector under **Data** for the selected screen. A need nothing provides is flagged |
| **Gate** | Proposed: a data item whose screens show only while a condition holds ("signed in", "has Premium"). Drawn on Build's map as a dashed, tinted area round the screens that need it ([[0038 Build shows gates and scopes as areas]]) |
| **Scope** | Proposed: a data item whose screens all work inside one chosen thing ("a workspace is chosen"). Drawn as a dotted, lighter area. A gate or scope that can't be drawn honestly shows as chips on its screens |
| **Build mode** | Proposed: how Build's phone runs the app, with `?doppelganger=build`. Every screen is registered, a fake user is signed in, and the app's requests are answered by `mobile/src/api/fake.ts` instead of the server. The Workstation runs the app for real ([[0039 Build runs the app in build mode with fake data]]) |
| **Data wire** | Proposed: one screen provides an item to another that needs it. A record, added in the inspector or by the agent (`wire_data`); not drawn on the map |
| **Gone screen** | A screen that was built and has left the code. Faded on the map until someone forgets it |
| **Link** | A record that one screen leads to another, drawn as a wire on Build or added by the agent with `propose_link`. Kept in the database and never read from the code ([[0033 Build designs proposed screens, and only the agent writes code]]) |
| **Route name** | A screen's identifier, such as `HabitDetails`: what `navigate` takes and what the navigator registers. Made from the title when the screen is drawn, and kept when it is renamed |
| **Hand-off** | The message Build sends the agent panel when a person builds a proposed screen or a recorded link: what to build, its route name, what it is for, and to choose a scope and propose first (`doppelganger_util/server/src/handoff.ts`) |
| **Screen description** | What a person uses a screen for. `generated` when the agent wrote it; `person` once someone writes it, and then the truth, given to the agent as the requirement ([[0033 Build designs proposed screens, and only the agent writes code]]) |
| **Unlisted screen** | A `*Screen.tsx` file in `mobile/src/screens` whose component the navigator doesn't use, so the app can't open it. A dashed card on the map, with **Add to app** |
| **Scope** | The part of the graph the agent chose to show with `set_scope`, when no feature covers the work: a title, node IDs (none to start from scratch) and the Build screen it is for. Proposals can be drawn over it ([[0034 The agent chooses what the graph shows with a scope]]) |
| **Adapter** | Code written for one project that gives Doppelgänger one thing it needs from it, such as its schema or its tests. Doppelgänger reads only adapters' output. 10 types, each with a contract ([[Adapters]]). Every project has its own, the to-do app included, in its `.doppelganger/adapters/` |
| **Kit** | The code adapters share (`doppelganger_util/adapters/src/kit`): the extractor's readers, a Jest and Vitest runner, SQLite readers. An adapter loads it from `DG_KIT` |
| **Contract** | The one fixed output format of an adapter type, so Doppelgänger reads any project's adapter of that type the same way ([[Adapters]]) |
| **Import** | Bringing an existing project in from a GitHub URL and writing its adapters, planned in [[Import Spec]]. Not built |
| **Adaptation log** | The agent's list of every change it made to an imported project, each with its adapter, the files touched and a one-line reason ([[Import Spec]]) |
| **Agent panel** | The side panel for the agent: Claude Code in the open project's folder, through the Agent SDK, with the doppelganger skill and two MCP servers, the graph's and Build's ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]], [[0035 Build's tools are a second MCP server]]) |

## Evaluation and fixtures

| Term | Meaning |
|---|---|
| **Serialization** | How the graph is written down. On disk it is each project's `.doppelganger/graph.json` ([[0013 The graph file is the source of truth, served and watched on port 4000]]). How it is put in the agent's context is still open |
| **Round trip** | Decode a graph G into code, then encode that code back into G′. The G vs. G′ diff measures graph–code fidelity |
| **Toy app** | The multi-user todo app in `projects/todo-app/` (Expo client + Express server) that the first graph is built from. It is a test fixture, not the product ([[Toy App Spec]]) |
| **Mini-app** | The app Doppelgänger runs, inspects and tests: the open project. At first it was only the toy app |
| **Reference graph** | A hand-drawn graph for a task, treated as ground truth |
| **Project inception** | An eval setting: build a small web app starting from an empty graph. First priority |
| **Scoped extension** | An eval setting: add one component to an existing small app and change nothing else. Only if time permits |
| **B1 / B2 / D** | The eval conditions. **B1** is chat only. **B2** is chat plus a graph extracted from code. **D** is the full system, starting from the reference graph |

---

**Parent:** [[Doppelganger]]
