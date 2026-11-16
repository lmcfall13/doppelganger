import path from 'node:path';
import { appsRoot, featuresFile, graphFile, miniApp, repoRoot, target, templatesDir } from '@doppelganger/extractor';
import { claudeCli } from './agent';
import { createApi } from './api';
import { createAppProxy } from './appProxy';
import { createAppRunner } from './appRunner';
import { createBuiltApps, type AppInfo } from './builtApps';
import { createHttpServer } from './http';
import { createSwitchable, layoutOf, openWorkspace, type AppLayout } from './workspace';

const port = Number(process.env.PORT ?? 4000);
const webDir = path.join(repoRoot, 'doppelganger_util', 'web', 'dist');

// Apps built in Doppelganger sit beside the to-do app, and one app runs at a time.
const exampleApp: AppInfo = { slug: 'todo-app', name: 'To-do app', description: 'The toy app the graph is built from', root: miniApp.root, kind: 'example' };
const exampleLayout: AppLayout = {
  root: target.root,
  packages: target.packages,
  client: miniApp.client,
  testPackages: miniApp.testPackages,
  graphFile,
  featuresFile,
  dbFile: path.join(repoRoot, miniApp.root, miniApp.dbFile),
};

// The agent that writes screens: the Claude Code CLI with the person's own login. DG_AGENT=none turns it off.
const agent = process.env.DG_AGENT === 'none' ? undefined : claudeCli({ model: process.env.DG_AGENT_MODEL ?? 'sonnet' });
const builtApps = createBuiltApps({ repoRoot, appsRoot, templateDir: path.join(templatesDir, 'expo-app'), example: exampleApp, agent });

// The Workstation reads whichever app is open: its graph, features, tests and database.
// DG_APP=<slug> opens an app built in Doppelganger instead of the to-do app.
const first = builtApps.get(process.env.DG_APP ?? exampleApp.slug);
console.log(`reading ${first.name}'s graph and interactions...`);
const open = createSwitchable(await openWorkspace(first, layoutOf(first, repoRoot, exampleLayout), repoRoot));
open.graph.subscribe(() => console.log(`${open.app().name}'s graph changed`));

const runner = createAppRunner({
  repoRoot,
  clientPort: miniApp.clientPort,
  example: { slug: exampleApp.slug, client: miniApp.client, serverPort: miniApp.serverPort, dbFile: miniApp.dbFile },
  async onStart(app) {
    if (app.slug === open.app().slug) return;
    open.switchTo(await openWorkspace(app, layoutOf(app, repoRoot, exampleLayout), repoRoot));
  },
});

const api = createApi({
  features: open.features,
  tests: open.tests,
  database: open.database,
  apps: process.env.DG_NO_APP ? undefined : { built: builtApps, runner },
  pagePorts: [4001],
});

// The app is served from this port too, under /app/, so the page can look inside it.
const app = createAppProxy({ port: miniApp.clientPort });

// Local only: the page and the graph are for this machine.
createHttpServer(open.graph, webDir, {
  handle: api,
  features: open.features,
  fallback: app.handle,
  upgrade: app.upgrade,
}).listen(port, '127.0.0.1', () => {
  console.log(`Doppelganger on http://localhost:${port}, with the app at http://localhost:${port}/app/`);
});

if (process.env.DG_NO_APP) {
  console.log('DG_NO_APP is set, so the mini-app was not started');
} else {
  await runner.open(first, true);
}
