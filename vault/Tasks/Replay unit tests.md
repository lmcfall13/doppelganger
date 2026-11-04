---
type: task
status: todo
owner:
lane: interface
week:
due:
blocked_by: []
pr:
updated: 2026-11-03
---

# Replay unit tests

**Why:** Replay works for integration-test steps only
([[0021 Test steps record which functions ran, and Replay shows only those]]). A unit test calls one
function directly, so there is no request to start the dot from.

**Done when:** a unit test's run records the functions its call ran, and Replay shows them in the
Workstation's graph, starting from the function the test calls.

## Notes

- **2026-11-03:** Created. The mini-app has no unit tests yet.

---

**Parent:** [[Tasks]]
