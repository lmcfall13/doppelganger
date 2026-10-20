---
type: decision
status: accepted
updated: 2026-10-20
decided-by: team (meeting 2026-10-14)
---

# 0004 Work splits into encode and decode pairs

## Context

The proposal's three lanes were never authoritative. At [[Meeting 2026-10-14]] Luke argued that
existing projects all go code → graph and run into readability limits, while nobody builds an app
*from* a human-designed graph. The two directions are mostly independent of each other, so they
can be built in parallel.

## Decision

- **Luke and Urja own decode** (graph → code): the graph editor, node design, the top abstraction
  levels, and how users build and annotate a graph.
- **Tim and Jerry own encode** (code → graph): the deterministic extractor, making its output
  readable by agents and users, and the evals.
- **The toy app (`examples/todo-app/`) is the shared baseline** for both pairs, so decode's output
  can be compared with the code encode reads in.
- **Both pairs target the top two abstraction levels first.**

## Alternatives considered

- **The proposal's three lanes** (interface / eval / back end). Not taken. That split put
  encode and decode in one lane and left graph → code without a clear owner.
- **Each pair picks its own baseline app.** Luke offered this. Tim preferred one shared ground
  truth, and the others agreed.

## Consequences

- Encode and decode meet only at the schema, so the schema is where the pairs have to agree.
- [[Encoder Spec]] was drafted by Luke before the split and now belongs to Tim and Jerry.
- Urja expects all four to cross over at times, especially on evals. Revisit this if one pair's
  work blocks the other's.

---

**Parent:** [[Decisions]]
