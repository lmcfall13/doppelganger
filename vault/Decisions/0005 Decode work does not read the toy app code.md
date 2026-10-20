---
type: decision
status: accepted
updated: 2026-10-20
decided-by: luke
---

# 0005 Decode work does not read the toy app code

## Context

The first decode-side graph mockup (2026-10-20) was drawn from the toy app's source, with its
routes, service functions and type names. That is the graph *encode* is supposed to produce. If
decode copies it, the two directions are no longer independent and comparing them tells us nothing.

## Decision

- **The graph → code side never references the toy app's code.** No function names, routes,
  file paths, type names, or architecture taken from `examples/todo-app/` go into decode graphs
  or mockups.
- **The app's screens and views are allowed.** Decode may use what the user sees, and nothing
  beneath it.
- **Decode nodes are named in plain intent language**, for example "Save to-do" or "To-do list".

## Alternatives considered

- **Drawing the decode graph from the code.** Not taken. It would make decode a copy of encode's
  output.

## Consequences

- Graph → code and code → graph can be compared fairly at the end, because neither one saw the
  other's work.
- Agents working on decode must not open the toy app's source except to look at its screens.

---

**Parent:** [[Decisions]]
