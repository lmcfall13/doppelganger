# Run: how to install and start the app

**Output** (`run@1`): `install` (steps, each `{ cwd, argv }`), `start` (per part: `name`, `cwd`, `argv`, optional
`env`, and `ready`: a `url` or a `port`; use `{serverPort}` and `{clientPort}` where the port goes), `web` (`{ url }`
where the app can be shown in a browser, or `null`), `needs` (the keys and variables it can't run without) and
optionally `checked` and `problems`. Commands are argument lists, never shell strings.

**May:** read `package.json`, scripts, lockfiles, `.npmrc`, `.env.example` and the docs. **May not:** put a secret
value anywhere, or edit the app: set the address it reads (such as `EXPO_PUBLIC_API_URL`) through `env`.

1. Find the packages and how each starts. Prefer the lockfile's manager (`npm ci` when there is a
   `package-lock.json`). Honour a project's `.npmrc` (lab1 needs `legacy-peer-deps`); if two lockfiles
   exist, choose one and say which and why in `problems`.
2. Find every environment variable the code reads (`process.env.X`, `EXPO_PUBLIC_*`). Each is a `need`, with
   `fallback: true` when the code supplies a default (`X || 'default'`, `X ?? 'default'`).
3. A server that needs a database or a key that isn't available can't start: that is a `need`, not a failure. Say
   so; don't invent a key.
4. Anything you did not actually try is not `checked`. Write only what you saw work, with what you ran.
