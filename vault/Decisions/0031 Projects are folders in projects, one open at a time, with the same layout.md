---
type: decision
status: accepted
updated: 2026-11-20
decided-by: jerry
---

# 0031 Projects are folders in projects, one open at a time, with the same layout

## Context

Doppelgänger has to work on more than the to-do app: a person starts a project and builds it on
the graph. Luke's PR #8 made apps in Doppelgänger and, in its last commit, moved them out of the
repo to `../doppelganger-apps/`. Its apps had only an Expo client, so their process graph was
always empty: the graph is built from a project's server
([[0010 Backend first, frontend and decode deferred]]). The review on PR #8 (2026-11-20) set the
user story this follows ([[Projects and Build Spec]]).

## Decision

- **Every project is a folder in `projects/`, in the repo, beside `doppelganger_util/`.** The repo is
  a set of folders side by side, so a project sits beside Doppelgänger, not inside it, and the team
  sees every project's edits in git. `examples/` became `projects/`; the to-do app is
  `projects/todo-app`. Projects are found by scanning the folder.
- **Every project has the to-do app's layout:**
  - a React Native app (Expo, TypeScript) in `mobile/`, with every screen registered in
    `mobile/src/navigation/RootNavigator.tsx`
  - an Express server (TypeScript) in `server/`, with its numbered tests
  - shared types in `shared/`

  The layout is one constant, `PROJECT_LAYOUT` in `doppelganger_util/extractor/src/config.ts`; there
  is no per-project configuration.
- **New project copies `doppelganger_util/templates/project`:** a Home screen, `GET /health` and
  T001. The folder and its npm scope (`@<slug>/mobile`, `@<slug>/server`, `@<slug>/shared`) are made
  unique with a number when taken, and the repo's npm install links its packages (root workspaces
  `projects/*/*`).
- **A project's graph and features seed are committed with it,** in `projects/<slug>/.doppelganger/`
  (`graph.json` as [[0013 The graph file is the source of truth, served and watched on port 4000]]
  says, `features.json` as
  [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]] says).
  `npm run dg:graph` builds every project's graph, or the ones named.
- **One project is open at a time.** Opening another stops the running one and switches the whole
  server to the new one: its graph, features, explanations, screens, tests, database and agent.
  This uses Luke's `createSwitchable` and `appRunner`. Every project runs on the same ports:
  server 3000 and phone app 8081, or `DG_SERVER_PORT` and `DG_CLIENT_PORT`. The phone app finds
  the server through `EXPO_PUBLIC_API_URL`.
- **The page opens on the list of projects.** A switcher at the top left changes project. An
  existing project opens on the Workstation, and a new one on Build.

Replaces 0026 (apps started in Doppelgänger outside the repo, from an Expo-only template, changed
by templates on every edit).

## Alternatives considered

- **Projects outside the repo, in `../doppelganger-apps/`.** Not taken: the team would not see a
  project's edits, and the repo is already a collection of folders.
- **A client-only template.** Not taken: with no server, a project's graph stays empty.
- **A layout file per project.** Not taken: every project has the same layout, so one constant is
  simpler.

## Consequences

- A new project adds its packages to `package-lock.json`, and a project's folder shows up in
  `git status` until someone commits it or removes it.
- All projects share the repo's one `node_modules`, so a new project installs in seconds, but two
  projects can't use different versions of Expo.
- A project made by a teammate shows up on a `git pull`; its description and Build screens don't,
  because they live in each person's database ([[0032 One database holds every project's knowledge, keyed by project]]).

---

**Parent:** [[Decisions]]
