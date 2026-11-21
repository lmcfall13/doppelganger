---
type: decision
status: accepted
updated: 2026-11-14
decided-by: jerry
---

# 0025 The agent runs through the Claude Agent SDK, with an MCP server over the API

## Context

The Workstation's agent panel was a placeholder ([[0016 Workstation is a self-contained tab over the live graph]]).
The agent has to read the graph, features and tests, write explanations, and propose and make
changes ([[Agent Tools and Storage Spec]]).

## Decision

- **The panel runs Claude Code through the Claude Agent SDK** from the server
  (`doppelganger_util/server/src/agent/chat.ts`), in the app's folder, with model
  `claude-opus-5-5`. It uses each teammate's own Claude Code login.
- **Tools without asking:** read, search, edit and write files inside the app's folder, and
  Doppelgänger's MCP tools. **No shell:** tests run through `run_tests`. Edits outside the app's
  folder are refused.
- **No settings files load,** so the repo's `CLAUDE.md` and `AGENTS.md` (rules for building
  Doppelgänger) stay out of the app's agent. The doppelganger skill comes in as a local plugin,
  `doppelganger_util/server/agent-plugin/`.
- **The MCP server is its own package, `doppelganger_util/mcp`,** over stdio. Each tool is one call
  to the HTTP API, so the page and the agent change the same records under the same rules. It can
  also be attached to Claude Code by hand (`npm run dg:mcp`, with `DG_URL`).
- **The chat history is Claude Code's own sessions.** The server lists and reads them through the
  SDK and keeps no copy. Transcript files are never parsed.
- **Citations are text, not a tool:** `dg:cite` links in the agent's replies, parsed by the page.
- **Intentions are not modes.** A bug fix, a feature and a refactor use the same tools.

## Alternatives considered

- **The Messages API with our own tool loop.** Not taken. The agent needs Claude Code's file tools,
  sessions and skills, which the SDK already has.
- **In-process tools instead of an MCP server.** Not taken. A separate server works the same from
  the panel and from Claude Code in a terminal.
- **Letting the agent use a shell.** Not taken. There is no one to approve a command in the panel.

## Consequences

- Since 2026-11-20 the panel also has Build's tools, a second MCP server ([[0035 Build's tools are a second MCP server]]), and works in the open project's folder ([[0031 Projects are folders in projects, one open at a time, with the same layout]]).
- Every message in the panel is billed to the teammate's Claude account.
- An agent turn that needs a command the tools don't cover can't do it; it says so instead.
- Conversations live in Claude Code's session store for the app's folder, on each machine.

---

**Parent:** [[Decisions]]
