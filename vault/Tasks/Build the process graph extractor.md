---
type: task
status: todo
owner:
lane: graph
week: 2026-W44
due:
blocked_by: [open decision 1 in Project State]
pr:
updated: 2026-10-24
---

# Build the process graph extractor

**Why:** Every other part of the plan points into the process graph ([[0008 Graph schema v0]]).

**Done when:** Running the extractor on `examples/todo-app/server/` produces exactly the expected
output in [[Graph and Feature Spec]] (29 processes, 27 `invokes` edges, 0 unresolved, with every
attribute filled in), two runs produce byte-identical output, and both checks run as tests.
`code-to-graph/` is deleted in the same change.

## Notes

- **2026-10-24:** Created when the plan was reset. Built on the TypeScript compiler API, proposed
  as ts-morph. The three setup-phase rules (full paths, middleware chain, interface dispatch) are
  the hard part.

---

**Parent:** [[Tasks]]
