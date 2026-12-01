---
type: spec
status: active
updated: 2026-12-01
---

# Adapters

**An adapter is code, written for one project, that gives Doppelgänger one thing it needs from that
project.** Its database schema, its tests, what a person can press and which server call each press
leads to. A project's adapters are its doppelgänger. **Built.** Urja built the runner, the contracts
and the Import flow on `urja-adapter-runner`. `Jerry-adaptation-test` (2026-12-01) applied Jerry's review
of PR #11: every project, the to-do app included, is read by scripts in its own
`.doppelganger/adapters/`; there are no adapters inside Doppelgänger ("stock" adapters are gone); the
scripts share code through the kit; and routes come only from the Routes adapter. The decision is
[[0041 Each project gets its own adapters, and Doppelganger reads only their output]]. The evidence is
[[Adapter Trial lab1-todoApp]] (the first approach, ruled out) and [[Adapter Trial Mirador]] (a real
app read through its own adapters, with every part checked against the code).

## Rules for every adapter

- **Doppelgänger reads only what adapters output.** It never reads a project's code itself.
- **One fixed output per type, its contract.** Every database adapter outputs the schema in the same
  format, so Doppelgänger connects to any project's the same way.
- **No guessing.** An adapter reads the project exactly. Anything it cannot read exactly goes in the
  output's `unresolved` list, with the line and why. If a whole adapter cannot be exact, its status is
  `unavailable` with a reason, and that tab shows the reason.
- **Two ways to build one.**
  - **Way A, read the project as it is.** The project is not touched. Every type may use it.
  - **Way B, change the project's format** so a reader that exists can read it. Only where the contract
    is a format, which today is **Tests** alone. It edits test files only, never the app's code, and a
    test must do the same before and after.
- **One place for each fact.** Routes come only from the Routes adapter. The Graph adapter says which
  functions there are and who calls whom, and nothing about routes. Doppelgänger puts the two together
  (`doppelganger_util/adapters/src/assemble.ts`), and matches the calls the Interactions adapter lists
  to the routes, whatever each side calls a path's data segments.
- **Never allowed:** refactoring the app's own code to fit a reader (unwrapping `asyncHandler`,
  rewriting `fetch` into `request()`, renaming folders).
- **Run first.** Adapters that need type information (Graph, Routes) are `unavailable` until the Run
  adapter's install has run, and say so. Without it, TripN's graph had 270 unresolved calls; with it, 22.
- **Say what was searched.** An adapter that outputs "none" (no tests, no tables) lists what it looked
  at (`searched`, which the Tests contract requires), and it reads the project each time it runs, so a test added later is listed.
- **Read-only** on the project, except Way B on tests and writes to a temporary folder.

**The skill every outline below starts with:** find where the project defines the thing; write the
adapter; run it (`run_adapter`); count the same thing straight from the code and compare; if it
cannot match exactly, mark it `unavailable`. Each outline lists only what is specific to its type. The
skills go in `doppelganger_util/server/agent-plugin/skills/adapt/`, one file per type, loaded only on import.

## The 10 types

| Type | Output | Ways | Replaces rows |
|---|---|---|---|
| Run | How to install and start the app, and where it answers | A | 11, 12 |
| Graph | The functions and who calls whom | A | 5 |
| Routes | The server's routes and their handlers | A | 5, 7 |
| Interactions | What a person can do, and the server calls each leads to | A | 6, 7 |
| Screens | The app's screens | A | 10 |
| Table use | Which tables each function touches | A | 8 |
| Database schema | Tables and columns | A | 8 |
| Database rows | A page of a table's rows | A | 9 |
| Tests | The project's tests | A or B | 2 |
| Test results | Running tests, and which app functions each ran | A | 3, 4 |

Row 1 (folder layout) and row 13 (Doppelgänger's files) have no type: adapters find their own files, and
where adapters live is below. Contracts that exist today are links to the code; the rest are drafts.

## Run

- **Output (draft):** `install` (steps, each a working folder and an argv list), `start` (per part: argv,
  working folder, how to tell it is ready, and port placeholders Doppelgänger fills in), `web` (the page
  that shows the app, or null), `needs` (names of the keys and variables it cannot run without, and
  where they come from), `checked` (dated claims) and `problems` (for example two lockfiles, and which it chose).
- **May:** read `package.json`, scripts and docs; declare commands; set environment values. `needs`
  can come from the code's `process.env` reads, noting which have a fallback. A command only partly read
  from `package.json` is marked `derived`, and what was actually started is marked `verified`.
- **May not:** hold secret values, use shell strings, edit the app (the server address it reads, such
  as `EXPO_PUBLIC_API_URL`, is set as an environment value).
- **Way:** A.
- **Skill:** read scripts and docs; run the install in the project's own folder; start each part and
  check it answers; list every key it needed. If it cannot start without a key, say so in `needs`.

## Graph

- **Output (`graph@2`):** `nodes` (each function's file, lines and owner), `calls`, `unresolved` (what
  it could not follow, with why) and `startup` (code that runs when the server starts). Nothing about
  routes: no `entry`, no handler or middleware role, no `next`. The check refuses them.
- **May:** read the code any way it takes. **May not:** add an edge it did not see.
- **Way:** A.
- **Skill:** find the entry file, routers and handlers; read wrappers such as `asyncHandler(fn)` as
  they are written, the handler being `fn`; list dynamic calls as unresolved.

## Routes

- **Output (`routes@2`):** `routes`, each `{ method, path, handler, before }`, the path complete with
  every mount, `handler` a Graph node ID or null (a library handler, such as Swagger) and `before` the
  project's own functions that run before the handler on that route, in order; `global`, functions that
  run for requests without belonging to one route (an error handler); plus `unresolved`. **This is the
  only place Doppelgänger takes routes from.** From it Doppelgänger works out which functions are
  handlers and middleware, the order requests pass through them, and which functions run for a request at all.
- **May:** read registrations in any style. **May not:** invent a path from a variable.
- **Way:** A.
- **Skill:** follow `app.use` mounts to full paths; match each handler to a Graph node.

## Interactions

- **Output:** `InteractionRoutes` (`doppelganger_util/extractor/src/schema.ts:69`) minus `routes`, with `calls` in their place: each
  server call written as a route is, `DELETE /todos/:id`. A component is the app's own by its import path,
  not by whether it resolves. Doppelgänger matches `calls` to Routes with
  parameter names ignored (`/trips/:id` is `/trips/:`), since a template literal uses its own names.
  **An action is where the handler is given:** if the app's own component only passes the prop on to a
  real element, the use-site is the action. A call to a context function (`signIn`) is unresolved.
- **May:** understand the app's own components and its call helpers. **A prop on an app component is an
  action only if the component hands it to a real element's event** (`onPress={onPress}`, a direct call in the
  handler, or a `...props` spread); a prop called after an await or passed as an argument is a callback.
  Follow React Query `mutate`, `mutateAsync` and `refetch` into the app's hook (`mutationFn`, `queryFn`), and
  function parameters to their call sites. In `calls`, a data segment is `:name` and matches any `:param`. **May not:** drop an action it cannot place; list it with an unresolved call.
- **Way:** A. Exact means no wrong call, not complete: on lab1, 33 of 47 actions carry `unresolved` notes
  (state setters, context functions). A note is kept only if the state feeds a hook or an app component's props.
- **Skill:** list the app's components that pass a handler on; follow each handler to the calls it
  makes; check the count against a count of handler props.

## Screens

- **Output:** `ScreenMap` (`doppelganger_util/extractor/src/screens.ts:38`).
- **May:** read a navigator file or file-based routing (expo-router), where every non-layout file is a
  screen named by its path and titles come from the layout files. **May not:** guess a screen's
  title or file. Links between screens stay records in the database ([[0033 Build designs proposed screens, and only the agent writes code]]).
- **Way:** A. In file-based routing `name` is the route path (`/todo/newTodo`), `unlisted` is empty, and a path
  claimed by two files goes in `problems`.
- **Skill:** find how screens are registered; list each with its file; list the rest as unlisted or in `problems`.

## Table use

- **Output:** node ID to tables, and `writes`: node ID to the tables it changes (`doppelganger_util/extractor/src/tables.ts`).
  The agent's `table_use` and `list_routes` tools are answered from these two maps and the graph.
- **`operations` (optional):** node ID to what it does to each table's rows: `select`, `insert`, `update` or `delete`.
  For a project whose functions run their queries themselves, with no store or repository of its own (Mirador:
  `db.prepare('UPDATE …').run()` inside each route). Doppelgänger then adds one node per table and operation to
  the graph, `database#round_items.update`, called by every function that does it, so the graph shows where the
  database is read and changed, and two routes that update one table meet at one node. The nodes are ordinary
  graph nodes: they are in feature subgraphs, the agent reads them with `get_node`, and a scope can hold them.
  A project that has functions for its database (the to-do app's store) leaves `operations` out: those functions
  are the nodes already. The project's adapter decides, by passing `operations: true` to the kit's reader.
- **May:** read SQL in strings, `sql\`…\`` templates, query builders and ORM calls. **May not:** name a
  table it only inferred.
- **Way:** A.
- **Skill:** find how the code talks to the database; read each call to its table; unresolved if dynamic.

## Database schema

- **Output (draft):** `tables` (or collections), each with its columns or fields (name, type, nullable, key,
  references), and `enforcedBy`: `database` or `application` (MongoDB's schema lives in the app's models, and
  the name comes from the model library, so `Trip` is `trips`). Untried on MongoDB.
- **May:** read where the project defines its tables: migrations, models, SQL files, templates.
  **May not:** connect to a live database, or fill a gap from the table-use output.
- **Way:** A. If the tables are not defined in the project, it is `unavailable` (lab1 defines none), and the
  tab shows the table names from Table use, without columns.
- **Skill:** find the definitions; read each table; compare the table names with Table use.

## Database rows

- **Output (draft):** for a table name, a limit and an offset: `columns`, `rows`, `total`.
- **May:** read only, with keys the person supplies. **May not:** write, or put a key in its output.
- **Way:** A. Without keys it is `unavailable`, and says which.
- **Skill:** find how the project connects (a file, Postgres, Supabase, MongoDB); read through the
  same driver; use a read-only call.

## Tests

- **Output:** `TestList` (`doppelganger_util/extractor/src/schema.ts:296`): each test with its number,
  name, kind and file, and its header of data only when the test is exactly data.
- **May:** find tests wherever the project keeps them. **Way B only:** number titles in place
  (T001, T002, …) and add a header where a test is exactly data. **May not:** change what a test does or
  checks, move tests, or touch app code. A test that mocks the app's functions gets no header.
- **Way:** A or B.
- **Skill:** find the test files; read each test; number them; write a header only where exact; run
  the project's tests before and after and compare names and results.

## Test results

- **Output (draft):** for `--all` or a list of numbers, per test: `status`, `message`, the app's
  functions it ran (file, line, name, count; per step where the test has steps), and `testsApp`, false
  when it ran none of the app's functions, so the test is not testing the app.
- **May:** run the project's own runner (Jest or Vitest) with no shell, a 120 second limit and an
  adapter-owned config that extends the project's. **May not:** edit tests or the project's config.
- **Way:** A.
- **How the step recorder hooks into Jest (tried on lab1's Jest client tests: all 430 pass, and 7 checked by hand):** the adapter runs Jest in one process (`--runInBand`) with its own config that extends the
  project's and adds `setupFilesAfterEnv` pointing at a small file that loads the recorder
  (`doppelganger_util/adapters/src/stock/stepRecorder.ts`), and adds the adapter's folder to
  `transformIgnorePatterns`. The setup file resets V8's coverage counters in `beforeEach` and reads them in
  `afterEach`, filing the result under the test's name. Jest's Babel transform supplies the source maps.
  Babel's async wrappers map to a neighbouring line, so **a mapped line counts only where the original
  source starts a function**, and credit goes by line, not V8's name. A `jest.mock`ed module is never
  loaded, so its functions never show as run. If lines cannot be mapped exactly, `ran` is `unavailable`.
  Measured on all 430: 10 ran none of the app's functions (`testsApp` false), all in one file whose tests
  render a stand-in component defined in the test itself. **Vitest works the same way**
  (tried on lab1's 43 server tests, all pass): the config loads the project's with Vite's own
  `loadConfigFromFile` (importing it directly loses `__dirname`) and merges in `setupFiles`; the adapter's
  files sit inside the project so `vitest` resolves, and **`.doppelganger/` is excluded from app code**, or
  the hook's own functions make every test look like it tests the app. No tests were flagged, and
  none had unmapped lines. The service-layer mocks show as expected: `todo.test.ts` mocks the todo service
  and its 7 tests ran the controller and `asyncHandler` but never `todo.service.ts`. So "ran nothing" misses
  them. Proposed: a `replaced` list per test, the app files it mocks (`vi.mock` or `jest.mock` targets),
  read exactly from the test's code and shown beside what ran.
- **Skill:** find the runner and config; run once; add the hook; check one test's functions by hand.

## Is anything missing?

I think the 10 cover what Doppelgänger does today. Two things I weighed and **did not** add:
- **Sign-in:** how to act as a signed-in user. Tests carry their own tokens, and nothing but tests calls
  the server today. It becomes a type if Doppelgänger ever calls a protected route itself.
- **Calls a screen makes when it opens** (`useTodos` giving `GET /api/todo`): on lab1 that route is reached by
  no action. Proposed: a `calls` list on each Screens entry, not a new type. Jerry to confirm.
- **Route shapes:** what each route takes and returns. Nothing uses them yet.

One thing is not a type but a field: each adapter lists the files it **reads**, so the file watcher
([[0013 The graph file is the source of truth, served and watched on port 4000]]) knows when to run it again.

## Where adapter code lives, and how Doppelgänger runs it

In the project, `projects/<slug>/.doppelganger/` (out of git for imports, see the decision):

- **`adapters.json`**, one entry per type: `type`, `entry`, `reads`, `contract` and version, `status`
  (`exact` or `unavailable`) and `reason`.
- **`adapters/`**, a small package with the adapter files (JavaScript modules) and its own
  dependencies, installed with the project.

`entry` is always a file under `.doppelganger/`. An entry may also list `needs` (the keys the adapter
must be given, by name) and `timeoutMs` (more than the usual two minutes for one run).

**The kit.** Adapters share code through `doppelganger_util/adapters/src/kit`, which a script loads
with `const kit = await import(process.env.DG_KIT)`:

- `kit.main(fn)` prints what `fn` returns as the one JSON document, with the contract line.
- `kit.extractor`: the readers for an Express server in TypeScript (`graph`, `routes`, `tableUse`),
  a React Native client (`interactions`), a `<Stack.Screen>` navigator (`screens`) and numbered Vitest
  tests (`tests`, `testResults`). Each is told what differs in this project: where things are, the
  handler wrappers (`wrappers: ['asyncHandler']`), where tests are, how the client calls the server
  (`request`), that the project's own buttons are interactions where they are used (`components:
  'usage'`), and which attributes name an element (`naming`).
- `kit.runTests` (any project's Jest or Vitest), `kit.sqliteSchema`, `kit.sqliteRows`.
- `kit.tsMorph`, for an adapter that reads code its own way (Mirador's Screens adapter reads Expo
  Router's folders with it).

The to-do app's adapters and the template's are two-line scripts that call the kit, because that code
is what the kit's readers were written for. A run takes 1 to 3 seconds, and at most three run at once.

**Finding and running:** when a project opens, Doppelgänger reads `adapters.json`. With none, every tab
is empty and says so. For each `exact` adapter it starts `node <entry>` with the project as the working
folder, an argument list and no shell, a time limit, and only the environment the person supplied. It
takes one JSON document from stdout (`{ "contract": "routes@1", … }`, or `{ "contract": …, "unavailable":
"why" }`) and checks it against the contract. A bad document is shown as
"does not match the contract", never repaired. Outputs are kept in memory, as routes and tables are
today ([[0018 Routes and tables are read from the code, never stored]]).

## What is built

**On `Jerry-adaptation-test` (2026-12-01), on top of the list below:**

- No adapters inside Doppelgänger. The to-do app and the template have their own scripts; a project
  made from the template before this is given a copy of the template's.
- `graph@2` and `routes@2`, and Doppelgänger putting them together.
- One install per project: the repo's own install covers `doppelganger_util/*` only.
- Keys in the person's home folder, given by name to the app and to adapters that list `needs`.
- While a project is imported, every agent writes only adapters and tests, and only Doppelgänger
  writes the import's records; the limits lift when the import is finished.
- What reading Mirador needed ([[Adapter Trial Mirador]]): handler wrappers, calls across packages,
  SQL kept in constants, the project's own buttons, requests read by the project's adapter, Inspect by
  the owner React records, the page's storage, unique groups in the schema, every table in one run,
  recording functions only for small test runs, and a brief feature list for the agent.

**Where the list below says `stock:<name>`, read "the kit's reader, called from the project's own
adapter script".** It was written on `urja-adapter-runner`, with tests (`npm run dg:test`):

- **`doppelganger_util/adapters/`** (`@doppelganger/adapters`): `src/contracts.ts` (the 10 types and a
  check for each output), `src/manifest.ts` (`adapters.json`, and refusing an entry that leaves
  `.doppelganger/`), `src/runner.ts` (runs file adapters as `node` processes with no shell, a trimmed
  environment, a time and size limit; runs stock adapters in process; checks every output; remembers it
  until what it reads changes) and `src/stock/` (run, graph, routes, interactions, screens, table-use, tests, test-results).
  On the to-do app each stock adapter's output is tested equal to calling the extractor directly.
- **Running tests** (`adapters/src/stock/testResults.ts`, `server/src/miniAppTests.ts`): the Vitest runner and the
  step recorder moved into the adapters package as the stock Test results adapter, asked for `--tests T001,T002`
  or `--all`. The contract now carries each request's response and the app's functions that ran during it
  (`steps`), or the value a one-function test returned. The server's runner asks the adapter and maps the
  functions to graph nodes, so the API and the page see what they always did; an unavailable adapter answers 409
  with why. The recorder now leaves out test code, its own functions and `.doppelganger/`, so `ran` is only the
  app's. Not yet: `--all` and `testsApp` are used by nothing but the adapter, and the `replaced` list is not read.
- **Running any project's tests** (`adapters/src/stock/runnerTests.ts`, `hooks/`): the stock adapter
  `stock:test-results-runner`, with settings `{ "runner": "jest" | "vitest", "cwd": "client" }`, runs a project's own
  Jest or Vitest from the folder it is installed in, with a config of Doppelgänger's own that extends the project's
  (the `jest` key of `package.json`, `jest.config.js`, or `vitest.config.*`; a `.ts` or `.mjs` Jest config is
  `unavailable`, with that said) and adds the recorder. Its working files go in `<cwd>/.doppelganger/hooks-*`, which
  is removed after, and nothing of the project is changed (tested). Each result has the test's number (null until
  numbered), status, `ran` (the app's functions, project-relative), `testsApp`, `replaced` (the app files its
  `jest.mock` / `vi.mock` calls name) and `ranNote`. A function the recorder can't place exactly (Babel's wrappers
  around async functions) is counted and said in `ranNote`, the list is kept, and `testsApp` is true if anything
  was placed, false only if nothing at all ran, and null otherwise. On lab1-todoApp: the Jest client, 430 tests,
  420 run app code and 10 don't (all `AvatarUpload`), 91 carry a note; the Vitest server, 43 tests, 35 replace app
  files with stand-ins.
- **SQLite** (`adapters/src/stock/sqlite.ts`): `stock:database-schema-sqlite` (settings `migrations`, a folder or
  folders) applies the project's `.sql` migrations in file-name order to an empty in-memory database, in a process of
  its own with a time limit, and reads the schema that results (columns, types, keys, references, nullability), so it
  is exact for what the SQL says. It is `unavailable`, naming the file, when a migration is code (it would mean
  running the project), fails to apply, never finishes, or uses `ATTACH`, `VACUUM`, `load_extension` and the like,
  which reach outside the database. `stock:database-rows-sqlite` (settings `file`, or `dir` for the most recently
  changed `.sqlite` or `.db`) reads a page of one table, read-only, with the table name checked against the
  database's own list, integers read as BigInt so none is rounded, and no database made if there is none. On
  Actual Budget's own migrations it is `unavailable`: both migration folders mix `.sql` with `.js` and `.ts`
  migrations (16 of 71 in `loot-core` and `sync-server` together are code), which also settles that Actual
  keeps its data in SQLite, not Postgres. The to-do app's database viewer still reads its file directly.
- **The Import page and its flow** (`web/src/ImportView.tsx`, `importFlow.ts`; `server/src/handoff.ts`, `adaptationFinish.ts`): the
  person pastes an address and approves the plan, and does nothing else. The page sends the agent its first message when the
  import lands, and its next one when the person approves (the way Build and proposal approval already hand work to the agent),
  so nothing is typed. After Approve the agent installs (`install_project`), runs the tests before and after (`check_tests`),
  writes the adapters, and says it is done (`finish_adaptation`, which the server refuses until the work holds up). The page
  shows four steps in the start screen's own look, the plan with Approve, what the agent did, and the accuracy table; a project
  with no tests skips the test checks. Logic and drawn markup are tested; it has been used once in a browser (by the person,
  who found the problems this redesign fixes).
- **Live, from the first click:** the page answers at once (the project's name and "downloading it" while it comes in), then shows
  the agent's work as it happens on the Import page itself: what it is looking at and doing (the same chips the agent panel
  uses, in words: "Reading `server/src/app.ts`"), and its words as they arrive, from the chat stream the panel already shows.
  When the agent finishes, the server starts the app, which has its Run adapter now (`appRunner.restart`); until then an
  import is opened but not started, which is what produced a 502 in the phone preview.
- **Keys the app needs** (`server/src/projectEnv.ts`, the Keys card on the Import page): an app's Run adapter says which keys it needs, by
  name (a database address, a login secret); the person gives the values on the page, which keeps them in one file in the
  project's own folder (`.doppelganger/env`, out of git, readable only by the person), and the app restarts with them. The app gets
  only the keys its Run adapter names, and none of Doppelgänger's own or the person's others; a value is never sent back to the
  page; the page can only set a key the app said it needs.
- **Imports stay out of the shared install:** an import's folder is `projects/imported-<name>`, and the root `package.json`
  excludes `projects/imported-*/**` from its workspaces. Without that, two imports with a `server` package (the same repo
  twice) made every npm command in the repo fail.
- **Flaky tests in the check:** a run with failures (the before) is repeated once, and a differing after is repeated
  once; the tests that disagree with themselves are marked flaky, left out of the comparison, and listed (`ignored`) on
  the page. A difference that stays on the second run is real.
- **The whole chain, on a real project:** import from GitHub, plan, Approve, install, tests before, the agent's change
  logged, tests after, accuracy, and a change to the app itself caught, were run one after another on
  `warteamx/lab1-todoApp` with scripted steps in place of the model (the model agent itself has not been run).
  Two runs: import 1 to 2 s, install 11 to 56 s, 430 tests in 25 to 45 s; the first run's before had one failure that
  passed every time after, which is what the flaky handling is for.
- **An agent from the skill alone:** a model that had only the `adapt` skill and the API adapted a fresh TripN import, all ten
  types, matching hand counts; the places it had to decide are in the skill now. A failed adapter says its real error
  (`explainStderr`). See [[Adapter Trial lab1-todoApp]].
- **Several packages:** `settings.cwds` is a list of folders, one run in each (Actual Budget's tests are in 11
  packages); if any one can't be run the whole answer is `unavailable`, naming it, so results for some packages are
  never passed off as the project's.
- **The before and after, and the accuracy table** (`adaptationResults.ts`, `importReport.ts`,
  `api/adaptation.ts`): `POST /api/adaptation/baseline` runs all the project's tests as the "before", and only
  while nothing of the project has changed; `POST /api/adaptation/verify` runs them again as the "after" and says
  whether the same tests give the same results (a test is matched by file and name without its number, so numbering
  doesn't count as a change). `GET /api/adaptation/accuracy` counts what the app has straight from its code, with
  counters of its own that don't use the adapters, and sets each beside what its adapter found, with how it was
  counted. Tried on lab1-todoApp, the counters give 12 routes, 49 actions and 43 server tests, as counted by hand.
- **Starting a project** (`appStart.ts`, `appRunner.ts`): the app runner now starts a project from its Run
  adapter's output (each step an argument list, in its own folder inside the project, with a short environment,
  the ports filled in), not from the fixed layout. The stock Run adapter writes down the two commands the runner
  always used and lists the environment variables the code reads (with whether each has a fallback). A project
  with no working Run adapter is opened but not started, and the log says why. Checked by starting the real
  to-do server from it.
- **The workspace** (`doppelganger_util/server/src/workspace.ts`, `projectAdapters.ts`) reads only through the
  hub and watches whatever the adapters say they read. A project laid out like the to-do app and made
  before adapters is given the stock `adapters.json` once, when opened; an imported one never is. Adapter
  status is `workspace.adapters()`.
- **For the agent:** `GET /api/adapters`, `POST /api/adapters/:type/run`, the `list_adapters` and
  `run_adapter` tools, and the `adapt` skill (`doppelganger_util/server/agent-plugin/skills/adapt/`).
- **The Import core** ([[Import Spec]]): `importProject.ts` (clone, out of git, hash of every file),
  `adaptation.ts` (`log_change`, the check of the log against the files, and the guard that limits an imported
  project's agent to `.doppelganger/` and test files), `POST /api/import`, `/api/adaptation`, and the
  `log_change` and `adaptation_status` tools. An imported project's agent loads the `adapt` skill.
- **Plan, Approve, install** (`adaptationPlan.ts`, `adaptationInstall.ts`): `propose_adaptation` (a few lines, at
  most 12, details under each), the person's one Approve (an API call the agent has no tool for), a guard that
  refuses every write until then, and `POST /api/adaptation/install`, which after Approve runs the Run adapter's
  `install` steps in the project's own folder (argument lists, no shell, a trimmed environment, a time limit).

**Not built:** the database viewer going through the Database adapters (it still reads the to-do app's file directly);
the Database adapters for anything but SQLite (Postgres, MongoDB, Supabase: an agent writes those per project);
`replaced` and `testsApp` are shown to nobody yet; Luke's Design rework is not merged, so the Import tab sits beside
the old Build tab; the Import page has not been used in a browser, and the language-model agent has not been run on a real import (the whole
chain has, on lab1-todoApp, with scripted steps in its place).

---

**Parent:** [[Specs]]
