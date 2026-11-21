---
type: decision
status: accepted
updated: 2026-11-20
decided-by: jerry
---

# 0035 Build's tools are a second MCP server

## Context

The agent works on a project's screens when Build hands it work
([[0033 Build designs proposed screens, and only the agent writes code]]). It needs to read
Build's screens, draw on Build when asked to plan, write a screen or link from the template after
Approve, and typecheck the phone app without a shell. The review on PR #8 asked for Build's API
to be wrapped as its own MCP server, which Luke owns from then on.

## Decision

- **`doppelganger_util/mcp-build` (`@doppelganger/mcp-build`) is a second MCP server** over stdio,
  built like `doppelganger_util/mcp`: each tool checks its input and makes one call to the API in
  `doppelganger_util/server/src/api/screens.ts`, which holds the rules. Its tools:
  - `list_screens`
  - `propose_screen`, `propose_link`, `describe_screen`, `cancel_screen`: rows only, no code
  - `create_screen`, `add_link`: the template writers
  - `check_types`
- **The agent panel attaches it beside `doppelganger`** (`doppelganger_util/server/src/agent/chat.ts`)
  and allows its tools. The skill says how to build a screen handed over from Build.
- **Luke owns the package** from 2026-11-20, as the review on PR #8 says.

Amends [[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]: the
panel has two MCP servers, and there is no separate CLI writer.

## Alternatives considered

- **Build's tools in the existing MCP server.** Not taken: separate packages let separate owners
  change them, and the graph's tools stay about the graph.
- **The agent writing screens with file tools only.** Kept as an option: it may still edit files
  itself; the template writers make a screen that Build reads back reliably.

## Consequences

- `npm run dg:test` and `dg:typecheck` include the package; `npm run dg:mcp-build` starts it by hand
  with `DG_URL`.
- A change to Build's API needs a matching change in this package, by its owner.

---

**Parent:** [[Decisions]]
