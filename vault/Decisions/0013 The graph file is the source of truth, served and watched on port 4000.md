---
type: decision
status: accepted
updated: 2026-10-24
decided-by: jerry
---

# 0013 The graph file is the source of truth, served and watched on port 4000

## Context

People and agents both read the graph, and the page has to update while the code changes. Agents
already work with files and git. Three set-ups were weighed: a static snapshot, a graph server that
owns the state, and the file as the truth with a thin server in front of it.

## Decision

- **`doppelganger_util/graph.json` is the source of truth for the process graph.** Agents read it
  directly. It is committed, so `git log -p doppelganger_util/graph.json` shows how the graph
  changed with the code. Nothing is pushed automatically.
- **The graph server (`doppelganger_util/server`) is a view over that file.** On start it extracts
  once. Then it watches the target package's folder, re-extracts about 200 ms after source changes
  settle, and rewrites the file only when the text changes.
- **It runs on `http://localhost:4000`, bound to this machine only.** `GET /graph.json` returns the
  graph. `GET /events` is a server-sent event stream that sends the full graph on connect and after
  every change. Everything else is the built Stack Overview page.
- **Agent writes (annotations) will be API calls**, added with the Workstation. There are none yet.

## Alternatives considered

- **A static snapshot only.** Not taken. The page would need a manual re-run and reload after every
  change.
- **The server owns the graph in memory or a database.** Not taken. History and review would have
  to be built, and agents would lose plain file access.
- **WebSockets.** Not taken. Updates only flow from server to page, which is what SSE is for, and
  it needs no library.

## Consequences

- One extraction takes about two seconds and runs in the server's process. Requests wait during it.
  Move it to a worker if that starts to matter.
- A save that breaks the code keeps the last good graph, and the server logs why.
- The freshness test in `doppelganger_util/extractor` fails when `graph.json` is not committed
  alongside the code that changed it.

---

**Parent:** [[Decisions]]
