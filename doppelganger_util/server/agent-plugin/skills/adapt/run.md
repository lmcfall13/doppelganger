# Run: how to install and start the app

**Output** (`run@1`): `install` (steps, each `{ cwd, argv }`), `start` (per part: `name`, `cwd`, `argv`, optional
`env`, and `ready`: a `url` or a `port`; use `{serverPort}` and `{clientPort}` where the port goes), `web` (`{ url }`
where the app can be shown in a browser, with optional `storage`, or `null`), `needs` (the keys and variables it
can't run without) and optionally `checked` and `problems`. Commands are argument lists, never shell strings.

Every project has its own install, in its own folder. Nothing is shared with Doppelgänger or with other projects.

**May:** read `package.json`, scripts, lockfiles, `.npmrc`, `.env.example` and the docs. **May not:** put a secret
value anywhere, or edit the app: set the address it reads (such as `EXPO_PUBLIC_API_URL`) through `env`.

1. Find the packages and how each starts. Prefer the lockfile's manager (`npm ci` when there is a
   `package-lock.json`). Honour a project's `.npmrc`; if two lockfiles exist, choose one and say which and why in
   `problems`. Write commands as `node`, `npm` or `npx` and their arguments: Doppelgänger starts those the same on
   Windows, macOS and Linux. For a tool the project installs, use `npx` (`['npx', 'tsx', 'watch', 'src/index.ts']`).
2. Find every environment variable the code reads (`process.env.X`, `EXPO_PUBLIC_*`) by reading the code, and
   list each as a `need` with where it is read. `fallback: true` only when the app still starts and works without
   it (the code has a default, or skips the feature). A key the code fails without is `fallback: false`, even if
   only one feature uses it: say which feature in `why`.
3. A server that needs a database or a key that isn't available can't start: that is a `need`, not a failure. Say
   so; don't invent a key.
4. The page that shows the app: `web.url` is `http://localhost:{clientPort}`, and the start step passes `{clientPort}`
   to the dev server (for Expo, `expo start --port {clientPort}`). The app must run in development mode, or Inspect
   has nothing to read.
5. **How the page finds the server.** Doppelgänger shows the app's page from its own address, so an app that
   takes its server's address from the page's own address will ask the wrong place. Read how the client decides:
   - from an environment variable: set it in the start step's `env` (`EXPO_PUBLIC_API_URL: 'http://localhost:{serverPort}'`);
   - from a setting the person saves in the app (kept in the browser's storage): give it in `web.storage`, the
     key and the value the app itself would save, with `{serverPort}` in it. Doppelgänger puts it there before the
     app starts, only when nothing is saved yet. This is the same as the person typing the address into the app once.
6. Write in `problems` anything that breaks if a port changes (a CORS list that names `localhost:8081`, a hard-coded
   API address): the ports are Doppelgänger's to choose.
7. Anything you did not actually try is not `checked`. Write only what you saw work, with what you ran.
