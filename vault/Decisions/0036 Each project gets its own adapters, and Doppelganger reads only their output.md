---
type: decision
status: proposed
updated: 2026-11-25
decided-by:
---

# 0036 Each project gets its own adapters, and Doppelganger reads only their output

**A draft. The rules are Jerry's, from his review of PR #9; the adapter types, where they live and
the Jest hook are Urja's proposals for Jerry to confirm.** The adapter runner and six stock adapters are built on `urja-adapter-runner`, and the workspace reads through them; the Import flow is not ([[Import Spec]], [[Adapters]]).

## Context

Jerry wants an Import feature. The first draft reshaped an imported app until Doppelgänger's readers
could read it. The trial on lab1-todoApp ([[Adapter Trial lab1-todoApp]]) showed how fragile the readers
are: `asyncHandler` and a custom `<Button>` hid most routes and actions, and the fixes changed the app's
own code. Jerry's answer was to move the abstraction up a level: each project gets its own adapters.

## Decision

**From Jerry's review (stated as given):**
- An adapter is code written for one project that gives Doppelgänger one thing it needs from it.
  **Doppelgänger only reads adapter outputs.** Today's extractor becomes the adapters for todo-shaped projects.
- Each type has one fixed output, its contract.
- **No guessing.** If an adapter cannot read something exactly, it says so.
- Two ways to build one: read the project as it is, or change the project's format where the contract is
  a format (tests). **No refactoring the app's own code.**
- **One environment per project.** Installing it is part of the adaptation. Amends 0031.
- The licence check is dropped. Imported code is out of git by default.
- **One Approve**, grouped into a few plain lines with details under each. `move_path` is dropped.
- Jest is the test adapter's job. A test that ran none of the app's functions is flagged as not testing
  the app.

**Proposed by Urja, for Jerry to confirm** ([[Adapters]]):
- The 10 types: Run, Graph, Routes, Interactions, Screens, Table use, Database schema, Database rows,
  Tests, Test results. Sign-in and route shapes were weighed and left out.
- Adapters live in `projects/<slug>/.doppelganger/`, listed in `adapters.json`, and run as separate
  `node` processes whose JSON output is checked against the contract.
- The step recorder hooks into Jest through an adapter-owned config and a setup file.

## Alternatives considered

- **Reshape the app to fit the readers** (the first draft). Ruled out by Jerry: it changes app code and
  only works for apps written like the to-do app.
- **Teach the readers `asyncHandler` and custom Buttons.** Ruled out: the service would read code again.
  Each project's adapter does that instead.
- **Approve each change.** Not taken: the plan is now a few lines.
- **Keep adapters in Doppelgänger's repo.** Not proposed: they belong to the project, and the project's
  environment has the libraries they need.

## Consequences

- The service reads code through adapters instead of calling the extractor. Done for the graph,
  interactions, table use, tests and screens (`workspace.ts`); still to do for `appRunner.ts` (Run),
  `miniAppTests.ts` (Test results) and the database viewer. `PROJECT_LAYOUT` still exists, for those and as
  the stock adapters' default. The extractor stays where it is, behind wrappers, for now.
- Not done yet: the root `workspaces: ["projects/*/*"]` goes; the root install covers `doppelganger_util/*` only, and the
  to-do app becomes its own install. This replaces 0031's "same layout" and one shared install.
- Imports need `run_adapter`, `log_change` and `propose_adaptation` tools ([[Import Spec]]).
- **Installing and starting run the project's own code on the person's machine.** The Approve says so.
- Revisit if most adapters end `unavailable`, or if the Jest hook cannot map lines exactly.

---

**Parent:** [[Decisions]]
