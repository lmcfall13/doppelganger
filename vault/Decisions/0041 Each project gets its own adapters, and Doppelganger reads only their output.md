---
type: decision
status: accepted
updated: 2026-12-10
decided-by: jerry
---

# 0041 Each project gets its own adapters, and Doppelganger reads only their output

The rules are Jerry's, from his reviews of PR #9 and PR #11. Urja built the adapter runner, the
contracts and the Import flow (`urja-adapter-runner`, PR #11). The branch `Jerry-adaptation-test` applied the
PR #11 review and adapted a real app, Mirador ([[Adapter Trial Mirador]]); it is in `main` since
2026-12-10 (see the last section for what that changed). What each adapter type
outputs is in [[Adapters]]; how a project is imported is in [[Import Spec]].

## Context

Jerry wants an Import feature. The first draft reshaped an imported app until Doppelgänger's readers
could read it. The trial on lab1-todoApp ([[Adapter Trial lab1-todoApp]]) showed how fragile the readers
are: `asyncHandler` and a custom `<Button>` hid most routes and actions, and the fixes changed the app's
own code. Jerry's answer was to move the abstraction up a level: each project gets its own adapters.

## Decision

- **An adapter is a script written for one project** that gives Doppelgänger one thing it needs from
  it. **Doppelgänger only reads adapter outputs.**
- **Every project has its own adapters, the to-do app included.** They are files in the project's
  `.doppelganger/adapters/`, listed in `.doppelganger/adapters.json`. There is no adapter inside
  Doppelgänger ("stock" adapters are gone). A project made from the template gets the template's scripts.
- **Adapters share code through the kit** (`doppelganger_util/adapters/src/kit`): the extractor's
  readers, a Jest and Vitest runner, and SQLite readers. An adapter loads it from `DG_KIT`. The kit's
  readers take what differs between projects (handler wrappers, how the client calls the server, the
  project's own buttons); what a project does that they don't read, its adapter reads with its own code.
- **Each type has one fixed output, its contract.** There are 10 types.
- **One place for each fact.** Routes come only from the Routes adapter (`routes@2`: the handler, and
  what runs before it). The Graph adapter (`graph@2`) says which functions there are and who calls
  whom. Doppelgänger puts the two together, and matches the Interactions adapter's calls to the routes.
- **No guessing.** If an adapter cannot read something exactly, it says so (`unresolved`, or `unavailable`).
- **Two ways to build one:** read the project as it is, or change the project's format where the
  contract is a format (tests: numbers and headers). **No refactoring the app's own code.**
- **One environment per project**, the to-do app included. The repo's own install covers only
  `doppelganger_util/*`. A project's Run adapter lists its install steps. This replaces 0031's shared install.
- **Keys** (a database address, a login secret) are kept in the person's home folder
  (`~/.doppelganger/keys/`), outside the project and the repo. The app gets the ones its Run adapter
  names; an adapter gets the ones its `adapters.json` entry names under `needs`. Nothing else gets them,
  and the agents' file tools are refused in that folder.
- **Importing:** imported code is out of git by default. One Approve, of a few plain lines. While
  the import runs, every agent may write only adapters and tests, and only Doppelgänger writes the
  import's records. When the import is finished the limits lift, and the project is worked on like any other.
- A test that ran none of the app's functions is flagged as not testing the app.

## Alternatives considered

- **Reshape the app to fit the readers** (the first draft). Ruled out: it changes app code and only
  works for apps written like the to-do app.
- **Adapters that live inside Doppelgänger for apps shaped like the to-do app** ("stock" adapters,
  built first). Taken out: on any other app they gave wrong answers in the right shape (3 of 12 routes
  on lab1), and they made two paths where one is enough.
- **Routes written on the graph as well as in the Routes adapter** (built first). Taken out: two
  copies of one fact can disagree.
- **Approve each change.** Not taken: the plan is a few lines.
- **Keys kept in the project's `.doppelganger/env`** (built first). Taken out: the file was kept from
  git only by the import's own ignore file, and the project's folder is where agents and adapters work.

## Consequences

- The service reads projects only through adapters: the graph, routes, interactions, table use,
  tests and test runs, screens, starting the app, and the Database tab. What still reads the app's
  files directly is Luke's Design tab (the screen writer and `fake.ts`) and the code panel.
- Each adapter is its own process, so a first read of a project takes a few seconds per adapter.
  At most three run at once.
- **Installing and starting run the project's own code on the person's machine.** The Approve says so.
- Adapters are part of the project: when code is added in a way an adapter doesn't read, the adapter
  has to be fixed. The Build agent has the `adapt` skill on an imported project for that.
- Open, for Luke and Urja: what the Design tab does on an imported app.
- Revisit if most adapters of real apps end `unavailable`.

## What changed in `main` on 2026-12-10

PR #11 had applied review items 1–4 and 6 in its own way before it was merged into `main`
(2026-12-06). `Jerry-adaptation-test` applied the same items, then adapted Mirador. The two met in
`main` on 2026-12-10, and the second was kept wherever they differed, for these reasons:

- **Routes in one place, finished.** In PR #11's `graph@1`, a handler no longer carried `entry`, but the
  Graph adapter still set each node's `role` (`handler`, `middleware`) and `phase`, and gave `next`
  (the order Express hands a request on). That is still a second account of which functions answer
  requests, and it can disagree with the Routes adapter. Now `graph@2` gives only functions and calls,
  and refuses `entry`, `phase`, `next` and those two roles. `routes@2` adds `before` (what runs before
  a route's handler) and `global` (such as an error handler). Doppelgänger works out role and phase
  from the two (`adapters/src/assemble.ts`). An adapter written for one version fails the other's check.
- **Keys by name.** In PR #11 adapters got no keys (the runner could pass extra environment, but the
  server passed none), so an adapter could not reach a live database; the app's keys were kept in the
  project's own `.doppelganger/env`, where agents and adapters work. Now keys are kept outside the
  project (`~/.doppelganger/keys/`), and an adapter gets only the ones its entry lists under `needs`.
  This answers review item 5 for adapters.
- **The kit is handed to the adapter.** In PR #11 an adapter imported `@doppelganger/adapters/kit`,
  which a project finds only by sitting inside this repo. Now Doppelgänger passes the kit's address in
  `DG_KIT` and loads TypeScript for it, and the kit offers plain calls (`kit.main`, `kit.extractor`,
  `kit.runTests`, `kit.sqliteSchema`, `kit.sqliteRows`, `kit.tsMorph`).
- **What a real app needed**, each an optional field, so older outputs still pass: `web.storage` on Run
  (Mirador keeps its server's address in the page's storage); `writes`, `operations` and `unresolved`
  on Table use (who changes a table, which the Build agent's `table_use` and the bug-fix trials rely
  on); `unique` and `uniqueWhere` on Database schema (Mirador's rules live in such indexes); several
  tables in one Database rows run; `needs` and `timeoutMs` in `adapters.json`; at most three adapters
  running at once.
- **Kept from PR #11's side:** the import guard, built the same way on both sides; the README wording
  about one install per project; the UltimateHealth case study and the week's log. The evals added to
  `main` are untouched.

---

**Parent:** [[Decisions]]
