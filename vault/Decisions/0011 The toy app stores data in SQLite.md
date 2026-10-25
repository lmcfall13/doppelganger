---
type: decision
status: accepted
updated: 2026-10-24
decided-by: jerry
---

# 0011 The toy app stores data in SQLite

## Context

The toy app has no database. Its storage is three in-memory `Map`s behind the `Store` interface
(`server/src/store/memoryStore.ts`), and they are emptied when the server restarts. The feature data
layer needs real storage collections, and the tests should check that data actually persists.

## Decision

- **Add a SQLite store through Node's built-in `node:sqlite`.** There is no new dependency and no
  database server. It needs Node 22.13 or later.
- **`createSqliteStore(file)` in `server/src/store/sqliteStore.ts` implements the existing `Store`
  interface.** Routes and services do not change. `server/src/index.ts` switches to it.
- **The schema is three tables:** `users`, `sessions` and `todos`.
- **Every store method runs one SQL statement, written as a literal string.** The extractor reads
  each statement's verb (read or write) and table from the literal. SQL built at runtime would be
  `unresolved`.
- **The in-memory store stays,** for fast tests.
- **It stays inside the `server` package.** It is not its own package and not a top-level group.

## Alternatives considered

- **Its own package (`@todo/db`).** Not taken. SQLite runs inside the server process, and the
  database should not be a top-level group. The `store` directory already separates it.
- **A typed query builder (Drizzle or Kysely).** Not taken for now. Tables would be TypeScript
  symbols, which is even easier to extract, but it adds a dependency to a test fixture.
- **A JSON file.** Not taken. It has no tables to read, so the data layer would gain nothing.

## Consequences

- Tables become storage collections in the data layer ([[Graph and Feature Spec]]). They are read
  by running the schema in an in-memory SQLite database and listing the tables and columns.
- This uses up "swap the storage backend", which [[Toy App Spec]] had held back as an extension eval
  task.
- Not built yet: [[Add a SQLite store to the toy app]].

---

**Parent:** [[Decisions]]
