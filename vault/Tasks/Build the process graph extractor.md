---
type: task
status: review
owner: jerry
lane: graph
week: 2026-W43
due:
blocked_by: []
pr:
updated: 2026-10-24
---

# Build the process graph extractor

**Why:** Every other part of the plan points into the process graph ([[0008 Graph schema v0]]).

**Done when:** Running the extractor on `examples/todo-app/server/` produces exactly the expected
output in [[Graph and Feature Spec]] (29 processes, 24 `calls`, 4 `next`, 0 unresolved, with every
attribute filled in), two runs produce byte-identical output, and both checks run as tests.
`code-to-graph/` is deleted in the same change.

## Notes

- **2026-10-24:** Created when the plan was reset. Built on the TypeScript compiler API, proposed
  as ts-morph. The three setup-phase rules (full paths, middleware chain, interface dispatch) are
  the hard part.
- **2026-10-24:** Built in `doppelganger_util/extractor` on ts-morph
  ([[0012 The tool is TypeScript-only, built on ts-morph]]). `npm run dg:graph` writes
  `doppelganger_util/graph.json`. `npm test -w @doppelganger/extractor` passes 10 tests:
  - the exact expected graph
  - byte-identical output on a second run
  - the committed `graph.json` matching a fresh run
  - a fixture app (`test/fixtures/unsupported/`) whose computed path, `app[method](…)`, function
    passed as a value and interface with two implementations all come out `unresolved`, and
    whose dead functions come out `unreached`

  `code-to-graph/` was deleted in the commit before. The schema changed while building (two edge
  kinds, no `via`, no `exported`, `unreached`), and [[0008 Graph schema v0]] and the spec were
  updated to match.

---

**Parent:** [[Tasks]]
