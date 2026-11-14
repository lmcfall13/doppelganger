---
type: task
status: todo
owner:
lane: interface
week:
due:
blocked_by: []
pr:
updated: 2026-11-13
---

# Show feature explanations in the Workstation

**Why:** explanations are how the user understands what a feature's code is for
([[0023 Features are explained by stage and part, with a project glossary]]). Nothing stores or
draws them yet.

**Done when:**
- **Stored:** the project glossary and each feature's explanation are saved and read through the
  API. Where they are stored is not decided yet.
- **Drawn:** the Workstation draws an open feature at the Story, Parts and Code zooms, and shows its
  selections.
- **Kept up to date:** when the graph changes, annotations move, go stale or are marked "check"
  as 0023 says, with a test for each case.
- **Shown working:** Delete a to-do, explained by hand, gives the tree in [[Graph and Feature Spec]].
- **Checks:** `npm run dg:test` and `npm run dg:typecheck` pass.

## Notes

- **2026-11-13:** Created. The agent writes explanations through
  [[Connect the agent through an MCP and a skill]]. Until then they can be written by hand to test
  the page.

---

**Parent:** [[Tasks]]
