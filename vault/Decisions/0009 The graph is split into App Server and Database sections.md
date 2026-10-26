---
type: decision
status: accepted
updated: 2026-10-26
decided-by: luke
---

# 0009 The graph is split into App Server and Database sections

## Context

Editor v0 ([[0008 Graph editor is Electron React and React Flow]]) looked too much like Unreal
Engine Blueprints for a tool about building apps. Luke asked on 2026-10-26 for three changes:

- A visual style made for app development.
- **The app's screens on the graph, as in Figma:** click a button and see what it runs, from the
  press, through the app's logic, to the server.
- **Defined sections for the app, the server and the database.**

## Decision

- **Every node has a section: `app`, `server` or `database`.** Each section is a lane on the
  canvas, and a node's lane is its section. Dragging a node to another lane moves it there. Decode
  will use the section to decide where a node's code goes.
- **Screens are nodes** (Level 1, [[0006 Level 1 is app states and Level 2 is transition logic]]).
  A screen's interactive elements carry its pins: a button starts a flow, a field gives its text,
  and a list can be read and set. A flow that ends on a screen state comes in at the screen's top
  pin. This replaces 0007's separate element nodes: a wire now leaves the element itself.
- **Clicking a screen element traces its flow.** The path lights up, everything else fades, and a
  panel lists the steps in order, marking each hop between sections.
- **The lanes are stacked rows**, App over Server over Database, and flow runs left to right.
- **Light, Figma-like cards** in place of the dark Blueprints look. Flow pins stay larger than data
  pins and sit at the top of a card. Flow wires are right-angled with arrowheads, data wires are
  curves in their type's color, and a wire that crosses sections is dashed.

## Alternatives considered

- **Columns (sections side by side).** Built and compared against Rows on 2026-10-26, then
  dropped. A reply has to run back left into the App, which breaks left-to-right flow. **Rows won**
  (Luke): stacked lanes add hierarchy, and the gap a call leaves in the App lane while the server
  works shows the app waiting, so what is going on reads faster.
- **Sections as a tag with no lanes.** Not taken, because Luke asked for visibly defined sections.

## Consequences

- An agent reading the graph gets where each piece runs, not only what it does.
- **Lanes follow their nodes** (Luke, 2026-10-26). Each lane keeps a fixed home band. Where one
  of its nodes sticks out, the lane grows a stepped bulge, with only 90° corners, and the bulge is
  **cut out of the lane it reaches into**. Nothing else moves: lanes do not push each other, and
  a bulge that goes all the way through a lane splits it in two. The spacing constants are in
  `packages/editor/src/renderer/src/graph/layout.ts`.
- Revisit 0007 if a screen element needs a pin that its kind does not give.

---

**Parent:** [[Decisions]]
