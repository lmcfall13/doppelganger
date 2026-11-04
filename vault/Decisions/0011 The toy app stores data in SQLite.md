---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0011 The toy app stores data in SQLite

## Context

The toy app had no database. Its storage was three in-memory `Map`s (users, sessions, todos)
behind the `Store` interface, emptied whenever the server restarted. The feature data layer needs
real storage, and the tests should run against the real SQL.

The sessions map held a random token for each login. With no passwords, that added no security:
anyone can log in as any username.

## Decision

- **SQLite through Node's built-in `node:sqlite`.** No new dependency, no database server, and no
  native build (which matters on Windows ARM). Needs Node 22.13 or later.
- **Two tables, `users` and `todos`,** in `server/src/store/schema.sql`. The store runs that file on
  every start.
- **No sessions. The login token is the user's id.** It says who is calling, not that they proved
  it, which is all stub auth needs.
- **`createSqliteStore(file)` in `server/src/store/sqliteStore.ts` is the only `Store`.** The server
  uses `todo.sqlite` (or `DB_FILE`). Every test uses `':memory:'`, a fresh database of its own. The
  `Store` interface lives in `server/src/store/store.ts`.
- **Every store method runs one SQL statement, written as a literal string.** Doppelgänger reads
  the tables each statement names from the literal
  ([[0018 Routes and tables are read from the code, never stored]]). SQL built at runtime would not
  be readable.
- **It stays inside the `server` package.** It is not its own package and not a top-level group.

## Alternatives considered

- **Keep a sessions table with random tokens.** Not taken. Without passwords it protects nothing.
  Real auth would be its own task.
- **Keep the in-memory store for tests.** Not taken. SQLite's `:memory:` mode is just as fast, the
  tests then exercise the real SQL, and one implementation keeps interface dispatch in the graph to
  one target.
- **Its own package (`@todo/db`).** Not taken. SQLite runs inside the server process, and the
  database should not be a top-level group. The `store` directory already separates it.
- **A typed query builder (Drizzle or Kysely).** Not taken for now. Tables would be TypeScript
  symbols, which is even easier to extract, but it adds a dependency to a test fixture.
- **`better-sqlite3`.** Not taken. It is a native module, which often needs a C++ toolchain on
  Windows ARM.

## Consequences

- The expected graph for the toy server is 29 processes and 28 edges: the store has 8 methods plus a
  `toTodo` helper.
- A feature's tables are read from the literal SQL in its graph mapping. Which tables it reads and
  which it writes are not told apart yet.
- **Stub auth has two known holes, kept on purpose for now:**
  - **No password.** Anyone can log in as any existing user by typing the username.
  - **The token is the user's id and never expires.** Log out only forgets it in the app; the server
    cannot revoke it.
  Tests for them are in [[Test the two authentication holes]].
- Data surviving a restart is no longer tested. The restart test was removed when the mini-app's
  tests were cut to two ([[0020 The mini-app owns its tests, written as headers of data]]).
- Node prints an `ExperimentalWarning` for `node:sqlite` on start. It is harmless.
- This uses up "swap the storage backend", which [[Toy App Spec]] had held back as an extension eval
  task.
- Built in [[Add a SQLite store to the toy app]].

---

**Parent:** [[Decisions]]
