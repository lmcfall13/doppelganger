---
type: task
status: review
owner: jerry
lane: interface
week: 2026-W46
due:
blocked_by: []
pr:
updated: 2026-11-14
---

# Show feature explanations in the Workstation

**Why:** explanations are how the user understands what a feature's code is for
([[0023 Features are explained by stage and part, with a project glossary]]). Nothing stores or
draws them yet.

**Done when:**
- **Stored:** the project glossary and each feature's explanation are saved and read through the
  API ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]).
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
- **2026-11-14:** Built:
  - `2cefd37`: the database, seeded from `features.json`.
  - `009f537`: the glossary, annotations, titles, selections and proposals behind the API, with
    fingerprints and the rules for when the code changes, each tested.
  - `0699ba7`: the Story, Parts and Code zooms, selections, the Glossary tab, and proposals drawn
    over the graph.
  - **Shown working** on a copy: Delete a to-do, explained through the MCP tools as in
    [[Graph and Feature Spec]], gives three titled stages, nine parts, and ★ on five functions.
    Renaming `toTodo` with its code unchanged kept its annotation; editing `removeTodo` marked it
    check, and putting the code back cleared it.

---

**Parent:** [[Tasks]]
