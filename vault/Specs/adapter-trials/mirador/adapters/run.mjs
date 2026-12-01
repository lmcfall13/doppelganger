// Run: how to install and start the app.
// - One install at the top: the project is npm workspaces (app, server, shared).
// - The server (server/src/index.ts) listens on PORT and keeps its database in server/data/.
// - The phone app is Expo (app/). In a browser it takes the server's address from a setting the
//   person saves in it (app/src/store/session.ts, saved under `mirador-sesion`), so the page
//   starts with that setting pointing at the server Doppelgänger started.
// - It needs no keys: JWT_SECRET is optional (the server makes its own and keeps it in server/data/).
const kit = await import(process.env.DG_KIT);
await kit.main(() => ({
  install: [{ cwd: '.', argv: ['npm', 'install', '--no-audit', '--no-fund'] }],
  start: [
    { name: 'server', cwd: 'server', argv: ['npx', 'tsx', 'watch', 'src/index.ts'], env: { PORT: '{serverPort}' }, ready: { url: 'http://localhost:{serverPort}/health' } },
    {
      name: 'app',
      cwd: 'app',
      argv: ['npx', 'expo', 'start', '--port', '{clientPort}', '--offline'],
      env: { BROWSER: 'none', EXPO_PUBLIC_SERVER_URL: 'http://localhost:{serverPort}' },
      ready: { port: '{clientPort}' },
    },
  ],
  web: {
    url: 'http://localhost:{clientPort}',
    storage: { 'mirador-sesion': JSON.stringify({ state: { serverUrl: 'http://localhost:{serverPort}', user: null }, version: 0 }) },
  },
  needs: [{ name: 'JWT_SECRET', why: 'signs the login tokens; without it the server makes one and keeps it in server/data/', where: 'server/src/lib/auth.ts', fallback: true }],
}));
