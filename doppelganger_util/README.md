# doppelganger_util

The Doppelgänger tool: the interface a person and an agent use to work on the mini-app
(`examples/todo-app`). It keeps three things separate:

- **The dependency graph:** generated from the mini-app's server code.
- **Features:** keyed by an interaction, such as pressing the delete button. A feature's subgraph
  is computed from the routes that interaction calls.
- **Data:** characterized by the mini-app's own tests and stored in its own database. Doppelgänger
  reads and runs them, and never holds them.

| Folder or file | What it is |
|---|---|
| `extractor/` | Reads TypeScript with ts-morph: the graph, the interactions and the numbered tests |
| `server/` | Serves the page and the API on `http://localhost:4000`, and starts the mini-app |
| `web/` | The page: Stack Overview and Workstation |
| `graph.json` | The toy server's process graph. Committed, and checked by a test |
| `features.json` | One record per interaction: description, routes, test numbers and layout |

What the graph contains: `vault/Specs/Graph and Feature Spec.md`. Why it is built this way:
decisions 0012–0014 in `vault/Decisions/`.

## Run it

Needs Node 22.13 or later. From the repo root, after `npm install`:

```bash
npm run dg             # build the page and start everything on http://localhost:4000
npm run dg:graph       # rewrite graph.json once, without the server
npm run dg:test        # extractor, server and page tests
npm run dg:typecheck   # all three packages
```

`npm run dg` also starts the mini-app's server on port 3000 and its Expo web client on port 8081,
and stops them when you press Ctrl+C. Set `DG_NO_APP=1` to start only Doppelgänger. If a server is
force-killed, the mini-app can be left running: the next start finds it on its port and reuses it.

The server re-extracts within about a second of a change to `examples/todo-app/server/`, rewrites
`graph.json`, and the page updates by itself. Commit `graph.json` with the code change that
caused it: the extractor tests fail if the committed file is stale. Changes to
`examples/todo-app/mobile/` update the list of interactions the same way. A saved feature whose
interaction is gone is marked stale and kept.

Working on the page itself? Run `npm run dg:server` and `npm run dg:web` in two terminals, and open
`http://localhost:4001` for hot reload.

## The API

| Request | What it does |
|---|---|
| `GET /api/features` | Every feature, marked `current`, `new` or `stale` |
| `PATCH /api/features/:key` | Change a feature's description, routes, tests or layout |
| `GET /api/tests` | The mini-app's numbered tests |
| `POST /api/tests/run` | Run some by number, with `{ "ids": ["T001"] }`. Results are returned, not stored |
| `GET /api/database` | The mini-app's database, read-only |
| `GET`, `DELETE /api/requests` | What the app recently asked its server: method and path only, in memory |

The mini-app's client reaches its server through `/app-api/*`, which is how those requests are seen.

A test joins in when its name starts with a permanent number: `it('T007 rejects a todo ...')`.
