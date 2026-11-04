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

# Add end-to-end tests that press buttons

**Why:** integration tests call the API and unit tests call one function. Neither runs a feature
through its trigger, so nothing tests that the button really sends the request
([[0020 The mini-app owns its tests, written as headers of data]]).

**Done when:** a third test kind exists whose header names the interactions it presses and what it
expects to see. Doppelgänger reads it, lists it under its own kind, and runs it by number like the
others, and the mini-app has at least one, for Log in.

## Notes

- **2026-11-03:** Created.

---

**Parent:** [[Tasks]]
