---
type: decision
status: accepted
updated: 2026-11-14
decided-by: jerry
---

# 0024 Doppelgänger's knowledge is in a local SQLite database, seeded from features.json

## Context

The explanation layer and the agent's operations need more stored than `features.json` held:
the project glossary, each feature's annotations, titles and selections, and proposals
([[0023 Features are explained by stage and part, with a project glossary]],
[[Agent Tools and Storage Spec]]). They are written often, by the page and by the agent, and
read together. This replaces 0019 (features stored in `features.json`), which is deleted.

## Decision

- **One SQLite database, `doppelganger_util/doppelganger.sqlite`,** through `node:sqlite`, holds
  what Doppelgänger knows that the code does not. Its tables are in
  `doppelganger_util/server/src/store/schema.ts`: features (description, tests, layout, stage and
  part titles), the glossary, annotations, selections and proposals.
- **The graph stays computed.** `graph.json` is unchanged and is not in the database.
  Routes, subgraphs, tables, test results and the functions a step ran are still never stored
  ([[0018 Routes and tables are read from the code, never stored]]).
- **Local to each machine, not shared.** The repo ignores `*.sqlite`.
- **`features.json` stays committed as a seed.** An empty database is filled from it once;
  nothing writes it again. Deleting the database file starts over from the seed.
- **Only `doppelganger_util/server/src/store/` touches the database,** and every writer (the page
  and the agent's MCP tools) goes through the HTTP API, so the rules in
  `doppelganger_util/server/src/knowledge/` apply to both.
- **Explanations follow the code by fingerprint.** Each annotation keeps a fingerprint of its
  function's parameters and body. After every extraction, a renamed or moved function with the
  same fingerprint carries its annotations across, an edited one is marked check, and a removed
  one goes stale.
- **`DG_STORE`** points the server at another database file, for test runs.

## Alternatives considered

- **Keep JSON files, split by kind.** Not taken. Annotations, selections and proposals are written
  one at a time and read together, and the rules need lookups across them.
- **Share the database through git.** Not taken for now. A binary file can't be reviewed or merged.
- **Delete `features.json`.** Not taken. A fresh clone would start with no descriptions or test
  numbers.

## Consequences

- What one teammate's agent explains stays on their machine until sharing is designed.
- Since 2026-11-20 the database holds every project, each row under its project
  ([[0032 One database holds every project's knowledge, keyed by project]]), and each project's
  seed is `projects/<slug>/.doppelganger/features.json`.
- A change to the tables is a new migration at the end of the list in `store/schema.ts`; old ones
  are never edited.
- The descriptions and test numbers in the seed are still the placeholders written by hand on
  2026-11-02 and 2026-11-03.

---

**Parent:** [[Decisions]]
