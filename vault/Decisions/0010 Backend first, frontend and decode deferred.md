---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0010 Backend first, frontend and decode deferred

## Context

Since the 2026-10-14 meeting the work was split into encode (code → graph) and decode (graph →
code), and each side defined its own levels. Encode's levels came from the code. Decode's levels
were app screens and the logic between them. The two sides never agreed on a schema, so neither
could use the other's work.

## Decision

- **The backend came first, and the process graph still holds server code only.** It is built from
  the toy app's server.
- **The client's code is read, but not graphed.** The tool reads the client to find what a person
  can do and which routes each action calls
  ([[0017 Features are keyed by the function an interaction runs]],
  [[0018 Routes and tables are read from the code, never stored]]). The client's components, state
  and navigation are still not nodes in `graph.json`.
- **The tool's own page was never deferred** ([[0014 Stack Overview is a collapsible React Flow page]],
  [[0016 Workstation is a self-contained tab over the live graph]]).
- **Decode is deferred.** There is no separate graph → code effort until the shared schema
  ([[0008 Graph schema v0]]) has been proven on the backend.
- **This replaced the encode/decode split and decode's level decisions.** Those decisions were
  deleted. Git history has their text.

## Alternatives considered

- **Keep both directions in parallel.** Not taken. Without one schema the halves cannot be compared,
  and that comparison was the reason for running both.
- **Frontend first.** Not taken. The frontend's links (props, context, re-renders) are harder to
  extract deterministically than server calls, so they make a worse first test of the schema.
- **Client code as graph nodes now.** Not taken yet. Features only need the client's interactions
  and the routes they call, and both are read without adding nodes.

## Consequences

- The Figma mockups in *CS329 Designs* are kept as reference, not as a spec.
- The team's work split needs to be agreed again for the new plan. See [[Project State]].
- Open stats and Log out run only in the client, so their subgraphs are empty. Revisit when a
  feature needs to show client-side code (state, navigation) in its subgraph.

---

**Parent:** [[Decisions]]
