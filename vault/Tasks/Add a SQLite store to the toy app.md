---
type: task
status: review
owner: jerry
lane: graph
week: 2026-W43
due:
blocked_by: []
pr:
updated: 2026-11-03
---

# Add a SQLite store to the toy app

**Why:** Gives the data layer real storage collections, and makes data survive a server restart
([[0011 The toy app stores data in SQLite]]).

**Done when:** `server/src/store/sqliteStore.ts` exports `createSqliteStore(file)`, which implements
`Store` with one literal SQL statement per method over two tables (`users`, `todos`).
`server/src/index.ts` uses a file and the tests use `':memory:'`. The existing server tests pass,
and a new test shows data surviving a restart.

## Notes

- **2026-10-24:** Created with decision 0011.
- **2026-10-24:** Done condition changed when 0011 was refined: no sessions table (the token is the
  user id), and the in-memory store is deleted, so the tests run on in-memory SQLite.
- **2026-10-24:** Built. `npm run todo:test` passes 9 tests (2 shared, 7 server, including the new
  `server/test/persistence.test.ts`), and `npm run todo:typecheck` passes for all three packages.
  Checked by hand with a real server: logged in, added a todo, restarted, and the todo and the
  same token were still there. A second user saw an empty list, and a bad token got 401.
  Waiting for a person to set `done`.
- **2026-11-03:** The mini-app's tests were cut to two (T001 and T002, `5ed6306`), so
  `persistence.test.ts` and the other route tests no longer exist. The store itself is unchanged.
  Tests are being added back one at a time
  ([[0020 The mini-app owns its tests, written as headers of data]]).

---

**Parent:** [[Tasks]]
