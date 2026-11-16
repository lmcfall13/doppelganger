---
type: task
status: review
owner: jerry
lane: graph
week: 2026-W45
due:
blocked_by: []
pr:
updated: 2026-11-14
---

# Define the feature annotation format

**Why:** Features are how intent and constraints attach to the graph
([[0009 Features are what a person does, plus the code it reaches]]).

**Done when:** Each feature has a key read from the client's code, and
`doppelganger_util/features.json` holds its description and test numbers. Its triggers, routes,
subgraph and tables are computed from the code. The toy app's six features (Log in, Add a to-do,
Delete a to-do, Mark a to-do done, Log out, Open stats) match the table in
[[Graph and Feature Spec]], and `npm run dg:test` passes.

## Notes

- **2026-10-24:** Created when the plan was reset. Agent-annotated paths were left out on purpose.
- **2026-11-01:** The done condition changed with the feature model. A feature is something a person
  does, not a backend entry, so the five entry-keyed features became six interaction-keyed ones.
  Paths are recorded from test runs instead of annotated
  ([[0021 Test steps record which functions ran, and Replay shows only those]]). Constraints are
  left for [[Add constraints]].
- **2026-11-03:** Met on branch `Jerry`:
  - **Keys:** `c078b46` parses interactions, and `5ed28a6` keys features by the function they run
    ([[0017 Features are keyed by the function an interaction runs]]).
  - **Storage:** `59b4cf1` stores features in `features.json` and serves them through the API, and
    `bf0b695` seeds the six records (decision 0019, since replaced by [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]).
  - **Computed parts:** `a265a83` finds each interaction's routes, and `946968d` works out each
    feature's tables ([[0018 Routes and tables are read from the code, never stored]]).

  The descriptions and test numbers in `features.json` are placeholders until the agent writes
  them. Waiting for a person to set `done`.

---

**Parent:** [[Tasks]]
