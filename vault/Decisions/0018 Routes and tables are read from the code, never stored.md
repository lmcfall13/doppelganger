---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0018 Routes and tables are read from the code, never stored

## Context

A feature's subgraph starts from the routes its triggers call, but `graph.json` starts at the routes:
nothing in it says which button calls which route. On 2026-11-02 two ways were tried on all 8 of the
toy app's interactions:

- **Watching requests.** A proxy recorded the method and path of each request while a browser
  performed each interaction.
- **Parsing the client's code.**

They agreed except for one route: the `GET /todos` that follows Log in, which watching saw and the
first parser missed, because an effect sends it when the token changes. Watching needs someone to
perform every action, and how requests are captured differs per app, so it does not generalize.

## Decision

- **Routes are read from the client's code by the route finder** (`extractor/src/routes.ts`). From an
  interaction's handler it follows:
  - calls into other functions and imports
  - props, to the function the parent passes in wherever the component is rendered
  - values shared through a context, to the function the provider puts in
  - state: calling a setter runs the effects that depend on that state, including through
    `useCallback` and `useMemo`

  It stops at `request('METHOD', path)` and matches the path to a handler's `entry`. A value in the
  path, such as `/todos/${id}`, matches `:id`.
- **Variables are tracked by what they refer to, never by name,** so two different states called
  `token` stay apart.
- **A value known to be null stops the code it guards** (`if (!token) return`, `token ? … : …`,
  `token && …`). So Log out, which sets the token to `null`, does not count the `GET /todos` behind
  that guard. When a value cannot be known, the route counts: a subgraph is everything an
  interaction can reach.
- **What it cannot read is reported as unresolved, never guessed:** a direct `fetch` or `axios` call,
  a path not written in the code, or a route no handler serves.
- **Tables are read the same way.** A string literal that starts like a SQL statement gives the
  tables named after `FROM`, `INTO`, `UPDATE` and `JOIN`, credited to the innermost graph node around
  it (`extractor/src/tables.ts`). A feature's tables are those of every function in its subgraph.
- **Routes, subgraphs and tables are computed on every change and never stored.**

## Alternatives considered

- **Watching requests through a proxy.** Built for the experiment, then removed. It does not
  generalize, and what it saw cannot be recomputed from the code.
- **Storing routes in `features.json`.** Not needed once they are computed.
- **Matching state by name.** Not taken. Two unrelated states with the same name would mix.
- **Tables written into `graph.json`.** Not taken. Computing them takes well under a millisecond, so
  the graph's format does not need to change.

## Consequences

- On the toy app the route finder matches what the app really sent for all 8 interactions, and
  nothing is unresolved (`extractor/test/routes.test.ts`).
- An app that calls `fetch` or `axios` directly needs a new pattern before its routes are found.
- State is followed into effects only, not into timers or subscriptions.
- Tables say which tables a feature touches, not yet whether it reads or writes them.

---

**Parent:** [[Decisions]]
