---
type: task
status: todo
owner:
lane: graph
week:
due:
blocked_by: []
pr:
updated: 2026-11-13
---

# Add constraints

**Why:** constraints are the fifth part of a feature and are not built
([[0009 Features are what a person does, plus the code it reaches]]). They must not be hardcoded,
which is why the first Workstation's `features.data.ts` was removed.

**Done when:** a decision fixes what a constraint is, where it is stored and how it links to the
mini-app's tests. The access rule (users only see and change their own todos) is recorded as the
first one, linked to a numbered test that checks it.

## Notes

- **2026-11-03:** Created. The access rule has no test now. Its old test was removed when the tests
  were cut to two ([[0020 The mini-app owns its tests, written as headers of data]]).
- **2026-11-13:** Constraints belong to the explanation level, on top of the dependency graph
  ([[0023 Features are explained by stage and part, with a project glossary]]). How they are encoded
  is still open.

---

**Parent:** [[Tasks]]
