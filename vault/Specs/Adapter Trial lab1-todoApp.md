---
type: spec
status: draft
updated: 2026-11-25
---

# Adapter Trial lab1-todoApp

**The evidence behind [[Adapters]] and [[Import Spec]]: what happened when the first draft of the
adapter list was tried on `warteamx/lab1-todoApp`.** The trial used the old approach, reshaping the
app until Doppelgänger's readers could read it. Jerry's review of PR #9 ruled that approach out (see
[[0041 Each project gets its own adapters, and Doppelganger reads only their output]]), so the changes
listed here are what **not** to do. The trial and the numbers stay as evidence, and the last section
says how each problem is handled under adapters.

## The 13 rows, as first written

**Where it lands** is my guess before trying; the last column is what happened on `warteamx/lab1-todoApp`.
These rows describe assumptions (`mobile/`, `request('POST', …)`, a `.sqlite` file). [[Adapters]] replaces
them with types defined by their output, and it says where each row went.

**Where it lands:** *works as is* (a matching app needs nothing), *agent can adapt* (small,
rule-based edits such as adding test headers or moving folders), *needs a human* (no reliable
rule).

| # | Adapter | What it expects | Where it lands | Why | Tried on lab1-todoApp |
|---|---|---|---|---|---|
| 1 | Folder layout | A phone app in `mobile/`, an Express server in `server/`, shared types in `shared/`. | Agent can adapt | Renaming or moving folders follows a rule. | **Agent can adapt** (guess right). Renamed `client/` to `mobile/`. No `shared/` folder, which is fine. |
| 2 | Test folder and headers | Tests in `<package>/test/`, each written through a helper whose header states its data and has a number like `T002`. | Agent can adapt | Wrapping existing tests in headers is mechanical; an app with no tests needs a human to decide what to test. | **Agent can adapt**, but only partly. Moved the tests to `server/test/` and numbered all 43 (T001–T043); all 43 are found, each flagged "no header", so the Tests tab has no data to show. |
| 3 | Test runner | Vitest, run by test number. | Works as is | Fine for Vitest apps; Jest or another runner means changing Doppelgänger, not the app. | **Works as is** (guess right). Their Vitest 3 tests run on our Vitest 5: 43 pass, and `-t T005` runs just one. |
| 4 | Replay recorder | The test helper passes each step through a small hook so Doppelgänger can see which functions ran. | Agent can adapt | It is the same few lines in every helper. | **Needs a human** (guess wrong). Their tests replace the whole service layer with mocks and send no steps, so there is nothing to record or replay. |
| 5 | Dependency-graph parser | A TypeScript Express server, with routers and handlers written in the ordinary ways. | Works as is | It reads standard Express; anything else it cannot read is listed as unresolved, never guessed. | **Agent can adapt** (guess wrong). Every route handler was wrapped in `asyncHandler(...)`, which the parser can't read: 3 routes found. After unwrapping 8 handlers, 11 of 12. |
| 6 | Feature and interaction listing | React components with handlers such as `onPress` in the phone app's `.tsx` files. | Works as is | It reads handlers straight from the code, wherever the components are. | **Needs a human** (guess wrong). Found only 20 interactions, none of them the app's own add, edit or delete. They go through the app's own `<Button>`, which the finder reads as one shared Button. |
| 7 | Client-to-server links | Server calls written as `request('POST', '/todos')`. | Agent can adapt | Wrapping each `fetch` in that one helper is a rule. | **Agent can adapt**, but not confirmed. Wrapped 7 `fetch` calls in one `request('GET', …)` helper. No interaction reaches a route yet, because of row 6. |
| 8 | Tables per function | Plain SQL written as strings in the server code. | Needs a human | An ORM or a hosted database has no SQL to read, and no rule replaces it. | **Needs a human** (guess right, different reason). The SQL is real, but written as `sql\`…\`` templates from the `postgres` library, and the reader finds 0 tables. |
| 9 | Database viewer | A `.sqlite` file inside `server/`. | Needs a human | Postgres, MongoDB or Supabase need a new way to read them. | **Needs a human** (guess right). No `.sqlite` file: the data is in Postgres on Supabase. |
| 10 | Screens (Build tab) | One navigator file that lists every `<Stack.Screen>`. | Needs a human | Tabs, nested navigators and file-based routing (expo-router) have no reader yet. | **Needs a human** (guess right). expo-router has no navigator file; the finder reports "There is no mobile/src/navigation/RootNavigator.tsx". |
| 11 | How the app starts | The server starts with `tsx watch src/index.ts` on port 3000, the phone app with Expo on 8081, and the app reads its server address from `EXPO_PUBLIC_API_URL`. | Agent can adapt | Entry file, scripts and address are small, rule-based edits. | **Needs a human** (guess wrong). The entry is `src/server.ts`, not `src/index.ts` (a copy fixes that), and it crashes without Supabase keys. With dummy keys: `/ping` and `/api/health` answer, `/api/todo` gives 401. |
| 12 | Inspecting the live app | The app runs in development mode and is served through Doppelgänger's port. | Works as is | It needs nothing from the code, only an Expo dev server. | **Not tried.** Needs the Expo web app running, and the client's packages are not installed. |
| 13 | Doppelgänger's files in the project | A `.doppelganger/` folder, and the packages listed in the repo's workspaces under `projects/<slug>/`. | Agent can adapt | Doppelgänger makes the folder itself, and the workspace entries and package names are routine edits. | **Not tried.** It means adding the project to our repo's workspaces, which changes our repo. |

Code for each: 1 `extractor/src/config.ts`; 2 `extractor/src/tests.ts`; 3
`server/src/miniAppTests.ts`; 4 `server/src/stepRecorder.ts`; 5 `extractor/src/extract.ts`; 6
`extractor/src/interactions.ts`; 7 `extractor/src/routes.ts`; 8 `extractor/src/tables.ts`; 9
`server/src/workspace.ts`; 10 `extractor/src/screens.ts`; 11 `server/src/miniApp.ts` and
`server/src/appRunner.ts`; 12 `server/src/appProxy.ts`; 13 `extractor/src/config.ts`. All paths are
under `doppelganger_util/`.

## The trial (2026-11-21)

Done on a clone in a temporary folder outside our repo, with no Doppelgänger code changed. I ran
Doppelgänger's own extractors and test runner on it, not the full app, so rows 12 and 13 are untried.

**Score:** 1 works as is (row 3), 4 the agent can adapt (rows 1, 2, 5, 7), 6 need a human (rows 4, 6, 8,
9, 10, 11), 2 not tried (rows 12, 13).

**Where my guesses were wrong:**
- **Row 5 (parser):** I said it works as is. A wrapper around every handler hid all but 3 routes.
- **Row 6 (interactions):** I said it works as is. It runs, but misses the app's real actions.
- **Row 4 (replay):** I said the agent can adapt. The tests have no steps to record.
- **Row 11 (start):** I said the agent can adapt. The server can't do anything without real Supabase keys.
- **Row 8:** right, but for a different reason (SQL in tagged templates, not an ORM).

**Exactly what I changed in the clone** (the old approach; changes 1, 2 (the move), 4, 5, 6 and 7 are
now ruled out):
1. Renamed `client/` to `mobile/`.
2. Moved `server/src/__tests__/` to `server/test/`, changed `'../../` to `'../../src/` in their imports,
   and pointed `setupFiles` in `server/vitest.config.ts` at `./test/setup.ts`.
3. Put `T001`–`T043` at the start of the 43 `it(...)` titles.
4. Removed `asyncHandler(...)` from the 8 handlers in the health, todo and profile controllers. Express 5
   already passes async errors on. The typecheck stayed clean and the 43 tests still passed.
5. Moved the client's folders into `mobile/src/` and changed the `@/*` alias in its `tsconfig.json`.
6. Added `mobile/src/api/request.ts` and turned 7 `fetch` calls in `todo.api.ts` and `profile.api.ts`
   into `request('GET', '/api/todo', …)`.
7. Copied `server/src/server.ts` to `server/src/index.ts`.

Before and after: routes found 3 to 11 (10 different URLs, because `/api/health` is registered twice), tests found 0 to 43, interactions found 0 to 20. The changes are saved as a patch:
`vault/Specs/adapter-trials/lab1-adaptations.patch`. The mobile changes (5 and 6) could not be
typechecked because the client's packages were not installed.

## Accuracy on lab1-todoApp

What the app really has, counted straight from its code with a small throwaway script (not
Doppelgänger's readers), against what Doppelgänger found. Counted on 2026-11-21 at `083a843`.

| What | The app has | Before the fixes | After the fixes |
|---|---|---|---|
| Server routes | 12 | 3 (25%) | 11 (92%) |
| Server tests | 43 | 0 found | 43 found, but 0 have a header (so no data shown) |
| User actions (handlers like `onPress`) | 49 | 0 (the app's code was not found) | 20 (41%) |
| Actions that lead to a server route | not counted | 0 | 0 |
| Database tables | 3 (`todos`, `todo_metadata`, `profiles`) | 0 | 0 |

How the app's numbers were counted: a route is each `get`, `post`, `put` or `delete` registered in the
server (including `/ping`, `/api-docs` and `/api/health`, which is registered twice); a test is each
`it()` in `server/test`; an action is each handler prop such as `onPress` or `onValueChange`, leaving
out typing and scrolling events. The 11 routes found are 10 different URLs. The 49 actions are 20 on
ordinary elements and 29 on the app's own components.

**Still missed after the fixes:**
- **1 route, `GET /api-docs`:** it is the Swagger page from a library, not a handler written in the app.
- **29 of 49 actions:** 23 are `<Button onPress>`, including add, edit and delete, because the finder skips the app's own components and shows one shared Button instead.
- **Every link from an action to a server route:** none of the 20 actions it finds leads to a route, since the buttons that save to the server are among the 29 it skips.
- **All 3 tables:** the SQL is written as `sql\`…\`` templates, which the table reader does not read.
- **All test data:** the 43 tests have no header of data, so the Tests tab and Replay have nothing to show.
- **The phone-app tests (430 pass under Jest, found 2026-11-27; the 242 first written was not a test count):** the test reader looks only in `server/` and `shared/`, and the app's 10 phone-app test files are in `mobile/`.

## How each problem is handled under adapters

Under adapters, tried 2026-11-27 (see the next section). "Unavailable" means the adapter says it cannot read this
exactly ([[Adapters]], no guessing). Whether lab1 defines its tables in its repo at all, or only in the
Supabase dashboard, has not been checked.

| Problem on lab1 | Under adapters |
|---|---|
| 3 of 12 routes: every handler wrapped in `asyncHandler(...)` | The **Routes** and **Graph** adapters read `asyncHandler(fn)` as written, and the handler is `fn`. Nothing is unwrapped. `GET /api-docs` comes from a library, so Routes lists it with no handler function in the app |
| 20 of 49 actions: the app's own `<Button>` hides add, edit and delete | The **Interactions** adapter knows `<Button>` passes `onPress` on, so each button is an action |
| No action leads to a route; 7 `fetch` calls rewritten into `request()` | The Interactions adapter reads the `fetch` calls and React Query `mutate` as written and outputs each action's server calls. A call whose path it cannot read exactly is listed as unresolved. No rewriting |
| 0 of 3 tables: SQL in `sql\`…\`` templates | The **Table use** adapter reads the templates. The **Database schema** adapter reads how the project defines its tables, or says unavailable if they are not defined in the project |
| No `.sqlite` file: the data is in Supabase | The **Database rows** adapter reads Supabase with keys the person supplies, read-only. Without keys it says unavailable |
| 43 server tests found, none with a header | The **Tests** adapter numbers them in place, T001 to T043 (format change), and writes a header only where a test is exactly data. A test that mocks the service layer gets no header. Moving tests to `server/test/` and changing imports is not needed: it finds tests where they are |
| Phone-app tests never looked at | The Tests adapter finds tests wherever the project keeps them. The **Test results** adapter runs them with Jest. **Tried 2026-11-27:** the client is Jest 29 (jest-expo): 430 tests in 10 suites pass with `--runInBand`. The server is Vitest. The earlier "242" was not the test count |
| Tests mock the service layer, so nothing to record | The Test results adapter records which of the app's functions each test ran, through a hook into Jest. A test that ran none is flagged as not testing the app. These tests still run the routes and controllers, so they are not flagged by that rule alone; what they ran is shown. **Tried 2026-11-27 on 7 client tests** (`api/__tests__`): the hook recorded the right functions, checked against the source by hand. **Full run, 430 tests (2026-11-27):** 10 ran none of the app's functions, all in `AvatarUpload.test.tsx`, which tests a stand-in component defined in the test file; the other 420 ran app code. **Server, Vitest, 43 tests:** all record with the same hook and none is flagged. The controller tests mock the service layer and never run `todo.service.ts`, so a `replaced` list is needed to flag them (see [[Adapters]]) |
| Starts from `src/server.ts` and crashes without Supabase keys | The **Run** adapter starts `src/server.ts` as it is and lists the keys it needs. Without them the project opens, says the app is not running, and why |
| `client/` renamed to `mobile/`, folders moved, `@/*` alias changed | Not needed. Each adapter finds its own files |
| expo-router has no navigator file | The **Screens** adapter reads the file-based routes as written, or says unavailable |
| Expo ~56 against the to-do app's ~57 | One environment per project, installed in the project's own folder |

## The adapters, written and run on lab1 (2026-11-27)

Written in a scratch clone, way A only: `git status` there shows only the new `.doppelganger/`. Each was
checked against a hand count.

| Adapter | Result |
|---|---|
| Graph | exact: 64 of 64 functions in `server/src`, with `asyncHandler(fn)` read as written |
| Routes | exact: 12 of 12; `GET /api-docs` has no handler (Swagger) |
| Interactions | exact: 47 of 49 handler props. The 2 left out are `onSuccess` callbacks. 9 actions reach the server, each matching a route |
| Screens | exact: 13 of 13 route files; `/` is claimed by two files and flagged |
| Table use | exact: 3 of 3 tables across 7 functions |
| Run | exact: 12 of 12 environment names. `npm ci` works; with dummy Supabase values `/ping` answers; without them the server exits |
| Database schema | unavailable: the project defines no tables |
| Database rows | unavailable: written, never run, no keys |

Tests and Test results: see the Jest trial above. The stock table reader credits a table named `SET` for
`ON CONFLICT … DO UPDATE SET`, a bug in `doppelganger_util/extractor/src/tables.ts`, not yet fixed.

## The Test results adapter on lab1 (2026-11-27)

Run through the stock `test-results-runner` adapter (as written into the repo, not the scratch scripts), with lab1's own
Jest and Vitest and no change to the project:

| | Jest, `client/` | Vitest, `server/` |
|---|---|---|
| Tests | 430 in 10 files, all pass, 26 s | 43 in 6 files, all pass, 1 s |
| Run app code (`testsApp` true) | 420 | 43 |
| Not testing the app (`testsApp` false) | 10, all in `AvatarUpload.test.tsx` (its own stand-in component) | 0 |
| Replace app files with stand-ins (`replaced`) | 7 (for example `providers/authProvider.tsx`) | 35: the controller tests mock the service layer |
| Function list may be incomplete (`ranNote`) | 91 (Babel's async wrappers) | 0 |
| Numbered | 0 | 0 |

The accuracy counters (`importReport.ts`), run on the same clone, reproduce the hand counts: 12 routes, 49 actions, 43
server tests and 0 tables; for the Jest client they count 276 `it(` calls where Jest ran 430 tests, because an `it.each`
makes several (this is what the earlier "242" was).

## The whole import on lab1, one step after another (2026-11-27)

Scripted steps in place of the model, through the real API code: clone from GitHub (1 to 2 s, `.git` removed, kept out of
git), plan, an install refused before Approve and run after (`npm ci` in `client/`, 11 to 56 s), the 430 Jest tests
before, one test file numbered and logged, the tests after (same tests, same results, log matching the files), and
then a change to `client/api/todo.api.ts`, which the check reported as a change to the app itself, not logged. One of
the two runs had a before with one failing test that passed every time after: a flaky first run, which is why a run
with failures is now repeated and flaky tests are left out of the comparison.

## An agent adapts TripN from the skill alone (2026-11-28)

A stand-in agent (a model working only from the `adapt` skill and the API, not the in-app agent) read a fresh import of
`vicksidhu/TripN`, proposed a six-line plan, was approved by a person, and wrote adapters for all ten types, installing
the project's packages and the adapters' own. Checked afterwards against hand counts it never saw:

| | Agent's adapter | Independent check |
|---|---|---|
| Routes | 18 (stock) | hand count 18; identical set to the earlier agent's |
| Graph | 22 nodes (stock) | same as before |
| Table use | 17 functions (its own; the stock one was wrong) | same function count; per-function tables checked by hand |
| Screens | 8 (its own; stock found 0: expo-router) | 8 files |
| Interactions | 27 actions, 11 with calls (its own; stock missed the buttons the app's own component wraps) | hand count 28, the known forwarding `Pressable`; two server calls the earlier run missed are real (`handleAddActivity` ends with `await loadActivities()`) |
| Database schema | 5 collections, 44 columns | same fields as the earlier run, which also listed Mongoose's `__v` |
| Tests | none, with what was searched | 0 test files |
| Database rows, Test results | unavailable, with reasons | n/a |

It reported what in the skill was unclear; those are fixed (see the log). The log check was clean: nothing outside
`.doppelganger/` changed.

## Second project: TripN (2026-11-27)

The adapters were written and run on `vicksidhu/TripN` (Expo + Express 5, MongoDB through Mongoose, no
tests), each against a hand count. The scripts are in a scratch folder, not the repo.

| Adapter | Result |
|---|---|
| Graph | 22 nodes, matching the hand count (21 functions plus the module); 22 unresolved calls on `any` values |
| Routes | 18 of 18, mounts applied |
| Interactions | 27 of 28 handler props; the one left is a button's own forwarding `Pressable`. `signIn` and `signOut` unresolved |
| Table use | 17 functions, 0 differences from a regex count |
| Database schema | 5 collections, 49 fields, 0 differences against running the models through Mongoose (`default`, `enum`, `min`/`max` not compared) |
| Screens | 8 of 8 files, 3 of 3 tab titles |
| Tests | none, with what was searched listed |
| Run | 7 environment names, 4 with no fallback. The server installs but never listens without a reachable MongoDB; the mobile install failed when the disk filled |

Database rows and Test results are `unavailable` (needs `MONGO_URI`; no tests).

## Next projects

Checked on GitHub on 2026-11-21. Neither has been cloned or run, so the fit is a guess.

| Project | Scope | Last push | Stack | Likely trouble |
|---|---|---|---|---|
| `warteamx/lab1-todoApp` | In scope | 2026-09-24 | Expo + Express 5 in TypeScript, Vitest and supertest on the server, Supabase as the database | expo-router; Supabase |
| `vicksidhu/TripN` | In scope | 2026-11-20 (created 2026-11-19) | Expo + Express 5 in TypeScript, in `mobile/` and `server/`, MongoDB through Mongoose | No tests found; expo-router; MongoDB |
| `Tharun-Kumaran/todo-app` | Out of scope, for comparison | 2026-11-15 | React + Vite (web, not Expo) with a local JSON API backend | No phone app, so Interactions, Screens and Run all change. Test framework not checked |

| `actualbudget/actual` (from Tim) | In scope, surveyed only (2026-11-27, `9409bbe`; nothing installed or run) | Yarn 4 workspaces monorepo of 14 packages: React 19 and react-router in `desktop-client`, an Express 5 server in `sync-server`, local-first logic in `loot-core`. **SQLite** (better-sqlite3, sql.js), not Postgres: no Postgres driver is declared anywhere, and `loot-core` has 62 `.sql` migrations. Vitest 5 in every package, 385 test files | Server code is mixed `.js` and `.ts`, and the extractor reads only TypeScript; tests are spread over 11 packages, but the runner adapter takes one folder; a full install is very large |

Tried on Actual's migrations (2026-11-27): the SQLite schema adapter is `unavailable` for both of its migration
folders, naming the code migrations (`packages/loot-core/migrations/1632571489012_remove_cache.js` and others). That
is the adapter keeping to "no guessing"; an agent-written adapter could read the SQL strings inside those files.

`lab1-todoApp` is the better first try, because it has real tests. `TripN` has exactly our folder
names but nothing to run.

**Still to do:** write the adapters for lab1-todoApp and run the full app, then a second project.

---

**Parent:** [[Specs]]
