---
type: decision
status: accepted
updated: 2026-10-20
decided-by: luke
---

# 0007 Level 2 nodes target screen elements

## Context

The add-a-to-do graph needed the list that is already on screen as an input. There were two ways
to show it. Option A was to point at the **element** the user sees (the list on My todos). Option B
was to point at the **state** behind it (an array of to-dos). In React Native these are the same in
code: a list draws whatever array it is given, so "add to the list" becomes "set a new array with
the item appended". The difference is only in what the graph asks a person to understand.

## Decision

- **Level 2 nodes reference Level 1 screen elements**, for example `My todos › list`, not state
  variables.
- **Each element declares its binding once, on the Level 1 screen**, for example
  `list · bound to: to-dos`. The agent uses the binding to write the state update.
- Element-reference nodes are gray, like the app-state panels, so they read as "from the screen"
  and not as logic.

## Alternatives considered

- **Option B: state nodes that output the state directly.** Not taken. It asks the user to think in
  state variables, and it repeats the binding in every graph.

## Consequences

- Users point at what they see, which fits [[0006 Level 1 is app states and Level 2 is transition logic]].
- The agent must read the binding and write an update that makes a new array instead of changing
  the old one, using the current value. That is the `prev =>` form, which matters because the
  update runs after an await.
- Open: whether the end-state list is drawn as the same element, and how to show when several
  elements share one binding.

---

**Parent:** [[Decisions]]
