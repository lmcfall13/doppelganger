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

**Where it lands:** *works as is* (a matching app needs nothing), *agent can adapt* (small,
rule-based edits such as adding test headers or moving folders), *needs a human* (no reliable
rule).

| # | Adapter | What it expects | Where it lands | Why |
|---|---|---|---|---|
| 1 | Folder layout | A phone app in `mobile/`, an Express server in `server/`, shared types in `shared/`. | Agent can adapt | Renaming or moving folders follows a rule. |
| 2 | Test folder and headers | Tests in `<package>/test/`, each written through a helper whose header states its data and has a number like `T002`. | Agent can adapt | Wrapping existing tests in headers is mechanical; an app with no tests needs a human to decide what to test. |
| 3 | Test runner | Vitest, run by test number. | Works as is | Fine for Vitest apps; Jest or another runner means changing Doppelgänger, not the app. |
| 4 | Replay recorder | The test helper passes each step through a small hook so Doppelgänger can see which functions ran. | Agent can adapt | It is the same few lines in every helper. |
| 5 | Dependency-graph parser | A TypeScript Express server, with routers and handlers written in the ordinary ways. | Works as is | It reads standard Express; anything else it cannot read is listed as unresolved, never guessed. |
| 6 | Feature and interaction listing | React components with handlers such as `onPress` in the phone app's `.tsx` files. | Works as is | It reads handlers straight from the code, wherever the components are. |
| 7 | Client-to-server links | Server calls written as `request('POST', '/todos')`. | Agent can adapt | Wrapping each `fetch` in that one helper is a rule. |
| 8 | Tables per function | Plain SQL written as strings in the server code. | Needs a human | An ORM or a hosted database has no SQL to read, and no rule replaces it. |
| 9 | Database viewer | A `.sqlite` file inside `server/`. | Needs a human | Postgres, MongoDB or Supabase need a new way to read them. |
| 10 | Screens (Build tab) | One navigator file that lists every `<Stack.Screen>`. | Needs a human | Tabs, nested navigators and file-based routing (expo-router) have no reader yet. |
| 11 | How the app starts | The server starts with `tsx watch src/index.ts` on port 3000, the phone app with Expo on 8081, and the app reads its server address from `EXPO_PUBLIC_API_URL`. | Agent can adapt | Entry file, scripts and address are small, rule-based edits. |
| 12 | Inspecting the live app | The app runs in development mode and is served through Doppelgänger's port. | Works as is | It needs nothing from the code, only an Expo dev server. |
| 13 | Doppelgänger's files in the project | A `.doppelganger/` folder, and the packages listed in the repo's workspaces under `projects/<slug>/`. | Agent can adapt | Doppelgänger makes the folder itself, and the workspace entries and package names are routine edits. |

Code for each: 1 `extractor/src/config.ts`; 2 `extractor/src/tests.ts`; 3
`server/src/miniAppTests.ts`; 4 `server/src/stepRecorder.ts`; 5 `extractor/src/extract.ts`; 6
`extractor/src/interactions.ts`; 7 `extractor/src/routes.ts`; 8 `extractor/src/tables.ts`; 9
`server/src/workspace.ts`; 10 `extractor/src/screens.ts`; 11 `server/src/miniApp.ts` and
`server/src/appRunner.ts`; 12 `server/src/appProxy.ts`; 13 `extractor/src/config.ts`. All paths are
under `doppelganger_util/`.

## Projects to try it on

Checked on GitHub on 2026-11-21. Neither has been cloned or run, so the fit is a guess.

| Project | Scope | Licence | Last push | Stack | Likely trouble |
|---|---|---|---|---|---|
| `warteamx/lab1-todoApp` | In scope | MIT | 2026-09-24 | Expo + Express 5 in TypeScript, Vitest and supertest on the server, Supabase as the database | Folders are `client/` and `server/`; expo-router (rows 1, 10); Supabase (rows 8, 9) |
| `vicksidhu/TripN` | In scope | None stated | 2026-11-20 (created 2026-11-19) | Expo + Express 5 in TypeScript, in `mobile/` and `server/`, MongoDB through Mongoose | No tests found (row 2); expo-router (row 10); MongoDB (rows 8, 9). No licence means we have no permission to copy it into the repo |
| `Tharun-Kumaran/todo-app` | Out of scope, for comparison | None stated | 2026-11-15 | React + Vite (web, not Expo) with a local JSON API backend | No phone app, so rows 1, 6, 10, 11 and 12 all change. Test framework not checked |

`lab1-todoApp` is the better first try, because it has real tests and a licence. `TripN` has
exactly our folder names but nothing to run. The licence gap matters before either goes into
`projects/`.

**What would confirm this note:** run each project through the 13 rows and record which ones
worked as is.

---

**Parent:** [[Specs]]
