---
type: map
status: active
updated: 2026-11-28
---

# Specs

**What we are building, before we build it.** One note per thing: its requirements, the choices
still open, and what "done" means. When an open choice is settled, it moves to [[Decisions]] and
the spec links to it.

- [[Graph and Feature Spec]]: the process graph, the feature model, explanations and the data
  layer, with the exact graph and the six features expected for the toy app. `active`.
- [[Agent Tools and Storage Spec]]: the operations level, the MCP tools, the agent panel, and
  Doppelgänger's database. Built on 2026-11-14. `active`.
- [[Projects and Build Spec]]: projects as folders in `projects/`, the Build tab's proposed and
  built screens, the hand-off to the agent, and Build's tools. Built on 2026-11-20. `active`.
- [[Build Agent Spec]]: a design-only agent on Build, with skills for phone screens' input layouts,
  layouts kept as records, and boxes and comments drawn on the phone. Proposed by Luke on
  2026-11-24, not built. `draft`.
- [[Adapters]]: the 10 adapter types a project needs, each with its output contract, what it may and
  may not do, and a skill outline; and where adapter code lives. Partly built on `urja-adapter-runner`. `draft`.
- [[Adapter Trial lab1-todoApp]]: the evidence: the first adapter list tried on lab1-todoApp, its
  accuracy numbers, and how each problem is handled under adapters. `draft`.
- [[Adapter Trial Mirador]]: the reworked adapters tried on a real app (Expo Router, Express 5, SQLite): what each
  adapter needed, and how the output was checked against the code. On `Jerry-adaptation-test`. `active`.
- [[Bug Fix Trials Mirador]]: Doppelgänger's Build agent against plain Claude Code on bugs planted in Mirador: the
  method, every trial, the final sweep and what it shows. `active`.
- [[Import Spec]]: importing an existing project from a GitHub URL by writing its adapters. Partly built on
  `urja-adapter-runner`. `draft`.
- [[Toy App Spec]]: the app the first graph is built from, which Doppelgänger runs as the mini-app.
  Built 2026-10-11 in `projects/todo-app/`, with its tests and its known security holes.
- [[Case Study UltimateHealth Backend]]: the candidate for the report's qualitative part: a real backend with failing tests, run on a clone (draft).

---

**Parent:** [[Doppelganger]]
