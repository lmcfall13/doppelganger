---
type: task
status: todo
owner: urja
lane: interface
week: 2026-W45
due:
blocked_by: []
pr:
updated: 2026-11-04
---

# Polish the Workstation front end

**Why:** the Workstation was built for function first
([[0016 Workstation is a self-contained tab over the live graph]]). Front-end details were left to
adjust later.

**Done when:** the issues below are fixed or dropped by a person, and `npm run dg:test` and
`npm run dg:typecheck` pass.

## Notes

- **2026-11-03:** Created with the known issues:
  - In the column layout an edge can pass behind another box, which makes Replay's order hard to
    follow. The banner spells it out in words for now.
  - Long labels and keys wrap.
  - The Workstation's layout differs from Stack Overview's ELK layout.
  - Drag and drop for a feature's layout. `features.json` already has a `layout` field, which is
    empty.
  - The agent panel is a placeholder ([[Connect the agent through an MCP and a skill]]).

---

**Parent:** [[Tasks]]
