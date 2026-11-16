---
type: decision
status: accepted
updated: 2026-11-14
decided-by: jerry
---

# 0009 Features are what a person does, plus the code it reaches

## Context

The proposal wants the graph to hold engineering state, such as objectives and constraints, next to
program structure. If features, data and code all live in one graph, it repeats the readability
problem that code graphs already have, and nothing in it can be checked.

The first version of this decision keyed a feature by its backend entry route. That made a feature
something the server has rather than something a person does. It could not say which button a route
belongs to, and one press can call two routes: pressing Log in calls `POST /auth/login` and then
`GET /todos`.

## Decision

- **Features, data and the process graph are three separate layers.** Features and data point into
  the graph by node ID. The graph never holds them.
- **A feature is something a person does to an object in the app,** such as pressing the delete
  button. Its key is read from the client's code
  ([[0017 Features are keyed by the function an interaction runs]]).
- **A feature has five parts:**
  1. **A description** in plain words, one per feature. It is stored in Doppelgänger and a person
     can edit it; the agent will write it too ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]).
  2. **Its triggers:** the interactions that run it, such as the Log in button and Enter in the
     username field.
  3. **Its tests,** by number. They are real tests that live in the mini-app
     ([[0020 The mini-app owns its tests, written as headers of data]]).
  4. **Its graph mapping:** the routes its triggers can reach, plus every process reachable from
     them ([[0018 Routes and tables are read from the code, never stored]]).
  5. **Constraints:** not built yet. They come back as rules mapped to tests.
- **The graph mapping is computed, never written down.** Its routes are read from the client's code.
  From each route, the node set is the handler, the middleware that hands off into it, and every
  process reachable along `calls` and `next`. That is the union of every outcome for any input,
  success and failure together. A feature that never reaches the server, such as Open stats or Log
  out, has an empty mapping.
- **Real paths come from recorded test runs, not from annotation.** Each step of a test records
  which functions actually ran, and Replay shows that path
  ([[0021 Test steps record which functions ran, and Replay shows only those]]). This replaces the
  agent-annotated outcome paths of the first version.
- **Data is what the tests state and what the code reads.** Each test's header states what goes in
  and what should come out ([[0020 The mini-app owns its tests, written as headers of data]]). The
  database tables a feature touches are computed from the SQL in its graph mapping.

## Alternatives considered

- **A feature keyed by its backend entry route.** The first version of this decision. Not kept: it
  cannot tell which button calls a route, and one press can call more than one route.
- **Engineering nodes inside the graph** (objectives, constraints and tests as nodes). Not taken. The
  graph would stop being reproducible from code.
- **Features as hand-picked node lists.** Not taken. A hand list misses failure cases. The reachable
  set cannot.
- **Agent-annotated outcome paths.** Replaced. A recorded run shows what really ran, so a claimed
  path is not needed.

## Consequences

- The toy app has six features: Log in, Add a to-do, Log out, Delete a to-do, Mark a to-do done and
  Open stats. Their triggers, routes, nodes and tables are in [[Graph and Feature Spec]].
- A feature whose trigger disappears from the code becomes stale. Its record is kept, so nothing
  written about it is lost.
- Revisit if reachable sets get so large that they stop meaning anything, for example in an app
  where every request passes through one big dispatcher.

---

**Parent:** [[Decisions]]
