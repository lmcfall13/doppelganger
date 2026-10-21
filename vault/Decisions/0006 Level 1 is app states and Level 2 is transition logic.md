---
type: decision
status: accepted
updated: 2026-10-20
decided-by: luke
---

# 0006 Level 1 is app states and Level 2 is transition logic

## Context

[[Meeting 2026-10-14]] set both pairs on "the top two abstraction levels" without naming them.
Jerry asked three times. The first decode mockup tried front end / back end / services / data as
the top level. While drawing the add-a-to-do graph, Luke reframed it.

## Decision

For the decode (graph → code) side:

- **Level 1 is the app's states, meaning its screens.** For example: the to-do list before adding,
  the list with the new item, and the list with an error pop-up.
- **Level 2 is the transition logic between two states.** This is the node graph that runs when
  the user acts: an event, the request, the server's work, the response, branching on the status,
  and the change that produces the next state.

So a Level 1 edge (state A → state B) expands into a Level 2 graph.

## Alternatives considered

- **Front end / back end / services / data as Level 1.** Not taken. That describes how the system is
  built, not what the user experiences, and it is closer to what encode extracts from code.

## Consequences

- The Figma mockup in *CS329 Designs* is a Level 2 graph for one transition: Start App State →
  End App State, with Error App State as the failure branch.
- The App and Server boxes stay inside Level 2 as regions. They no longer define a level.
- Still open: whether encode's levels use the same names.

---

**Parent:** [[Decisions]]
