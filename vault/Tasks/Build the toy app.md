---
type: task
status: review
owner: luke
lane: graph
week: 2026-W42
due:
blocked_by: []
pr:
updated: 2026-10-11
---

# Build the toy app

**Why:** the first graph gets built from this code ([[Project State]]).

**Done when:** all five must-have features in [[Toy App Spec]] work in the web build, and
`npm run todo:test` and `npm run todo:typecheck` pass.

## Notes

- **2026-10-11:** Built in `projects/todo-app/`. 8 tests pass (2 shared, 6 server, including 3
  access-rule tests), and all three packages typecheck. Tested by hand in the web build: log in,
  add, toggle, delete, and Stats showed the right counts, with no console errors. Not yet tried on
  iOS or Android. Waiting for a person to set `done`.

---

**Parent:** [[Tasks]]
