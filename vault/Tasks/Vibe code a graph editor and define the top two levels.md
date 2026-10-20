---
type: task
status: doing
owner: luke
lane: interface
week: 2026-W42
due:
blocked_by: []
pr:
updated: 2026-10-20
---

# Vibe code a graph editor and define the top two levels

**Why:** Decode needs a graph to decode. The team cannot draw one until a node's contents and the top two abstraction levels are named ([[0004 Work splits into encode and decode pairs]]).

**Done when:** A running node editor prototype exists, a node's fields are written down, and the toy app is drawn at the top two levels.

## Notes

- **2026-10-14:** Assigned at [[Meeting 2026-10-14]]. Pairs with Urja. Luke called the levels a design problem that needs exploration first. Jerry's starting suggestion for the top level: front end, back end, services, database.

- **2026-10-20:** Mockup in the Figma file *CS329 Designs*
  (https://www.figma.com/design/Cnm7ZX6AyCYIAWWjVZ1HmA/CS329-Designs), frame
  `L1 · To-do screen + system graph`. A mid-fi pass drawn from the toy app's code was rejected, for
  fidelity and because of [[0005 Decode work does not read the toy app code]]. The current version is
  bare-bones: the My todos screen beside a graph for saving a new to-do. The App side has Add button,
  Send to backend and Show list. The Backend side has Save to-do and To-do list.

---

**Parent:** [[Tasks]]
