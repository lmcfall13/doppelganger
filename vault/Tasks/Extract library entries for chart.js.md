---
type: task
status: doing
owner: tim
lane: graph
week: 2026-W44
due:
blocked_by: []
pr:
updated: 2026-10-26
---

# Extract library entries for chart.js

**Why:** chart.js has no Express routes, so nearly its whole graph came out `unreached`. Entries
from its exports put its public API in the `request` phase
([[0015 Library entries are what its API files export]]).

**Done when:** `npm run dg:test` and `npm run dg:typecheck` pass, the extractor's `a library`
tests pass on `doppelganger_util/extractor/test/fixtures/library/`, and the change is committed.

## Notes

- 2026-10-26: built, not committed. All tests (27) and typecheck pass. On chart.js: 757 `request`,
  28 `setup`, 366 `unreached`, 279 `api`. Before: 0, 48, 1,103, 0.
- 2026-10-26: chart.js is a local target only (`target.local.json`, gitignored). The committed
  target and `graph.json` stay the toy server's.

---

**Parent:** [[Tasks]]
