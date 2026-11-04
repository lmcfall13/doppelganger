---
type: note
status: active
updated: 2026-11-03
---

# Glossary

**One meaning per term.** Four people's agents will drift to four meanings unless this note
pins each term down. Add terms as they come up. To change a definition, record the reason in
[[Decisions]].

## The graph ([[0008 Graph schema v0]])

| Term | Meaning |
|---|---|
| **Shared engineering state** | The process graph, plus the features and data that point into it. Both the human and the agent read and edit it |
| **Process graph** | The graph extracted from the server's code. Its only nodes are processes and its only edges are `calls` and `next`. It never holds features or data. Written to `doppelganger_util/graph.json` |
| **Process** | The one node kind. An executable unit that request data passes through: a named function, a route handler, a middleware closure, or a store method |
| **Node** | A process. Nothing else is a node: not files, directories, types, tests, tables, interactions or features |
| **Calls** | An edge kind. A's code calls B, and B returns to A. A call through an interface goes to its one implementation |
| **Next** | An edge kind. Express hands the request from A to B because of registration order. No line of code calls B |
| **Collapse level** | One level of grouping, outermost first: repository → package → directory → owner → process. Collapsing merges the edges between groups into one edge with a count |
| **Package** | A folder with its own `package.json`, listed in the root `package.json` `workspaces`. The unit that is built and run on its own |
| **Owner** | The nearest enclosing class or function process. Module-level functions have none |
| **File** | An attribute of a process: where it is written (`file` and `lines`). Not a collapse level |
| **Role** | An attribute of a process, detected from a fixed table of framework patterns: `handler`, `middleware`, `implements <Interface>`, or `plain`. Shown as color |
| **Phase** | `request` if a process is a handler or middleware, or reachable from one. Otherwise `setup` if module-level code reaches it. Otherwise `unreached` |
| **Entry** | A handler's HTTP method and full path, for example `PATCH /todos/:id`. A route's identity in the graph |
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
| **Description** | One plain-words sentence per feature, stored in `features.json`. Edited from the feature card, and later written by the agent |
| **Route finder** | `doppelganger_util/extractor/src/routes.ts`. Reads which routes a client function can call, following calls, props, contexts and state into effects ([[0018 Routes and tables are read from the code, never stored]]) |
| **Feature routes** | The entries a feature's triggers can call, found by the route finder. Computed, never stored |
| **Subgraph** | A feature's graph mapping: for each of its routes, the handler, the middleware that hands off into it, and every process reachable from there. The union of every outcome for any input. Computed, never stored. Also called its reachable set |
| **Path** | What one test step actually ran: the processes recorded during the step, in the order the graph's edges give. Not an HTTP route ([[0021 Test steps record which functions ran, and Replay shows only those]]) |
| **Constraint** | A rule a feature must keep, mapped to the tests that check it. Not built yet. The access rule (users only see and change their own todos) is the expected first one |
| **`features.json`** | `doppelganger_util/features.json`. What Doppelgänger knows that the code does not: per feature key, its description, test numbers and layout ([[0019 Features are stored in features.json]]) |
| **Provenance** | Where something came from: *extracted* from code, written by an *agent*, or a *human* judgment. The process graph, triggers, routes and tables are always extracted |

## Tests and data ([[0020 The mini-app owns its tests, written as headers of data]])

| Term | Meaning |
|---|---|
| **Data layer** | What tests put in and expect back, what a run returned, and the tables a feature touches. Never a node |
| **Test number** | A test's permanent id, `T` and three digits (`T002`). Features point at tests by number |
| **Test header** | The data a test is written as: `integrationTest({ id, name, given, steps, check? })` or `unitTest({ id, name, call, input, expect, check? })`, from `examples/todo-app/server/test/spec.ts`. The header is what runs, and Doppelgänger reads it from the code |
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
| **Workstation** | The first tab: the live app, the open feature's card, its subgraph, and its tests and tables ([[0016 Workstation is a self-contained tab over the live graph]]) |
| **Stack Overview** | The second tab: the whole process graph, collapsible by level ([[0014 Stack Overview is a collapsible React Flow page]]) |
| **Live preview** | The Workstation's pane showing the real mini-app, served under `/app/` on port 4000 |
| **Inspect** | Holding Alt (⌥ on a Mac), or switching Inspect on, and clicking an object in the live preview to see its actions ([[0022 The app is served on the page's port so it can be inspected]]) |
| **Action picker** | The menu inspecting opens: each action on the object, with its feature. Choosing one opens that feature |
| **Feature card** | The panel under the phone for the open feature: description, key, triggers, routes, tables, tests and notes |
| **Replay** | Sending a dot through the subgraph along the processes one test step actually ran |
| **Step recorder** | `doppelganger_util/server/src/stepRecorder.ts`, loaded into the test process to record which functions each step ran |
| **Agent panel** | The Workstation's side panel for the agent. A placeholder until the agent connects through an MCP server and a skill |

## Evaluation and fixtures

| Term | Meaning |
|---|---|
| **Serialization** | How the graph is written down. On disk it is `doppelganger_util/graph.json` ([[0013 The graph file is the source of truth, served and watched on port 4000]]). How it is put in the agent's context is still open |
| **Round trip** | Decode a graph G into code, then encode that code back into G′. The G vs. G′ diff measures graph–code fidelity |
| **Toy app** | The multi-user todo app in `examples/todo-app/` (Expo client + Express server) that the first graph is built from. It is a test fixture, not the product ([[Toy App Spec]]) |
| **Mini-app** | The app Doppelgänger runs, inspects and tests. Today it is the toy app |
| **Reference graph** | A hand-drawn graph for a task, treated as ground truth |
| **Project inception** | An eval setting: build a small web app starting from an empty graph. First priority |
| **Scoped extension** | An eval setting: add one component to an existing small app and change nothing else. Only if time permits |
| **B1 / B2 / D** | The eval conditions. **B1** is chat only. **B2** is chat plus a graph extracted from code. **D** is the full system, starting from the reference graph |

---

**Parent:** [[Doppelganger]]
