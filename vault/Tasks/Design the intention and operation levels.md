---
type: task
status: todo
owner:
lane: agent
week:
due:
blocked_by: []
pr:
updated: 2026-11-14
---

# Design the intention and operation levels

**Why:** the agent's work on top of the graph has three levels. Only the middle one, explanations,
is decided ([[0023 Features are explained by stage and part, with a project glossary]]).

**Done when:** a decision fixes each of the other two levels:
- **Intentions:** the scale of the task (bug fix, feature implementation, refactor), and what each
  one changes about what the agent does.
- **Operations:** the basic actions the agent and the user use to act on the graph, such as
  highlighting part of it, annotating a node, or proposing new nodes and edges. These become the
  MCP's tools.

## Notes

- **2026-11-13:** Created. From the review of PR #6:
  - Goals, requirements and issues belong to intentions.
  - Proposed changes and questions are operations.
  - Constraints and notes are explanations.
  - The three task scales were first named at [[Meeting 2026-10-14]].
- **2026-11-14:** Operations drafted in [[Agent Tools and Storage Spec]]: `show_feature`,
  `select`, `propose` and `cancel_proposal`, plus citations written into chat messages. Asking
  questions and showing failures were dropped, because
  proposals and citations cover them.
- **2026-11-14:** Operations are built ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]).
  That decision also records that intentions are not modes. Whether that closes this task is for a
  person to say.
- **2026-11-14:** Intentions are not modes. A bug fix, a feature and a refactor use the same tools,
  and proposals work the same way in each.

---

**Parent:** [[Tasks]]
