import path from 'node:path';
import { appsDir, featuresFile, graphFile, miniApp, repoRoot, storeFile, target, templatesDir } from '@doppelganger/extractor';
import { claudeCli } from './agent';
import { createChatService } from './agent/chat';
import { createApi } from './api';
import { appRoutes } from './api/apps';
import { chatRoutes } from './api/chat';
import { pageRoutes } from './api/page';
import { createAppProxy } from './appProxy';
import { createAppRunner } from './appRunner';
import { createBuiltApps, type AppInfo } from './builtApps';
import { createHttpServer } from './http';
import { createPageChannel } from './pageChannel';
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
  // DG_STORE points at another database, such as a scratch one for a test run.
  storeFile: process.env.DG_STORE ? path.resolve(process.env.DG_STORE) : storeFile,
  dbFile: path.join(repoRoot, miniApp.root, miniApp.dbFile),
};

// The agent that writes a built app's screens from the Build tab: the Claude Code CLI with
// the person's own login. DG_AGENT=none turns it off.
const agent = process.env.DG_AGENT === 'none' ? undefined : claudeCli({ model: process.env.DG_AGENT_MODEL ?? 'sonnet' });
const builtApps = createBuiltApps({ repoRoot, appsDir, templateDir: path.join(templatesDir, 'expo-app'), example: exampleApp, agent });

// One-off messages and commands to the open Workstation pages.
const channel = createPageChannel();

// The agent panel: Claude Code in the open app's folder, with the skill and the MCP server.
const chatFor = (appRoot: string) =>
  createChatService({
    appRoot,
    pluginDir: path.join(repoRoot, 'doppelganger_util', 'server', 'agent-plugin'),
    mcpEntry: path.join(repoRoot, 'doppelganger_util', 'mcp', 'src', 'index.ts'),
    apiUrl: `http://127.0.0.1:${port}`,
    emit: (event) => channel.send('chat', event),
  });

// The Workstation reads whichever app is open: its graph, features and explanations, tests,
// database and chat. DG_APP=<slug> opens an app built in Doppelganger instead of the to-do app.
const first = builtApps.get(process.env.DG_APP ?? exampleApp.slug);
console.log(`reading ${first.name}'s graph and interactions...`);
const open = createSwitchable(await openWorkspace(first, layoutOf(first, repoRoot, exampleLayout), repoRoot, chatFor));
open.graph.subscribe(() => console.log(`${open.app().name}'s graph changed`));

const runner = createAppRunner({
  repoRoot,
  clientPort: miniApp.clientPort,
  example: { slug: exampleApp.slug, client: miniApp.client, serverPort: miniApp.serverPort, dbFile: miniApp.dbFile },
  // A built app's packages are installed in the apps folder before it first starts.
  beforeStart: (app) => (app.kind === 'built' ? builtApps.install(app.slug) : undefined),
  async onStart(app) {
    if (app.slug === open.app().slug) return;
    open.switchTo(await openWorkspace(app, layoutOf(app, repoRoot, exampleLayout), repoRoot, chatFor));
  },
});

const api = createApi({
  features: open.features,
  knowledge: open.knowledge,
  tests: open.tests,
  database: open.database,
  routes: [
    pageRoutes({ channel, features: open.features, graph: open.currentGraph, repoRoot }),
    chatRoutes(open.chat),
    ...(process.env.DG_NO_APP ? [] : [appRoutes({ built: builtApps, runner })]),
  ],
  pagePorts: [4001],
});

// The app is served from this port too, under /app/, so the page can look inside it.
const app = createAppProxy({ port: miniApp.clientPort });

// Local only: the page and the graph are for this machine.
createHttpServer(open.graph, webDir, {
  handle: api,
  streams: [
    { event: 'features', current: () => open.features.current(), subscribe: (listener) => open.features.subscribe(listener) },
    { event: 'explanations', current: () => open.knowledge.current(), subscribe: (listener) => open.knowledge.subscribe(listener) },
  ],
  messages: channel,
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
