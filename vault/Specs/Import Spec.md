---
type: spec
status: draft
updated: 2026-12-01
---

# Import Spec

**Import an existing project from a GitHub URL, write its adapters, and open it in the Workstation,
which reads it only through them.** A plan: the adapter runner it rests on is built, the Import flow is not (see "Built so far"). It follows from
[[Adapters]] (the types and contracts), the trial in [[Adapter Trial lab1-todoApp]], and
[[Projects and Build Spec]], which says importing is "not built, and outside this work". The choices are in the
draft decision [[0041 Each project gets its own adapters, and Doppelganger reads only their output]].

## Rules

From Jerry's review of PR #9:

- **Doppelgänger only reads adapter outputs.** Today's extractor becomes the adapters for todo-shaped
  projects.
- **No guessing.** If an adapter cannot read something exactly, it says so (`unresolved`, or `unavailable`).
- **No refactoring the app's own code:** no unwrapping `asyncHandler`, no rewriting `fetch`, no folder
  renames. Adapters read the app where it is. The only edits to a project are test-format changes.
- **One environment per project.** Installing it is part of the adaptation.
- **No licence check.** Whoever needs a project imported finds a way to get it there.
- **Imported code is out of git by default.**
- **One Approve**, grouped into a few plain lines with details under each.
- **No `move_path`.**
- **Jest is the test adapter's job.** [[Adapters]] says how the step recorder hooks into Jest for Replay.
- **Flag tests that replace the app's code with stand-ins.** A test that ran none of the app's functions
  is marked as not testing the app.
- **The agent writes an adaptation log:** every change, its adapter, the files and a one-line reason.

## What a user sees

1. **Projects page:** next to "Start a new project" and the to-do app card, an **Import from GitHub** card.
2. **Paste a URL.** Nothing is refused for its shape. An adapter that cannot read the project says so,
   and its tab is empty with the reason.
3. **Download.** The code goes in `projects/<slug>/` with a `.gitignore` containing `*`, so it stays out of
   git until a person deletes the file.
4. **The plan.** The agent goes through each adapter type, reads the code, and proposes. One Approve
   covers it, shown as a few plain lines with the details under each, for example:
   - *Write a Run adapter: install with `npm ci`, start `src/server.ts` (needs Supabase keys).*
   - *Write a database adapter for Supabase* (schema and rows).
   - *Write Graph, Routes, Interactions and Table use adapters for this project's style.*
   - *Number the 43 server tests T001 to T043.* (Details: the file and test names.)

   The Approve also says installing and starting run the project's own code on this machine.
5. **Adapt.** After Approve the agent installs the project in its own folder, writes the adapters,
   runs each with `run_adapter`, and logs each change. The tests run once through the Test results
   adapter: the **before** result. Then it makes the test-format changes and the tests run again: **after**.
6. **Check.** Before and after must match in names and results. Doppelgänger checks the log against the
   files: every changed file is logged, every logged file changed, and **any changed file that is not a
   test file or under `.doppelganger/` is a failure.**
7. **Accuracy.** A table like the one in [[Adapter Trial lab1-todoApp]]: what the app has, and how
   much each adapter read, with what is still missed, and each adapter's status.
8. **Open.** The project opens in the Workstation through its adapters.

## Built so far

**Since Jerry's review of PR #11** ([[0041 Each project gets its own adapters, and Doppelganger reads only their output]]; built on `Jerry-adaptation-test`, in `main` since 2026-12-10):

- There are no stock adapters. An imported project's adapters are scripts in its own
  `.doppelganger/adapters/`, which may call the kit ([[Adapters]]).
- While the import runs, every agent (Design, Build, Test) may write only `.doppelganger/adapters/`,
  `.doppelganger/adapters.json` and test files. Everything else in `.doppelganger/` (the plan, the change
  log, the test runs before and after, the install record, that it is finished) is written only by
  Doppelgänger, so the agent can't make a record say what didn't happen.
- When the import is finished the limits lift: the project is worked on in the Workstation like any other.
- Keys are kept in the person's home folder (`~/.doppelganger/keys/`), not in the project. The app gets
  the ones its Run adapter names; an adapter gets the ones its entry lists under `needs`.
- Install steps written as `npm`, `npx` or `node` are started the same way on Windows, macOS and Linux.

Built first on `urja-adapter-runner`: the adapter hub and the contracts (`doppelganger_util/adapters/`);
the workspace reading through them; `list_adapters` and `run_adapter`;
the `adapt` skill. Detail in [[Adapters]]. The Import page, with its Approve button, which shows
the plan, the install, the before and after, the log and the accuracy table (built, with tests of the logic and of
what is drawn; used in a browser since 2026-11-28). Built since: `propose_adaptation`, the Approve
(an API call), the guard that refuses writes until it, and the install step; and
the importer (`https://github.com/owner/repo` only; no shell, no prompts or hooks; `.git` removed; a block
added to the project's own `.gitignore`), `log_change`, the check of the log (a changed file must be logged, a
logged file must have changed, and a changed file must be a test file), the guard, and `POST /api/import`. **The guard:** nothing is written before Approve; then the agent may write
`.doppelganger/adapters/`, `.doppelganger/adapters.json` and test files, and nothing else. Every other file in `.doppelganger/`
(log, import record, plan and its approval, install, test runs, finish) is Doppelgänger's. The limits apply to every agent
while the import runs, and lift when `finished.json` is written, so the imported app can be worked on afterwards
([[0041 Each project gets its own adapters, and Doppelganger reads only their output]]).

## What changes in Doppelgänger

| Where | Change |
|---|---|
| `doppelganger_util/adapters/` (new) | The extractor and readers (`doppelganger_util/extractor/`), moved: the extractor stays where it is; the to-do app's own adapters call it through the kit |
| `doppelganger_util/server/src/adapters.ts` (new) | Reads `adapters.json`, runs each adapter, checks its output against the contract ([[Adapters]]) |
| `workspace.ts`, `appRunner.ts`, `miniAppTests.ts`, the graph and screens services | Read adapter outputs instead of code. `PROJECT_LAYOUT` goes |
| `doppelganger_util/server/src/importer.ts` (new) | Clones with no shell, picks the folder name, writes `.gitignore`, runs the Run adapter's install steps |
| `doppelganger_util/server/src/importReport.ts` (new) | Counts what the app really has (route registrations, `it()` tests, handler props, SQL strings) with its own small code, not the adapters. The numbers are approximate and labelled so |
| `doppelganger_util/server/src/api/projects.ts`, `handoff.ts` | Import and progress endpoints; the import hand-off message |
| `doppelganger_util/mcp/` | `run_adapter` (run one adapter, return its checked output), `log_change` (the only way to write the log) and `propose_adaptation` (the grouped plan). The agent's writes are limited to `.doppelganger/` and test files. It has no shell and no move or delete ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]) |
| `doppelganger_util/server/agent-plugin/skills/adapt/` | One short skill file per adapter type, loaded only on import |
| `doppelganger_util/web/` | The Import card, the URL dialog, and the results view (plan, before and after, accuracy, log) |
| Root `package.json` | `workspaces` becomes `doppelganger_util/*`. The to-do app gets its own install, and the `todo:*` scripts run in its folder |

## Files kept with each imported project

In `projects/<slug>/.doppelganger/`, with no database change. Adapters and `adapters.json` are described
in [[Adapters]].

- **`import.json`:** the source URL and commit; the before and after test results; each adapter's status
  (`exact` or `unavailable`, with the reason); a hash of every file at import, which the log check uses.
- **`adaptation-log.json`:** a list of changes. Each has `adapter`, `files`, `reason` and whether it
  was in the approved plan.

## Conflicts with existing decisions

- **[[0031 Projects are folders in projects, one open at a time, with the same layout]]:** the same layout and
  one shared install stop holding. Each project has its own adapters and its own install, so the
  workspaces entry for `projects/*/*` goes.
- **[[0033 Build designs proposed screens, and only the agent writes code]]:** the agent proposes before it
  writes. The whole plan is one proposal, a few lines long.
- **[[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]:** adds `run_adapter`,
  `log_change` and `propose_adaptation`, and limits where the agent writes.
- **[[0020 The mini-app owns its tests, written as headers of data]]:** the Tests adapter writes a header only
  where a test is exactly data, so tests that mock the app stay without one.
- **[[0018 Routes and tables are read from the code, never stored]]:** still true. Adapters run on demand.
- **[[0012 The tool is TypeScript-only, built on ts-morph]]:** unchanged. Where a project's code cannot be
  read exactly, the adapter says `unavailable`.

## Open questions

1. Whether adapters are JavaScript modules run by `node` (proposed in [[Adapters]]), and whether Node's
   permission flags can enforce read-only. Neither is checked.
2. The Jest hook in [[Adapters]] has not been tried. It needs a try on lab1-todoApp.
3. How a person supplies keys (Supabase) for Run and Database rows without them landing in a file.
4. A project with no tests (TripN): the Tests adapter says so. Writing tests is not part of Import.
5. Sign-in was left out of the types ([[Adapters]]). Revisit if Doppelgänger needs to call protected routes.

## Done when

A person pastes a URL, sees the grouped plan, approves once, and gets the before and after tests, the log
with no unlogged changes and no changes outside tests, and the accuracy table, and the project opens in
the Workstation through its adapters. Tried first on `warteamx/lab1-todoApp`.

---

**Parent:** [[Specs]]
