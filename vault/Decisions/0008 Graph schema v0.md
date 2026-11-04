---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0008 Graph schema v0

## Context

The earlier encoder draft made everything a node: repositories, directories, files, functions,
types, routes, screens and tests, with nine edge kinds. The first extracted graph (the deleted
`code-to-graph/`) showed the cost. Its nodes were files and folders, so a file name stood in for
the component and the behavior inside it, and its only edge was `contains`. A graph like that
cannot show what runs when a request comes in.

## Decision

- **One node kind: `process`.** An executable unit that request data passes through: a named
  function, a route handler, a middleware closure, or a store method.
- **Two edge kinds: `calls`** (A's code calls B, and B returns) **and `next`** (Express hands the
  request from A to B because of registration order). In `graph.json` each is a plain adjacency
  list of node IDs.
- **A call through an interface is a `calls` edge to the one implementation.** With zero, or two
  or more, implementations it is `unresolved`. There is no `via` attribute: the target's
  `implements <I>` role already says the call went through `I`.
- **Containers are attributes, not nodes.** Each process carries `package`, `file`, `lines` and
  `owner` (the nearest enclosing class or function process). The directory comes from `file`.
- **Collapse levels, outermost first: repository → package → directory → owner → process.**
  Directories are flat folder paths. `file` is a location, not a level, and not merged with
  `owner`.
- **`role` is detected from a fixed table of framework patterns** on resolved types, and is shown as
  color: `handler`, `middleware`, `implements <I>`, `plain`.
- **`phase` is derived from the edges:** `request` if a handler or middleware reaches it, `setup` if
  only module-level code does, `unreached` otherwise. **`entry`** is a handler's method and full
  path.
- **Types, tests and storage are not nodes.** Types and storage belong to the data layer. Tests
  belong to features ([[0009 Features are what a person does, plus the code it reaches]]).
- **Extraction is deterministic.** Code outside the supported patterns produces `unresolved`,
  never a guess.

The full schema, the role table and the expected output for the toy server are in
[[Graph and Feature Spec]].

## Alternatives considered

- **The encoder draft's taxonomy** (ten node kinds, nine edge kinds). Not taken. It mixes where
  code lives, what code runs and what data flows into one graph, and most of its edges (`contains`,
  `uses-type`) say nothing about behavior.
- **One `invokes` edge with `mode` and `via` attributes.** The first version of this decision.
  Replaced the same day by two plain edge kinds: `via` only repeated the target's role in the toy
  app, and two adjacency lists are simpler to read than tuples.
- **An `exported` attribute.** Dropped. It was vague for store methods (not exported, yet called
  from other files), and the incoming edges show who depends on a process more exactly.
- **Phase as "reachable from an HTTP entry".** Corrected: middleware runs before the handler, so
  nothing reaches it from the handler, and it would have been marked `setup`.
- **Merging file and owner into one "module" level.** Not taken. They coincide in the toy app, but a
  file is a location and an owner is a unit of behavior.
- **One node per branch inside a process** (for example "handler, 400 case"). Not taken. Outcome
  paths are recorded from test runs instead ([[0021 Test steps record which functions ran, and Replay shows only those]]).

## Consequences

- The toy server is 29 processes, 24 `calls` and 4 `next` (with the SQLite store), small enough to
  check by hand. `doppelganger_util/extractor/test/extract.test.ts` checks it exactly.
- The [[Glossary]] defines Process, Calls, Next, Owner, Phase and Collapse level to match.
- Revisit `via` if a target app has two implementations of an interface on purpose.
- Revisit the edge kinds if a framework hands off control in a way neither kind describes.

---

**Parent:** [[Decisions]]
