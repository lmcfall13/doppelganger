# Toy app: multi-user todo list

The app the first Doppelgänger graph was built from, now designed and built further in
Doppelgänger itself (friends and profiles, 2026-11-26). It is **not** the Doppelgänger interface.
What it first had to contain, and why, is in `vault/Specs/Toy App Spec.md`.

Doppelgänger's tests don't read this folder: they read a frozen copy in
`doppelganger_util/extractor/test/fixtures/todo-app`, so changing this app never breaks them.

| Folder | What it is |
|---|---|
| `mobile/` | Expo (React Native) client: login, todo list, stats. Runs on web, iOS and Android |
| `server/` | Express API: stub login, todo CRUD, and the access rule. Data is stored in SQLite |
| `shared/` | Types and `computeStats`, imported by both sides |

## Run it

Needs Node 22.13 or later, for the built-in `node:sqlite`. The app has its own install, in this folder (its `package.json` lists `shared/`, `server/` and `mobile/` as workspaces; nothing is shared with Doppelgänger's or any other project's). From the repo root:

```bash
npm run todo:install     # once: installs this app's packages into projects/todo-app/node_modules
npm run todo:server      # API on http://localhost:3000
npm run todo:web         # client on http://localhost:8081
npm run todo:test        # the server's tests (shared has none)
npm run todo:typecheck   # all three packages
```

`npm run dg` starts the server and the client together with Doppelgänger, which shows the app live
in its Workstation tab.

Any username logs you in, and the token you get back is your user id. There are no passwords, and
the token never expires (see "Known security holes" in `vault/Specs/Toy App Spec.md`).

Data is saved in `server/todo.sqlite` and survives a restart. Delete that file to start empty, or
set `DB_FILE` to use another one. Node prints an `ExperimentalWarning` for SQLite on start. It is
harmless.

## Tests

The tests are in `server/test/`. Each one has a permanent number and is written as a header of data
with a helper from `server/test/spec.ts`:

- `integrationTest({ id, name, given, steps, check? })` creates the `given` users and their todos,
  then sends each step's request and checks its status and the body fields listed.
- `unitTest({ id, name, call, input, expect, check? })` calls one function with fixed input.

A new test takes the next free number (`T003`) and keeps it. Every test runs on its own in-memory
database, so the tests never touch `todo.sqlite`. Doppelgänger reads the headers and runs tests by
number from the Workstation. The rules are in
`vault/Decisions/0020 The mini-app owns its tests, written as headers of data.md`.

| Number | Name | File |
|---|---|---|
| T001 | Login is safe from SQL injection | `server/test/auth.test.ts` |
| T002 | Rejects a todo with an empty title | `server/test/todos.test.ts` |

On the Android emulator or a phone, start the client with
`EXPO_PUBLIC_API_URL=http://<your machine's IP>:3000`.
