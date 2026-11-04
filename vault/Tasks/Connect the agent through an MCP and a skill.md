---
type: task
status: todo
owner:
lane: agent
week:
due:
blocked_by: []
pr:
updated: 2026-11-03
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

---

**Parent:** [[Tasks]]
