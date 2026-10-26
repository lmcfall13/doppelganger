---
type: decision
status: accepted
updated: 2026-10-26
decided-by: luke
---

# 0010 Nodes come from a catalog with fixed pins

## Context

In editor v1 every logic node was free-form: any title, any pins. Luke, 2026-10-26: the nodes
"are all blending together" and seem "very arbitrary". He wants each kind of node defined and
designed to show what it does, with a set list of parameters, so nodes work plug-and-play. His
example: a Call server node says POST or GET, not "call server", and always has what a request
needs, such as its payload.

## Decision

- **Every logic node is an instance of a catalog definition**
  (`packages/editor/src/renderer/src/graph/catalog.ts`). A definition fixes the node's name,
  family, icon, home section, settings, and pins. A node stores only its definition and its
  settings. Its pins always come from the catalog.
- **Settings can change the pins.** A Call server node's method is a badge: POST, PUT and PATCH
  send a `payload`, while GET and DELETE send a `query`. A Query node's operation (insert, find,
  update, delete) sets its inputs and outputs. Changing a setting drops wires to pins that went away.
- **The first catalog:** Call server, Wait for reply, Add to list and Show message (App); Server
  route, Validate and Reply (Server); Query and Table (Database); Check status and If
  (anywhere); and **Custom**, the one node whose pins are its own, for anything the catalog does
  not cover yet.
- **One color per family:** network blue, waiting amber, control violet, screen pink, data green,
  custom slate. A card leads with a large icon in that color, the kind with its badges, then a
  16px title. Method badges use the colors API tools such as Postman use.
- **A palette places catalog nodes.** A node with a home section lands in that lane wherever it
  is dropped. A **Node library** view shows one of every node and variant, for designing them.

## Alternatives considered

- **Free-form nodes with suggested pins.** Not taken: it is the arbitrariness Luke asked to remove.
- **Payload on every server call regardless of method.** Luke gave this as an example, not a
  rule. A GET has no body, so the method decides.

## Consequences

- Decode gets a known vocabulary: each definition can map to a code template, which is easier to
  generate and to evaluate than free text.
- The catalog will grow, and every addition is a design decision. The palette and library make
  gaps visible.
- A dropped wire still makes a Custom node. Revisit when dropping a wire should offer the
  catalog nodes that fit, as Blueprints does.

---

**Parent:** [[Decisions]]
