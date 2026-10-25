---
type: decision
status: accepted
updated: 2026-10-24
decided-by: jerry
---

# 0008 Graph schema v0

## Context

The earlier encoder draft made everything a node: repositories, directories, files, functions,
types, routes, screens and tests, with nine edge kinds. The first extracted graph
(`code-to-graph/`) showed the cost. Its nodes were files and folders, so a file name stood in for
the component and the behavior inside it, and its only edge was `contains`. A graph like that
cannot show what runs when a request comes in.

## Decision

- **One node kind: `process`.** An executable unit that request data passes through: a named
  function, a route handler, a middleware closure, or a store method.
- **One edge kind: `invokes`,** with `mode` (`call` or `next`) and `via` (`direct` or the interface
  it went through).
- **Containers are attributes, not nodes.** Each process carries `package`, `directory` and
  `owner` (nearest enclosing class, or the factory whose return value holds it).
- **Collapse levels, outermost first: repository → package → directory → owner → process.**
- **`file` is an attribute of each process, not a level and not merged with `owner`.** It gives the
  location and whether the process is exported.
- **`role` is detected from a fixed table of framework patterns** on resolved types, and is shown as
  color. **`phase`** is `request` or `setup`. **`entry`** is a handler's method and full path.
- **Types, tests and storage are not nodes.** Types and storage belong to the data layer. Tests
  belong to features ([[0009 Features are an entry plus its reachable set]]).
- **Extraction is deterministic.** Code outside the supported patterns produces `unresolved`,
  never a guess.

The full schema, the role table and the expected output for the toy server are in
[[Graph and Feature Spec]].

## Alternatives considered

- **The encoder draft's taxonomy** (ten node kinds, nine edge kinds). Not taken. It mixes where
  code lives, what code runs and what data flows into one graph, and most of its edges (`contains`,
  `uses-type`) say nothing about behavior.
- **Merging file and owner into one "module" level.** Not taken. They coincide in the toy app, but a
  file is a location and an owner is a unit of behavior.
- **One node per branch inside a process** (for example "handler, 400 case"). Not taken. Outcome
  paths are annotated by the agent instead.

## Consequences

- The toy server is 29 processes and 28 edges (with the SQLite store), small enough to check by
  hand.
- `code-to-graph/structure_graph.py` is superseded. Delete it in the commit that adds the new
  extractor.
- The [[Glossary]] defines Process, Invokes, Owner and Collapse level to match.
- Revisit if a framework needs a second edge kind that `mode` cannot express.

---

**Parent:** [[Decisions]]
