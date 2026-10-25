# Toy app: multi-user todo list

The test fixture the first Doppelgänger graph is built from. It is **not** the Doppelgänger
interface. What it has to contain, and why, is in `vault/Specs/Toy App Spec.md`.

| Folder | What it is |
|---|---|
| `mobile/` | Expo (React Native) client: login, todo list, stats. Runs on web, iOS and Android |
| `server/` | Express API: stub login, todo CRUD, and the access rule. Data is stored in SQLite |
| `shared/` | Types and `computeStats`, imported by both sides |

## Run it

Needs Node 22.13 or later, for the built-in `node:sqlite`. From the repo root, after `npm install`:

```bash
npm run todo:server      # API on http://localhost:3000
npm run todo:web         # client on http://localhost:8081
npm run todo:test        # shared + server tests
npm run todo:typecheck   # all three packages
```

Any username logs you in, and the token you get back is your user id. There are no passwords.

Data is saved in `server/todo.sqlite` and survives a restart. Delete that file to start empty, or
set `DB_FILE` to use another one. The tests use a fresh in-memory database per test. Node prints an
`ExperimentalWarning` for SQLite on start. It is harmless.

On the Android emulator or a phone, start the client with
`EXPO_PUBLIC_API_URL=http://<your machine's IP>:3000`.
