---
type: decision
status: accepted
updated: 2026-10-24
decided-by: jerry
---

# 0010 Backend first, frontend and decode deferred

## Context

Since the 2026-10-14 meeting the work was split into encode (code → graph) and decode (graph →
code), and each side defined its own levels. Encode's levels came from the code. Decode's levels
were app screens and the logic between them. The two sides never agreed on a schema, so neither
could use the other's work.

## Decision

- **The backend comes first.** The process graph and features are built and tested on the toy
  app's server.
- **The frontend is deferred.** It comes back as part 3 of a feature, its frontend mapping
  ([[0009 Features are an entry plus its reachable set]]), not as graph levels. This means the
  target app's frontend code. The tool's own page is not deferred
  ([[0014 Stack Overview is a collapsible React Flow page]]).
- **Decode is deferred.** There is no separate graph → code effort until the shared schema
  ([[0008 Graph schema v0]]) has been proven on the backend.
- **This replaces the encode/decode split and decode's level decisions.** Those decisions were
  deleted. Git history has their text.

## Alternatives considered

- **Keep both directions in parallel.** Not taken. Without one schema the halves cannot be compared,
  and that comparison was the reason for running both.
- **Frontend first.** Not taken. The frontend's links (props, context, re-renders) are harder to
  extract deterministically than server calls, so they make a worse first test of the schema.

## Consequences

- The Figma mockups in *CS329 Designs* are kept as reference, not as a spec.
- The team's work split needs to be agreed again for the new plan. See [[Project State]].
- Revisit once the backend graph passes its expectations test.

---

**Parent:** [[Decisions]]
