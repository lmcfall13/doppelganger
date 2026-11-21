---
type: spec
status: draft
updated: 2026-11-21
---

# Adapters

**What Doppelgänger needs from a project to work, and how hard it is to bring another app up to
that.** A study, not a plan. Nothing here is built, and every "where it lands" is a guess until it
is tried on a real app (see the projects below).

## Main finding

**There are no adapters yet, only one fixed layout.** Every project must look like the to-do app,
and the layout is one constant with no per-project settings
([[0031 Projects are folders in projects, one open at a time, with the same layout]],
`doppelganger_util/extractor/src/config.ts:33`). Importing an existing app is the open question in
[[Projects and Build Spec]]. An adapter would turn each row below from a fixed assumption into a
per-project setting.

## The 13 adapters

**Where it lands** is my guess before trying; the last column is what happened on `warteamx/lab1-todoApp`
(below).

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

## Tried on lab1-todoApp (2026-11-21)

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

**Exactly what I changed in the clone** (the start of a "how to adapt a project" tutorial):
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
- **242 phone-app tests:** the test reader looks only in `server/` and `shared/`, and the app's 10 phone-app test files are in `mobile/`.

## How to adapt a project (first draft)

Written from the seven changes made to lab1-todoApp. Each step says who does it: **agent** (a rule
the agent can follow) or **human** (needs a person's judgment or access). Nothing here has been
tried on a second app.

1. **Rename the phone app's folder to `mobile/`.** Agent.
2. **Move the server's tests to `server/test/`.** Agent. Fix their imports (`'../../` becomes
   `'../../src/`) and the test setup path in `vitest.config.ts`, then run the tests to check.
3. **Put a number (`T001`, `T002`, …) at the start of each test title.** Agent. Writing each test's
   header of data, so the Tests tab can show it, is **human**: the agent can't work out what a
   mocked test is meant to prove.
4. **Unwrap handlers wrapped in helpers such as `asyncHandler(...)`.** Agent, once a human has
   confirmed it is safe. It was safe here because Express 5 passes async errors on; check the
   Express version first. Run the typecheck and the tests after.
5. **Move the phone app's code into `mobile/src/`** and update the `@/*` alias in `tsconfig.json`.
   Agent. Typecheck after (not done on lab1-todoApp).
6. **Route every call to the server through one `request('GET', '/path')` helper.** Agent. A human
   should check that each link now shows up; on lab1-todoApp none did, because of the custom
   `<Button>`.
7. **Make the server start from `server/src/index.ts`.** Agent. Giving it working keys, such as
   Supabase's, is **human**.

**No step fixes these yet** (all human): actions hidden behind a custom `<Button>`, SQL written as
tagged templates, a database that isn't SQLite, screens in expo-router, and tests that have no steps
to replay.

## Projects to try it on

Checked on GitHub on 2026-11-21. Neither has been cloned or run, so the fit is a guess.

| Project | Scope | Licence | Last push | Stack | Likely trouble |
|---|---|---|---|---|---|---|
| `warteamx/lab1-todoApp` | In scope | MIT | 2026-09-24 | Expo + Express 5 in TypeScript, Vitest and supertest on the server, Supabase as the database | Folders are `client/` and `server/`; expo-router (rows 1, 10); Supabase (rows 8, 9) |
| `vicksidhu/TripN` | In scope | None stated | 2026-11-20 (created 2026-11-19) | Expo + Express 5 in TypeScript, in `mobile/` and `server/`, MongoDB through Mongoose | No tests found (row 2); expo-router (row 10); MongoDB (rows 8, 9). No licence means we have no permission to copy it into the repo |
| `Tharun-Kumaran/todo-app` | Out of scope, for comparison | None stated | 2026-11-15 | React + Vite (web, not Expo) with a local JSON API backend | No phone app, so rows 1, 6, 10, 11 and 12 all change. Test framework not checked |

`lab1-todoApp` is the better first try, because it has real tests and a licence. `TripN` has
exactly our folder names but nothing to run. The licence gap matters before either goes into
`projects/`.

**Still to do:** the full app on lab1-todoApp (rows 12 and 13), and a second project.

---

**Parent:** [[Specs]]
