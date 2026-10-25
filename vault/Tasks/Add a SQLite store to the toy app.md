---
type: task
status: todo
owner:
lane: graph
week: 2026-W44
due:
blocked_by: []
pr:
updated: 2026-10-24
---

# Add a SQLite store to the toy app

**Why:** Gives the data layer real storage collections, and makes data survive a server restart
([[0011 The toy app stores data in SQLite]]).

**Done when:** `server/src/store/sqliteStore.ts` exports `createSqliteStore(file)`, which implements
`Store` with one literal SQL statement per method over three tables (`users`, `sessions`, `todos`).
`server/src/index.ts` uses it. The existing server tests pass against both the in-memory store and
the SQLite store. Routes and services are unchanged.

## Notes

- **2026-10-24:** Created with decision 0011. Uses Node's built-in `node:sqlite`, so there is
  nothing to install (Node 22.13 or later).

---

**Parent:** [[Tasks]]
