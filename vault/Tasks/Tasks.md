---
type: map
status: active
updated: 2026-10-10
---

# Tasks

**The team board.** Every piece of work someone owns is one file in this folder. The board below
is a query over those files, so it can never go stale. **Never keep a task list by hand in any
note.** Make a task file and the board finds it.

![[Team Board.base#Board]]

## How a task works

- Make one from `Templates/Task Template.md`. Name it as an imperative, like
  `Write schema v0.md`.
- **`status`:** `todo` → `doing` → `review` → `done`. Use `blocked` when it is waiting on
  something, and name what in `blocked_by`.
- **`owner`:** a teammate's first name in lowercase. **`lane`:** `graph`, `agent`, `interface`,
  `eval` or `infra`. **`week`:** the ISO week it is planned for (`2026-W42` is the week of Oct 11).
- **Each task states its done condition.** An agent that meets it sets `review` and links the
  commit. Only a person sets `done`.

Other views: [[Team Board.base#By owner]] · [[Team Board.base#By week]] ·
[[Team Board.base#Blocked]] · [[Team Board.base#Done]]

Tasks are found by query, so this map does not list them one by one.

---

**Parent:** [[Doppelganger]]
