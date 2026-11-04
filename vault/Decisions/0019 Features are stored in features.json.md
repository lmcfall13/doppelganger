---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0019 Features are stored in features.json

## Context

Doppelgänger has to keep what is not in the code: each feature's description in plain words, and
which of the mini-app's tests belong to it. Everything else about a feature is computed. Files are
the source of truth ([[0013 The graph file is the source of truth, served and watched on port 4000]]),
and a real database can come later.

## Decision

- **`doppelganger_util/features.json`, committed, has one record per feature key** with:
  - `description`: one per feature, in plain words
  - `tests`: test numbers, such as `["T001"]`
  - `layout`: how the feature's graph is arranged, as node ID to position. Empty until drag and
    drop exists.
- **Only `doppelganger_util/server/src/featureStore.ts` reads or writes it.** It writes the whole
  file and renames it into place, with keys sorted and a fixed field order, so the file only changes
  when its content does.
- **Not stored:** triggers, routes, subgraphs and tables (computed,
  [[0018 Routes and tables are read from the code, never stored]]), test results (never stored), and
  the mini-app's data (it stays in the mini-app).
- **Changes go through `PATCH /api/features/:key`.** The feature card's Edit saves a description
  this way, and the agent will too.
- **A record whose key is gone from the code is kept,** marked stale.

## Alternatives considered

- **In the mini-app's database.** Not taken. That database belongs to the app being inspected, and
  wiping or changing it would lose what Doppelgänger knows.
- **A database now.** Not taken yet. A file fits the file-as-truth set-up and can be reviewed in git.
  Moving to a database later changes only `featureStore.ts`.
- **The browser's storage.** Not taken. It is not shared, and the agent could not read it.

## Consequences

- The descriptions and test numbers in it today were written by hand on 2026-11-02 and 2026-11-03 as
  placeholders, until the agent writes them.
- When features were first merged by handler, its 8 records became 6 by hand. Moving records when
  keys change is not automatic yet.

---

**Parent:** [[Decisions]]
