---
type: task
status: todo
owner:
lane: graph
week: 2026-W44
due:
blocked_by: []
pr:
updated: 2026-10-24
---

# Define the feature annotation format

**Why:** Features are how intent and constraints attach to the graph
([[0009 Features are an entry plus its reachable set]]).

**Done when:** A written format covers a feature's description, its constraints and their test
tags, its entries, and its data (payloads, exits, collections). The toy server's five features
(Log in, List, Add, Toggle, Delete) are written in it, and the reachable set and collections of
each one match the table in [[Graph and Feature Spec]].

## Notes

- **2026-10-24:** Created when the plan was reset. Agent-annotated paths are left out on purpose.
  They get their own design pass, as part of agent annotations.

---

**Parent:** [[Tasks]]
