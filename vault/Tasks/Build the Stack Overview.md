---
type: task
status: review
owner: jerry
lane: interface
week: 2026-W43
due:
blocked_by: []
pr:
updated: 2026-10-24
---

# Build the Stack Overview

**Why:** People need to see the whole process graph and open only the part they care about, and
the page has to stay current while the code changes
([[0013 The graph file is the source of truth, served and watched on port 4000]],
[[0014 Stack Overview is a collapsible React Flow page]]).

**Done when:**
- `npm run dg` serves the Stack Overview on `http://localhost:4000`.
- A five-detent detail lever (app → process) sets the level, starting at process, and single
  groups still open and close in place.
- A change to the toy server's code shows up on the page without a reload.
- The server and collapse tests pass.

## Notes

- **2026-10-24:** Built.
  - **Graph server:** `doppelganger_util/server`, with 5 tests.
  - **Page:** `doppelganger_util/web`. 5 tests check its folder view against the spec.
  - **Checked by hand in Edge:**
    - default view, a folder opened, expand all, a handler selected, setup shown
    - dark mode and phone width
  - **Live update:** adding a function to `todoService.ts` showed it as `unreached` within about
    a second. Reverting it brought `graph.json` back to the committed version.
- **2026-10-24:** Replaced Expand all and Collapse all with the detail lever. 8 collapse tests
  cover every lever position. Checked in Edge: each detent, opening the app box at the app
  detent, and the arrow, Home and End keys.

---

**Parent:** [[Tasks]]
