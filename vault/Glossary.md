---
type: note
status: active
updated: 2026-10-26
---

# Glossary

**One meaning per term.** Four people's agents will drift to four meanings unless this note
pins each term down. Add terms as they come up. To change a definition, record the reason in
[[Decisions]].

## The graph ([[0008 Graph schema v0]])

| Term | Meaning |
|---|---|
| **Shared engineering state** | The process graph, plus the features and data that point into it. Both the human and the agent read and edit it |
| **Process graph** | The graph extracted from code. Its only nodes are processes and its only edges are `calls` and `next`. It never holds features or data. Written to `doppelganger_util/graph.json` |
| **Process** | The one node kind. An executable unit that request data passes through: a named function, a route handler, a middleware closure, or a store method |
| **Node** | A process. Nothing else is a node: not files, directories, types, tests, tables or features |
| **Calls** | An edge kind. A's code calls B, and B returns to A. A call through an interface goes to its one implementation |
| **Next** | An edge kind. Express hands the request from A to B because of registration order. No line of code calls B |
| **Collapse level** | One level of grouping, outermost first: repository → package → directory → owner → process. Collapsing merges the edges between groups into one edge with a count |
| **Package** | A folder with its own `package.json`, listed in the root `package.json` `workspaces`. The unit that is built and run on its own |
| **Owner** | The nearest enclosing class or function process. Module-level functions have none |
| **File** | An attribute of a process: where it is written (`file` and `lines`). Not a collapse level |
| **Role** | An attribute of a process, detected from a fixed table of framework patterns: `handler`, `middleware`, `api`, `implements <Interface>`, or `plain`. Shown as color |
| **Phase** | `request` if a process is a handler, middleware or entry, or reachable from one. Otherwise `setup` if module-level code reaches it. Otherwise `unreached` |
| **Entry** | Where a caller comes in. For a handler, its HTTP method and full path (`PATCH /todos/:id`). For a library, how a caller reaches an export (`Chart.update`), [[0015 Library entries are what its API files export]] |
| **Unresolved** | What the extractor emits for code outside its supported patterns, instead of guessing |
| **Unreached** | A process nothing reaches: dead code, code only tests call, or code behind an unresolved call. Shown faded |
| **Encode** | Code → graph. The extractor reads source and emits the process graph |
| **Decode** | Graph → code. Deferred ([[0010 Backend first, frontend and decode deferred]]) |

## The tool

| Term | Meaning |
|---|---|
| **Graph server** | `doppelganger_util/server`. Watches the target package, re-extracts on change, rewrites `graph.json`, and serves the page on `http://localhost:4000` |
| **Stack Overview** | The tab that shows the whole process graph, collapsible by level ([[0014 Stack Overview is a collapsible React Flow page]]) |
| **Workstation** | The tab for working on one feature with an agent. Not designed yet |

## Features and data ([[0009 Features are an entry plus its reachable set]])

| Term | Meaning |
|---|---|
| **Feature** | What the software is for. It has a description, constraints mapped to tests, a frontend mapping (deferred), and a graph mapping |
| **Reachable set** | A feature's graph mapping: its entry, the middleware that hands off into it, and every process reachable from there. The union of every outcome for any input |
| **Path** | One outcome's route through a feature's reachable set, for example "404, missing or not yours". Annotated by the agent. Not an HTTP route |
| **Constraint** | A rule a feature must keep, mapped to the tests that verify it. Example: the access rule, verified by `server/test/accessRules.test.ts` |
| **Data layer** | Payloads, exits (status codes), test payloads and storage collections. Attached to features and tests by node ID. Never a node |
| **Storage collection** | Where data is stored: a table in `server/src/store/schema.sql` (`users`, `todos`). Part of the data layer |
| **Provenance** | Where something came from: *extracted* from code, written by an *agent*, or a *human* judgment. The process graph is always extracted |

## Evaluation and fixtures

| Term | Meaning |
|---|---|
| **Serialization** | How the graph is written down. On disk it is `doppelganger_util/graph.json` ([[0013 The graph file is the source of truth, served and watched on port 4000]]). How it is put in the agent's context is still open |
| **Round trip** | Decode a graph G into code, then encode that code back into G′. The G vs. G′ diff measures graph–code fidelity |
| **Toy app** | The multi-user todo app in `examples/todo-app/` (Expo client + Express server) that the first graph is built from. It is a test fixture, not the product |
| **Reference graph** | A hand-drawn graph for a task, treated as ground truth |
| **Project inception** | An eval setting: build a small web app starting from an empty graph. First priority |
| **Scoped extension** | An eval setting: add one component to an existing small app and change nothing else. Only if time permits |
| **B1 / B2 / D** | The eval conditions. **B1** is chat only. **B2** is chat plus a graph extracted from code. **D** is the full system, starting from the reference graph |

---

**Parent:** [[Doppelganger]]
