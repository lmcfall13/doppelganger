---
type: task
status: todo
owner:
lane: graph
week:
due:
blocked_by: []
pr:
updated: 2026-11-03
---

# Test the two authentication holes

**Why:** stub auth has two known holes: no password, and a token that is the user's id and never
expires ([[0011 The toy app stores data in SQLite]], [[Toy App Spec]]). Nothing states them as
tests yet.

**Done when:** the mini-app has a numbered integration test for each hole, mapped to its feature
(Log in, Log out) in `features.json`, and the team has decided whether the holes are fixed or kept
as fixture material.

## Notes

- **2026-11-03:** Created from the security check in [[Toy App Spec]].

---

**Parent:** [[Tasks]]
