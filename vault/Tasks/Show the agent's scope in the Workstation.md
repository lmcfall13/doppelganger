---
type: task
status: review
owner: jerry
lane:
week: 2026-W47
due:
blocked_by: []
pr:
updated: 2026-11-20
---

# Show the agent's scope in the Workstation

**Why:** work handed over from Build often has no feature yet, so the agent must choose the part of
the graph it works from ([[0034 The agent chooses what the graph shows with a scope]]).

**Done when:** `set_scope` saves a scope and opens it on the page with a banner, `propose` takes a
scope, its proposals are drawn with Approve and Cancel, saved scopes can be opened again, and
citations can name a scope. `npm run dg:test` passes.

## Notes

- **2026-11-20:** Built on `Jerry` (commit `9674aa6`). Checked on a copy at port 4100: a scope opened
  with its banner, took a proposal, refused removing a node outside it, and reopened from the picker.
  In the real agent run, the agent set a scope on `createApp` for Counter's Stats screen and proposed
  over it.

---

**Parent:** [[Tasks]]
