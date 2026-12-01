// Run: how to install and start the to-do app.
// It has its own install, in this folder. The server reads PORT, and the phone app reaches it
// through EXPO_PUBLIC_API_URL; Doppelgänger fills in the ports. It needs no keys.
const kit = await import(process.env.DG_KIT);

await kit.main(() => ({
  install: [{ cwd: '.', argv: ['npm', 'install', '--no-audit', '--no-fund'] }],
  start: [
    { name: 'server', cwd: 'server', argv: ['npx', 'tsx', 'watch', 'src/index.ts'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } },
    {
      name: 'mobile',
      cwd: 'mobile',
      argv: ['npx', 'expo', 'start', '--port', '{clientPort}', '--offline'],
      env: { BROWSER: 'none', EXPO_PUBLIC_API_URL: 'http://localhost:{serverPort}' },
      ready: { port: '{clientPort}' },
    },
  ],
  web: { url: 'http://localhost:{clientPort}' },
  needs: [],
}));
