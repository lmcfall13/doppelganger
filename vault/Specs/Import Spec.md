---
type: spec
status: draft
updated: 2026-11-22
---

# Import Spec

**Import an existing Expo + Express project from a GitHub URL, adapt it to Doppelgänger, and open it
in the Workstation.** A plan only: nothing here is built. It follows from the adapter study in
[[Adapters]], and from [[Projects and Build Spec]], which says importing is "not built, and outside
this work". The choices still open are in the draft decision
[[0036 Imported projects are adapted by structure only, installed per project and kept out of git]].

## Rules (from Jerry)

- **Doppelgänger's readers and extractor do not change** to fit a project.
- **The agent changes the imported project's structure only:** adding test numbers, moving tests into
  the right folders, renaming files. It must not change any feature or behavior.
- **Each adapter has short, general guidelines.** The agent decides the exact changes for each project.
- **The agent writes an adaptation log:** every change, with its adapter, the files touched and a
  one-line reason, so a person can check it.

## What a user sees

1. **Projects page:** next to "Start a new project" and the to-do app card, an **Import from GitHub**
   card.
2. **Paste a URL.** Before anything is downloaded, Doppelgänger checks:
   - **Licence**, from the GitHub API. Blocked by default if there is none or it is unknown (see
     the proposals below).
   - **Shape:** an Expo app and a TypeScript Express server. A project that is neither is refused with
     a plain reason. An expo-router app is **allowed**: its Screens adapter is marked *not supported*,
     and its Build tab is empty.
3. **Download and baseline.** The code goes in `projects/<slug>/`, is installed in that project's own
   folders, and its own tests run once. That is the **before** result.
4. **The agent's plan.** The agent panel opens with a hand-off message. The agent lists every change
   it intends to make, by adapter, and waits. **One Approve covers the whole plan** (proposed below).
5. **Adapt.** The agent makes the changes and logs each one as it goes. The page shows the log filling in.
6. **Check.** Doppelgänger runs the project's tests again (the **after** result) and compares them with
   before. It also checks the log against the files: every changed file must be logged, and every
   logged file must have changed.
7. **Accuracy.** A table like the one in [[Adapters]]: what the app has, and how much Doppelgänger can
   read, for routes, tests, actions and tables, with what is still missed.
8. **Open.** The project opens in the Workstation. A project whose Screens adapter is not supported
   shows Build as empty, with a line saying why.

## What changes in Doppelgänger

The extractor and readers (`doppelganger_util/extractor/`) are not touched. Everything below is new
code around them.

| Where | Change |
|---|---|
| `doppelganger_util/server/src/importer.ts` (new) | Checks the URL and licence, downloads the code with no shell, picks the folder name, installs, runs the baseline tests |
| `doppelganger_util/server/src/importReport.ts` (new) | Counts what the app really has (route registrations, `it()` tests, handler props, SQL strings) with its own small code, not the readers. The numbers are approximate and labelled so |
| `doppelganger_util/server/src/api/projects.ts` | Import and progress endpoints |
| `doppelganger_util/server/src/handoff.ts` | The import hand-off message |
| `doppelganger_util/server/src/miniAppTests.ts` | A "run the whole suite" mode: an imported project's tests have no numbers yet, and `run_tests` runs by number |
| `doppelganger_util/mcp/` | `log_change` (the only way to write the log), `propose_adaptation` (the plan the person approves) and `move_path` (rename or move, inside the project only). The agent has no shell and no move or delete, so it cannot rename `client/` to `mobile/` today ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]) |
| `doppelganger_util/web/` | The Import card, the URL dialog, and the results view (steps, before and after, accuracy, log) |
| `projects/<slug>/.gitignore` | Written by the importer. Contains `*`, so the project stays out of git until a person deletes the file |

## Files kept with each imported project

In `projects/<slug>/.doppelganger/`, with no database change:

- **`import.json`:** the source URL and commit; the licence and whether a person overrode it (with the
  time); the before and after test results; each adapter's status (`works as is`, `adapted`, `needs a
  human` or `not supported`); a hash of every file at import, which the log check uses.
- **`adaptation-log.json`:** a list of changes. Each has `adapter`, `files`, `reason` and whether it
  was in the approved plan.

## Where the adapter guidelines live

In `doppelganger_util/server/agent-plugin/skills/adapt/`: a `SKILL.md`, and one short file per adapter
(13). The skill loads only on import, so ordinary sessions do not carry it. [[Adapters]] stays the
study and links to the files, so no fact is written in two places. Each file says when its adapter
applies, what the agent may change, what it must never change, and when to stop and record "needs a
human".

## Proposals for Jerry to confirm

These are Urja's suggested answers. **None is decided.** Each becomes accepted, or changes, in
[[0036 Imported projects are adapted by structure only, installed per project and kept out of git]].

| # | Question | Proposed answer |
|---|---|---|
| 1 | Licence | **Block by default.** A person can override with a warning, and the override is saved in `import.json` |
| 2 | Expo versions | **Install per project.** lab1-todoApp uses Expo ~56 and the to-do app ~57, and a shared install allows one |
| 3 | Imported code | **Gitignored by default.** Committing it is an explicit choice |
| 4 | Approve | **One Approve for the whole adaptation plan**, not one per change |

## Conflicts with existing decisions

- **[[0031 Projects are folders in projects, one open at a time, with the same layout]]:** its
  consequence says all projects share one `node_modules`. Proposal 2 reverses that for imports. The
  root `package.json` also has `workspaces: ["projects/*/*"]`, which would pull an imported project's
  packages into the shared install. Imports must be excluded; how is open (see below).
- **[[0033 Build designs proposed screens, and only the agent writes code]]:** the agent proposes before
  it writes. An adaptation touches over 100 files (mostly renames), so proposal 4 makes the plan one
  proposal.
- **[[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]:** the agent has
  Read, Glob, Grep, Edit and Write, and no way to move a file. `move_path` adds one.
- **[[0020 The mini-app owns its tests, written as headers of data]]:** the agent can number imported
  tests but cannot write headers without changing the tests, so Tests and Replay stay mostly empty.
- **The readers against the lab1 findings:** `asyncHandler` and a custom `<Button>` hid most routes and
  actions. By Jerry's rules the agent does not rewrite those, so the accuracy table shows what stays
  missed.

## Open questions

1. How imports are kept out of the root workspaces (`projects/*/*`): a negative pattern per import in
   the root `package.json`, or another folder. Neither is checked yet.
2. The runner is Vitest only, so a project's Jest tests (lab1's 242 phone-app tests) cannot run, and
   the before and after comparison says so.
3. A project whose tests mock everything proves little by "the same results". The results view says so.
4. Whether `shared/` is created when a project has none.

## Done when

A person pastes a URL of a project with an allowed licence, sees the plan, approves once, and gets the
before and after tests, the log with no unlogged changes, and the accuracy table, and the project opens
in the Workstation. Tried first on `warteamx/lab1-todoApp` ([[Adapters]]).

---

**Parent:** [[Specs]]
