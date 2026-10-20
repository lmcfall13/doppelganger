---
type: task
status: todo
owner: tim
lane: eval
week: 2026-W42
due:
blocked_by: []
pr:
updated: 2026-10-20
---

# Set up encode and decode evals

**Why:** Both directions need a measure. Graph → code output can be compared with the toy app it should reproduce, and the agent side can be tested on broken codebases.

**Done when:** At least one eval runs end to end on the toy app and reports a number.

## Notes

- **2026-10-14:** Assigned at [[Meeting 2026-10-14]]. Ideas from the meeting: compare decoded code with the baseline; use SWE-bench broken codebases against Claude or Cursor, scoring both locating the issue and explaining it.

---

**Parent:** [[Tasks]]
