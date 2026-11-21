---
type: task
status: review
owner: jerry
lane: agent
week: 2026-W46
due:
blocked_by: []
pr:
updated: 2026-11-15
---

# Connect the agent through an MCP and a skill

**Why:** the Workstation's agent panel is a placeholder
([[0016 Workstation is a self-contained tab over the live graph]]). The agent has to read the
graph, the features and the mini-app's tests, run tests on demand while it builds, and write
feature descriptions. This is how the graph reaches the agent (open decision 3 in
[[Project State]]).

**Done when:** the agent panel sends a prompt to a model with a Doppelgänger skill loaded and a
custom MCP server attached. Through it the agent can read features, a feature's subgraph and
the test list, run tests by number, and set a feature's description, which then shows on the
feature card.

## Notes

- **2026-11-03:** Created. The MCP's tools can sit on the existing API (`GET /api/features`,
  `PATCH /api/features/:key`, `GET /api/tests`, `POST /api/tests/run`). The skill tells the agent
  that tests live in the mini-app, are numbered, and run on demand.
- **2026-11-03:** The rules for an agent building the mini-app go in this skill, not in
  `projects/todo-app/mobile/AGENTS.md`:
  - send every request through `request(method, path)`, or the route finder reports it unresolved
  - put actions on built-in elements
  - write each test with `integrationTest` or `unitTest` and the next free `T###` number, or it is
    flagged as unstructured
- **2026-11-13:** The agent also writes explanations: the project glossary, and each feature's
  stages, parts, key functions, notes and selections
  ([[0023 Features are explained by stage and part, with a project glossary]]). The MCP's other
  tools are the operations level, which is still to be designed
  ([[Design the intention and operation levels]]).
- **2026-11-14:** The full tool list, and the database behind it, are drafted in
  [[Agent Tools and Storage Spec]].
- **2026-11-14:** Built ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]):
  - `4301668`: the `@doppelganger/mcp` server with the spec's 16 tools, and the skill.
  - `7a57e2a`: the agent panel runs Claude Code through the Agent SDK, with streaming, past
    conversations and citations.
  - `aaa64f7`: `show_feature` opens the feature and outlines its button in the app.
  - **Tried for real** on a copy: the agent opened Delete a to-do, cited `deleteTodo`, proposed
    `isBlank` for Add a to-do, and after Approve edited `todoService.ts`, ran T002, and the proposal
    closed as done. The edit was reverted afterwards.

- **2026-11-15:** The skill is now generic: it says nothing about one app, so the 2026-11-03 rule
  that the mini-app's rules go in it no longer holds. Those rules are removed from the skill. The
  toy app's rules stay with the app and the README (`projects/todo-app/mobile/AGENTS.md`,
  `doppelganger_util/README.md`). The agent runs with no settings files, so it doesn't see them;
  how one app's rules reach the agent is open.
- **2026-11-15:** The agent explains every feature it visits: the skill says to, and `get_feature` and
  `show_feature` return `explainFirst` when the feature has functions with no stage and part, or
  explanations marked check.
---

**Parent:** [[Tasks]]
