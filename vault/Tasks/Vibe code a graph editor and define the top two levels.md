---
type: task
status: doing
owner: luke
lane: interface
week: 2026-W42
due:
blocked_by: []
pr:
updated: 2026-10-26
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

- **2026-10-20 (later):** Luke changed nodes to **typed ports**. Each port is a dot plus a label,
  with inputs on the left and outputs on the right. The dot's color is the data type: magenta for
  string, blue for JSON, green for int, gray for untyped. Wires are straight lines in the type's
  color with the type name above them. The full loop is now drawn: OnClick → POST Request
  (payload + metadata) → Save to-do → To-do list, and Save to-do's `response` → Split
  (status / payload / metadata) → Response Received → Add to list → the end-state phone, which
  shows the new row. A dashed **Await** arrow marks where the app waits for the server.
  Split's `status` (int) now feeds an **If / else** node with cases 200–299, 404 and else. Success
  triggers Response Received, which then runs Add to list. 404 and else trigger **Show error**,
  which links to a third phone, **Error App State**, showing an "Error" pop-up. **Trigger wires**
  (control flow, not data) are black lines with black triangle ports.

- **2026-10-20 (later):** The dashed Await arrow is now an **Await** node with a clock icon. On the
  left it takes the server's `response` (JSON) and a `run` trigger from POST Request's new `sent`
  output. On the right it outputs `response` to Split. Async waits are now nodes, not annotations.

- **2026-10-20 (later):** There are two additions. First, an unwired alternative stacked node (POST
  Request and Await in one node). Second, a **state node**, `Current state`, gray like the app-state
  panels. It brings the current screen in as an input (`list view`), and Add to list now has a `list`
  input, so it has something to add to. A transition reads as (current state + event) → next state.

- **2026-10-26:** **The editor runs.** It is in `packages/editor` (run `npm run editor`), and the
  stack is in [[0008 Graph editor is Electron React and React Flow]]. A node's fields are written
  down in `packages/editor/src/renderer/src/graph/schema.ts`. Level 2 (add a to-do) is the seed
  graph. **Left for done:** drawing Level 1, the screens, in the editor. Luke's direction the same
  day: the Figma is a mockup, not the spec. Execution wires get their own, larger, Blueprints-style
  connector. Scaffold nodes and prototype vs. production are core features.

- **2026-10-26 (later):** Level 1 is drawn: screens are nodes on the same canvas as Level 2, in an
  App lane above Server and Database lanes
  ([[0009 The graph is split into App Server and Database sections]]). Clicking a screen's button
  traces what it runs. **Left for done:** Luke reviews it and picks Rows or Columns.

- **2026-10-26 (evening):** Rows chosen over Columns. Logic nodes now come from a catalog with
  fixed pins ([[0010 Nodes come from a catalog with fixed pins]]). **Left for done:** Luke
  reviews it.

---

**Parent:** [[Tasks]]
