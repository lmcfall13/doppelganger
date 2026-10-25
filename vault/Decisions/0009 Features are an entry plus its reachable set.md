---
type: decision
status: accepted
updated: 2026-10-24
decided-by: jerry
---

# 0009 Features are an entry plus its reachable set

## Context

The proposal wants the graph to hold engineering state, such as objectives and constraints, next to
program structure. If features, data and code all live in one graph, it repeats the readability
problem that code graphs already have, and nothing in it can be checked.

## Decision

- **Features, data and the process graph are three separate layers.** Features and data point into
  the graph by node ID. The graph never holds them.
- **A feature has four parts:**
  1. a free-text description, written by agents
  2. constraints, each mapped to the tests that verify it
  3. a frontend mapping (deferred, [[0010 Backend first, frontend and decode deferred]])
  4. a graph mapping
- **The graph mapping is the feature's entry, plus every process reachable from it.** That is the
  union of every outcome for any input, success and failure together. It is computed, not written.
- **Outcome paths are annotated by the agent.** Each is checked deterministically: it must follow
  real edges from the entry, and together the paths must cover the feature's node set.
- **Data is payloads, exits, test payloads and storage collections,** attached to features and
  tests. Collections a feature touches are derived from the store processes in its node set.

## Alternatives considered

- **Engineering nodes inside the graph** (objectives, constraints and tests as nodes). Not taken.
  The graph would stop being reproducible from code.
- **Features as hand-picked node lists.** Not taken. A hand list misses failure cases. The reachable
  set cannot.

## Consequences

- The toy server's five features (Log in, List, Add, Toggle, Delete) cover all 23 request-phase
  processes ([[Graph and Feature Spec]]).
- The description format, the test-to-constraint tag and the path format are still open.
- Revisit if reachable sets get so large that they stop meaning anything, for example in an app
  where every request passes through one big dispatcher.

---

**Parent:** [[Decisions]]
