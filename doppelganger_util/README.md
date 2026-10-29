# doppelganger_util

The Doppelgänger tool: it builds the process graph from the toy app's server and shows it.

| Folder | What it is |
|---|---|
| `extractor/` | Reads TypeScript with ts-morph and writes `graph.json` |
| `server/` | Serves the page, `graph.json` and live updates on `http://localhost:4000` |
| `web/` | The Stack Overview page: React, React Flow and ELK |
| `graph.json` | The toy server's process graph. Committed, and checked by a test |

What the graph contains: `vault/Specs/Graph and Feature Spec.md`. Why it is built this way:
decisions 0012–0014 in `vault/Decisions/`.

## Run it

Needs Node 22.13 or later. From the repo root, after `npm install`:

```bash
npm run dg             # build the page, then serve it on http://localhost:4000
npm run dg:graph       # rewrite graph.json once, without the server
npm run dg:test        # extractor, server and page tests
npm run dg:typecheck   # all three packages
```

To graph another app on your machine only, such as chart.js, put its target in
`doppelganger_util/target.local.json` (the format is in `extractor/src/config.ts`). Its graph goes
to `graph.local.json`. Both files are gitignored, so `graph.json` stays the toy server's.

The server re-extracts within about a second of a change to the target (by default
`examples/todo-app/server/`), rewrites
`graph.json`, and the page updates by itself. Commit `graph.json` with the code change that
caused it: the extractor tests fail if the committed file is stale.

Working on the page itself? Run `npm run dg:server` and `npm run dg:web` in two terminals, and open
`http://localhost:4001` for hot reload.
