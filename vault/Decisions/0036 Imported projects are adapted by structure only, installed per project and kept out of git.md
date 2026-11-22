---
type: decision
status: proposed
updated: 2026-11-22
decided-by:
---

# 0036 Imported projects are adapted by structure only, installed per project and kept out of git

**A draft. Part of it is decided by Jerry's rules; four choices are Urja's proposals for Jerry to
confirm.** Nothing is built ([[Import Spec]]).

## Context

Jerry wants an Import feature: bring an existing Expo + Express project in from a GitHub URL, adapt it
to Doppelgänger, and open it. The study in [[Adapters]] found that on a real app (lab1-todoApp) one
adapter worked as is, four the agent could fix, and six needed a human. It also showed that the layout
is one fixed constant ([[0031 Projects are folders in projects, one open at a time, with the same layout]])
and that the agent has no way to move files ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]).

## Decision

**From Jerry's rules (stated as given):**
- Doppelgänger's readers and extractor do not change to fit a project.
- The agent changes only the imported project's structure, and never its features or behavior.
- Each adapter has short general guidelines; the agent decides the exact changes.
- The agent writes an adaptation log: every change, its adapter, the files and a one-line reason.
- The project's own tests run before and after, and the accuracy table is shown.

**Also decided here, by Urja:**
- An expo-router app is allowed. Its Screens adapter is marked *not supported* and its Build tab is empty.

**Proposed, for Jerry to confirm** (none is decided):

| # | Question | Proposal |
|---|---|---|
| 1 | Licence | **Block by default.** A person can override with a warning, and the override is saved in `import.json` |
| 2 | Expo versions | **Install per project.** This amends 0031, whose consequence says all projects share one install |
| 3 | Imported code | **Gitignored by default.** Committing it is an explicit choice |
| 4 | Approve | **One Approve for the whole adaptation plan.** This amends how 0033's propose-then-Approve is applied |

## Alternatives considered

- **Reject expo-router apps.** Not taken (Urja): importing is still useful, and Build can be empty.
- **Share one install** (0031 as written). Not proposed: lab1-todoApp needs Expo ~56 and the to-do app
  uses ~57, and one install allows one.
- **Approve each change.** Not proposed: an adaptation is over 100 changes, mostly renames.
- **Let the readers learn `asyncHandler` and custom Buttons.** Ruled out by Jerry's first rule. If the
  accuracy table stays low, this is the question to revisit.
- **Allow unknown licences.** Not proposed: copying code with no licence is not permitted.

## Consequences

- Imports need `move_path`, `log_change` and `propose_adaptation` tools, and a way to run a whole test
  suite ([[Import Spec]]).
- The root `workspaces: ["projects/*/*"]` would pull an imported project into the shared install, so
  imports must be excluded. How is not yet checked.
- If proposal 2 is confirmed, the "one install" consequence in 0031 no longer holds for imports, and this
  decision should say it replaced that line.
- Revisit if most imports end with a low accuracy table, or if a person overrides the licence block often.

---

**Parent:** [[Decisions]]
