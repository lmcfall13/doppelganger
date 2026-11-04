---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0014 Stack Overview is a collapsible React Flow page

## Context

The process graph needs a view where a person sees the whole backend and opens only the part they
care about. The tool's page has two tabs: **Workstation**, for working on one feature at a time
([[0016 Workstation is a self-contained tab over the live graph]]), and **Stack Overview**, for the
whole graph.

## Decision

- **The page is `doppelganger_util/web`:** React, React Flow for the canvas, and ELK for the
  layout. The graph server serves the built page on `http://localhost:4000`.
- **Stack Overview is the second tab.** The page opens on the Workstation.
- **Collapsing follows the collapse levels** in [[0008 Graph schema v0]]: app → package → folder →
  owner → process. A collapsed group is a box that shows how many processes it holds, a bar of
  their role colors, and how many edges run inside it. Edges between groups merge into one edge
  with a count.
- **A five-detent detail lever, top left, sets every group at once,** like a plane's flap lever:
  app, package, folder, owner, process, left to right. It starts at process, with everything
  open. Clicking a group still opens or closes that group alone. Moving the lever resets
  those clicks. There are no Expand all or Collapse all buttons: the lever's two ends do that.
- **Color is role:** handler blue, middleware amber, implements teal, plain slate. `calls` edges are
  solid and `next` edges are dashed. Setup code is hidden behind a toggle. Unreached processes
  are faded with a dashed border.
- **ELK lays out and routes the edges,** layered left to right, with its inputs sorted so the same
  view always gets the same picture.
- Clicking a process opens its details: role, phase, entry, owner, where it is written, what it
  calls and what calls it, and anything the extractor could not follow.

## Alternatives considered

- **Cytoscape.js with its expand-collapse extension.** Not taken. Collapsing is defined by our
  levels anyway, and React Flow's nodes are plain React, which suits custom cards.
- **Graphviz to SVG.** Not taken. Deterministic, but hardly interactive.
- **A force-directed layout (for example Sigma.js).** Not taken. It moves between runs and hides
  the left-to-right request flow.

## Consequences

- The ELK bundle is about 1.5 MB of the page's 1.8 MB. Fine for a page served locally.
- The collapse logic is a pure module (`doppelganger_util/web/src/collapse.ts`) with tests that
  check every lever position.
- The Workstation draws its graph with its own column layout, not ELK, so the two tabs' pictures
  differ. Revisit when they should look the same.
- Revisit React Flow if graphs reach thousands of nodes.

---

**Parent:** [[Decisions]]
