---
type: decision
status: proposed
updated: 2026-11-04
decided-by: urja
---

# 0023 Feature subgraph extensions and a planning layer

## Context

The Workstation shows what code a feature reaches, but not what data it touches, which button
starts it, or why it exists. The code graph cannot hold any of that: it is generated from code
([[0008 Graph schema v0]]), routes and tables are computed and never stored
([[0018 Routes and tables are read from the code, never stored]]), and objectives and constraints
as graph nodes were rejected ([[0009 Features are what a person does, plus the code it reaches]]).

## Decision

### 1. Extensions to the feature subgraph

Everything here is read from the code each time and drawn only in a feature's view. Nothing is
written to `graph.json` or `features.json`, and the code graph keeps `process` nodes with `calls`
and `next` edges (0008).

- **Tables as nodes.** A feature's tables, already computed (`extractor/src/tables.ts`), are drawn
  as nodes linked to the functions whose SQL names them.
- **Reads and writes.** Each link to a table says whether it reads (`SELECT`) or writes (`INSERT`,
  `UPDATE`, `DELETE`), from the same SQL. This closes the gap listed in 0018. A statement that does
  both is shown as both.
- **Triggers as the entry.** The buttons and keys that start the feature, already parsed
  ([[0017 Features are keyed by the function an interaction runs]]), are drawn first, linked to the
  routes each one calls.
- **Data on each link,** only where the code states it plainly (see open questions).

### 2. The planning layer

- **A fourth layer in its own committed file,** `doppelganger_util/planning.json`, beside
  `features.json`. It points into the other layers by ID (a feature key, a test number such as
  `T001`, a graph node ID, or another planning item), and they never point back (0009).
- **Item types,** each with a permanent ID and plain-language text: `goal` (what the product is
  for), `requirement` (something it must do), `constraint` (a rule it must never break, the fifth
  part of a feature in 0009), `proposed_change` (an edit suggested, not made), `question`
  (something undecided), `issue` (something wrong) and `note` (anything else worth keeping).
- **Links,** stored as from, kind, to:
  - `part_of`: a requirement or constraint belongs to a goal or requirement
  - `constrained_by`: a feature or requirement must obey a constraint
  - `modifies`: a proposed change would edit a feature, a code node or a table
  - `caused_by`: an issue comes from a code node, a test or a change
  - `about`: a question or note refers to anything
- **Reused, never copied:** *checks* is a feature's `tests` in `features.json`
  ([[0019 Features are stored in features.json]]); how a constraint maps to tests is left to
  [[Add constraints]]. *Affects* is the computed subgraph and tables (0018).
- **`failed_at` is live only:** shown after a run or during Replay, never saved
  ([[0020 The mini-app owns its tests, written as headers of data]],
  [[0021 Test steps record which functions ran, and Replay shows only those]]).
- **A link whose target leaves the code is kept and marked stale,** as features are (0017).

## How it shows up

- **Graph:** triggers on the left, then code, then tables, with read and write links styled apart.
  Issues mark the code node they are `caused_by`; a proposed change outlines what it `modifies`.
- **Feature card:** the feature's goal, requirements and constraints, and counts of its open
  questions, issues and notes.
- **Agent panel:** the agent reads planning items for context, and writes its suggestions as
  `proposed_change`, its questions as `question` and its findings as `issue`, each linked to what
  it is about.

## Open questions for Jerry

- Drawing tables as nodes in a feature's view: is that within 0008's "storage is not a node", given
  nothing is written to `graph.json`?
- Drawing triggers puts client code in the view, which [[0010 Backend first, frontend and decode deferred]]
  has kept out of the graph. Is that acceptable for the feature view only?
- Data on links: can it be read reliably? Possible sources are the body in `request(…)`, what a
  handler reads from the request, and function parameter types. None is read today.
- How an issue or question is closed, and who may create each type.

## Alternatives considered

- **Planning types or tables in `graph.json`.** Not taken: the graph must stay reproducible from
  code (0008, 0018).
- **Planning inside `features.json`.** Not taken: it holds one record per feature (0019), and goals,
  questions and issues often span several features or none.
- **Separate `checks` and `affects` links, or saving `failed_at`.** Not taken: they would copy what
  is computed and drift, and test results are not stored (0020).

## Consequences

- One new file, read and written through the API like `features.json`. `graph.json` and the
  extractor's graph do not change; the table reader keeps the SQL verb it already matches.
- The Workstation's graph and feature card grow.
- Revisit when [[Add constraints]] decides how constraints map to tests, or if `planning.json`
  needs a database.

---

**Parent:** [[Decisions]]
