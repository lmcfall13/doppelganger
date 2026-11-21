---
type: decision
status: accepted
updated: 2026-11-20
decided-by: jerry
---

# 0032 One database holds every project's knowledge, keyed by project

## Context

[[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]] put
the to-do app's features, glossary, explanations and proposals in one SQLite database. With more
than one project ([[0031 Projects are folders in projects, one open at a time, with the same layout]]),
Luke's PR #8 gave each app its own database and kept screen descriptions and logic drafts in JSON
files. Any project's Workstation and Build tab should be rebuilt from one place, and the Build
tab's proposed screens need real tables.

## Decision

- **One database, `doppelganger_util/doppelganger.sqlite`, for every project,** local and
  git-ignored as 0024 says. `DG_STORE` points elsewhere for a test run.
- **Schema version 2** (`doppelganger_util/server/src/store/schema.ts`):
  - a `project` table: id (the folder's name), name, description, created and opened
  - a `project_id` in every table's key, so two projects can use the same feature key or glossary
    ID, and ID counters run per project
  - new tables `screen`, `screen_link` and `scope`
  - a proposal belongs to a feature or a scope, never both
- **Rows from version 1 were the to-do app's** and became project `todo-app`. The migration
  rebuilds the tables with foreign keys off, checks every foreign key before it commits, and
  keeps a copy of the old file beside it as `<file>.v1.bak` (git-ignored).
- **The server opens the database once.** Every store takes the project it serves, so switching
  projects changes the id, not the connection.
- **No JSON files for knowledge:** no `screens.json`, `drafts/` or database per app.

Amends 0024: its tables and rules stand, now per project.

## Alternatives considered

- **A database per project, in its folder.** Not taken: knowledge about projects would be spread
  across folders, and a project's folder is committed.
- **JSON files for screen descriptions and drafts.** Not taken: they can't be queried with the
  rest, and they were the second store 0024 had already replaced.

## Consequences

- Every query in `store/` names the project; a missing `project_id` would read another project's
  rows, which the tests for keeping projects apart check.
- What one teammate draws on Build or explains stays on their machine until sharing is designed.

---

**Parent:** [[Decisions]]
