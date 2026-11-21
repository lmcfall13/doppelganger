---
type: decision
status: accepted
updated: 2026-11-20
decided-by: jerry
---

# 0034 The agent chooses what the graph shows with a scope

## Context

The Workstation graph shows the open feature's subgraph, worked out from the code
([[0016 Workstation is a self-contained tab over the live graph]]), and proposals are drawn over
a feature. Work handed over from Build ([[0033 Build designs proposed screens, and only the agent writes code]])
often has no feature yet: a screen that isn't built has no button, so nothing reaches its future
server code. The agent still has to show the part of the graph it will work from, or show that it
starts from scratch.

## Decision

- **Two ways the graph gets what to show:**
  - A feature is open: its subgraph, worked out from the code, as before.
  - The agent sets a **scope** with the MCP tool `set_scope`: a title, the node IDs it will work
    from (none to start from scratch), and the Build screen it is for, if any. The graph shows
    those nodes and the graph's own edges between them.
- **A scope is saved** in the `scope` table
  ([[0032 One database holds every project's knowledge, keyed by project]]). It is opened on the
  page, with a banner saying the agent chose it, and saved scopes can be opened again.
- **A proposal is drawn over a feature or a scope, exactly one.** Over a scope, it may only remove
  the scope's own nodes. Approve, Cancel and done detection work as they do for a feature's.
- **Citations can name a scope,** `dg:cite?scope=<id>&nodes=…`, in place of a feature.
- Explanations (stage and part) stay per feature: once the screen is built, its button is a
  feature and is explained as usual.

## Alternatives considered

- **Proposals only over features.** Not taken: work for a screen with no feature yet could not be
  shown.
- **The page working out the scope from the screen.** Not taken: before the code exists, only the
  agent knows which functions the work needs.

## Consequences

- A scope's nodes can leave the graph when the code changes; they are then not shown, and the
  agent sets a new scope.
- The page has two kinds of open view; zoom, tests and the feature card stay feature-only.

---

**Parent:** [[Decisions]]
