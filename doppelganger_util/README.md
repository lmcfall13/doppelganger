# doppelganger_util

The Doppelgänger tool: the interface a person and an agent use to work on the mini-app
(`examples/todo-app`). It keeps three things separate:

- **The dependency graph:** generated from the mini-app's server code.
- **Features:** what a person can do in the app. Interactions that run the same named function are one
  feature, keyed by that function (the Log in button and Enter in the username field are both
  `LoginScreen.submit`); an interaction with an inline handler is a feature on its own. The route finder
  reads from the code which routes a feature can reach, and those give its subgraph and the database
  tables it touches. None of that is stored.
- **Data:** characterized by the mini-app's own tests and stored in its own database. Doppelgänger
  reads and runs them, and never holds them.

On top of the graph, the agent explains features (stages and parts from a project glossary, drawn
at the Story, Parts and Code zooms) and proposes changes, drawn over the graph until approved.
What Doppelgänger knows that the code doesn't is in its own database. Specs:
`vault/Specs/Agent Tools and Storage Spec.md`.

| Folder or file | What it is |
|---|---|
| `extractor/` | Reads TypeScript with ts-morph: the graph, the interactions, their routes and the numbered tests |
| `server/` | Serves the page and the API on `http://localhost:4000`, starts the mini-app, and runs the agent panel |
| `server/agent-plugin/` | The doppelganger skill the agent loads |
| `mcp/` | The MCP server: the agent's tools, each one call to the API |
| `web/` | The page: Stack Overview and Workstation |
| `graph.json` | The toy server's process graph. Committed, and checked by a test |
| `features.json` | The seed: fills an empty database once, never written |
| `doppelganger.sqlite` | Doppelgänger's database: features, the glossary, annotations, selections and proposals. Local, ignored by git |

What the graph contains: `vault/Specs/Graph and Feature Spec.md`. Why it is built this way:
decisions 0012–0014 in `vault/Decisions/`.

## Run it

Needs Node 22.13 or later. From the repo root, after `npm install`:

```bash
npm run dg             # build the page and start everything on http://localhost:4000
npm run dg:graph       # rewrite graph.json once, without the server
npm run dg:test        # extractor, server, MCP and page tests
npm run dg:typecheck   # all four packages
npm run dg:mcp         # the MCP server on its own, over stdio (DG_URL says where the API is)
```

**The database** is created on the first start and filled from `features.json`. Delete
`doppelganger.sqlite` to start over from the seed. `DG_STORE=<file>` uses another database file, such
as a scratch one for a test run.

**The agent panel** (Ctrl+I, ⌘I on a Mac) runs Claude Code in `examples/todo-app` with your own
Claude Code login, so log in to Claude Code first. Every message is billed to that account. The
agent can read, search, edit and write files inside the app's folder and use Doppelgänger's tools;
it has no shell. Past conversations are Claude Code's own sessions for that folder.

`npm run dg` also starts the mini-app's server on port 3000 and its Expo web client on port 8081,
and stops them when you press Ctrl+C. The page serves the app from its own port under
`http://localhost:4000/app/`, so it can look inside it: hold Alt (Option on a Mac), or switch on
Inspect, and click anything in the app to see its actions and open their feature. An open feature's
details appear under the phone, and the graph shows only its path until you switch on Show all. The page's own
files live under `/__dg/`; every other path goes to the app. Set `DG_NO_APP=1` to start only Doppelgänger. If a server is
force-killed, the mini-app can be left running: the next start finds it on its port and reuses it.

The server re-extracts within about a second of a change to `examples/todo-app/server/`, rewrites
`graph.json`, and the page updates by itself. Commit `graph.json` with the code change that
caused it: the extractor tests fail if the committed file is stale. Changes to
`examples/todo-app/mobile/` update the interactions and their routes the same way. A saved feature
whose interaction is gone is marked stale and kept.

The route finder reads requests written as `request('METHOD', path)`. A request it can't read, such
as a direct `fetch`, is reported as unresolved and never guessed.

Working on the page itself? Run `npm run dg:server` and `npm run dg:web` in two terminals, and open
`http://localhost:4001` for hot reload. Inspecting the app works only on port 4000, because the dev
page and the app are on different origins there.

## The API

| Request | What it does |
|---|---|
| `GET /api/features` | Every feature, marked `current`, `new` or `stale`, with its triggers, routes and tables |
| `PATCH /api/features/:key` | Change a feature's description, tests or layout |
| `GET /api/tests` | The mini-app's numbered tests |
| `POST /api/tests/run` | Run some by number, with `{ "ids": ["T001"] }`. Results are returned, not stored |
| `GET /api/database` | The mini-app's database, read-only |
| `GET /api/explanations` | The glossary and every feature's explanation |
| `GET, POST /api/glossary`; `PATCH, DELETE /api/glossary/:id` | The project glossary. A term in use can't be removed |
| `GET /api/features/:key/explanation` | One feature's explanation, and what isn't explained yet |
| `PUT, DELETE /api/features/:key/annotations/:node` | A function's stage, part, key and note in that feature |
| `PUT /api/features/:key/titles/:term` | A stage's or part's title in that feature |
| `POST /api/features/:key/selections`; `PATCH, DELETE /api/selections/:id` | Named groups of nodes and edges |
| `POST /api/features/:key/proposals`; `PATCH /api/proposals/:id`; `POST /api/proposals/:id/approve`, `/cancel` | Proposals |
| `GET /api/nodes/:id` | A node's source, callers, callees and features |
| `POST /api/page/show-feature` | Opens a feature on the open page and says how many of its buttons are on screen |
| `POST /api/chat`; `POST /api/chat/stop`; `GET /api/chat/sessions[/:id]` | The agent panel |

The page keeps in step over `GET /events`: `graph`, `features` and `explanations` whole on connect and
after every change, plus `chat` and `command` messages.

## Tests

Every mini-app test is written through `examples/todo-app/server/test/spec.ts`, with a header that states
its data. The header is what runs, and Doppelgänger reads it to show the test's data in the Tests tab.

- `integrationTest({ id, name, given, steps })`: requests sent to the API in order. `given` lists users
  (and their todos) created first; each step has a `request` and the `expect`ed status and body. Only
  the body fields listed must match. `{tokens.alice}` and `{steps.0.body.id}` fill in earlier values.
- `unitTest({ id, name, call, input, expect })`: one function called with fixed input.
- Either can add `check` for anything the header can't say as data.

When Doppelgänger runs the tests, Node loads `server/src/stepRecorder.ts` into the test process. It reads V8's
coverage counters around each step, so every step's result also says which of the app's functions ran. In the
Tests tab, **Replay** on a step sends a dot through the graph along exactly those functions, in call order, and
shows what came back. Only what ran lights up: an empty title stops at the handler.

`id` is a permanent number such as `T002`. A bare `it('T003 ...')` still runs but is flagged as having no
header. Every test builds its own in-memory database, so running tests never touches `todo.sqlite`.
