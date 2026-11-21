---
type: decision
status: accepted
updated: 2026-11-14
decided-by: jerry
---

# 0013 The graph file is the source of truth, served and watched on port 4000

## Context

People and agents both read the graph, and the page has to update while the code changes. Agents
already work with files and git. Three set-ups were weighed: a static snapshot, a graph server that
owns the state, and the file as the truth with a thin server in front of it.

## Decision

- **Files are the source of truth, and the server is a view over them.**
  - **`doppelganger_util/graph.json`** holds the process graph. Agents read it directly. It is
    committed, so `git log -p doppelganger_util/graph.json` shows how the graph changed with the
    code. Nothing is pushed automatically.
  - **What Doppelgänger knows that the code does not** was first `doppelganger_util/features.json`.
    Since 2026-11-14 it is a local database, with `features.json` kept as its seed ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]).
- **The graph server (`doppelganger_util/server`) watches the app.** On start it extracts once.
  Then it watches the server package (for the graph) and the client package (for interactions and
  routes), recomputes about 200 ms after changes settle, and rewrites `graph.json` only when its
  text changes.
- **It runs on `http://localhost:4000`, bound to this machine only:**
  - `/` is the page, and its built files are under `/__dg/`.
  - `GET /graph.json` returns the graph.
  - `GET /events` is a server-sent event stream. It sends `graph`, `features`, `explanations`,
    `screens` and `tests` on connect and after every change.
  - `/api/…` reads and changes features, lists and runs the mini-app's tests, and shows its
    database (`doppelganger_util/README.md` lists every request).
  - Every other path is the real app, served from the same port so the page can inspect it
    ([[0022 The app is served on the page's port so it can be inspected]]).
- **Writes go through the API.** `PATCH /api/features/:key` changes a description, tests or a
  layout. Only the page's own origin and tools on this machine may write; a request with another
  `Host` is refused.
- **`npm run dg` starts everything:** the page and API on port 4000, the mini-app's server on port
  3000 and its Expo web client on port 8081.

## Alternatives considered

- **A static snapshot only.** Not taken. The page would need a manual re-run and reload after every
  change.
- **The server owns the state in memory or a database.** Not taken. History and review would have
  to be built, and agents would lose plain file access.
- **WebSockets for the page.** Not taken. Updates only flow from server to page, which is what SSE
  is for, and it needs no library.

## Consequences

- Since 2026-11-20 every project has its own graph file, committed with it at `projects/<slug>/.doppelganger/graph.json`; the to-do app's moved there from `doppelganger_util/graph.json` ([[0031 Projects are folders in projects, one open at a time, with the same layout]]).
- One extraction takes about two seconds and runs in the server's process. Requests wait during it.
  Move it to a worker if that starts to matter.
- A save that breaks the code keeps the last good graph and the last good interactions, and the
  server logs why.
- The freshness test in `doppelganger_util/extractor` fails when `graph.json` is not committed
  alongside the code that changed it.

---

**Parent:** [[Decisions]]
