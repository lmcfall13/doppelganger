import path from 'node:path';
import {
  extractWithFingerprints,
  featuresFile,
  findNumberedTests,
  findRoutes,
  findTables,
  graphFile,
  miniApp,
  repoRoot,
  storeFile,
  target,
  toJson,
} from '@doppelganger/extractor';
import type { Graph } from '@doppelganger/extractor/schema';
import { createChatService } from './agent/chat';
import { createApi } from './api';
import { chatRoutes } from './api/chat';
import { pageRoutes } from './api/page';
import { createAppProxy } from './appProxy';
import { readDatabase } from './database';
import { createFeatureService } from './featureView';
import { createGraphService } from './graphService';
import { createKnowledgeService } from './knowledge/service';
import { createHttpServer } from './http';
import { startMiniApp } from './miniApp';
import { createTestRunner } from './miniAppTests';
import { createPageChannel } from './pageChannel';
import { openDatabase } from './store/db';
import { createSqliteFeatureStore, seedFeatures } from './store/features';
import { watchFolders } from './watch';

const port = Number(process.env.PORT ?? 4000);
const webDir = path.join(repoRoot, 'doppelganger_util', 'web', 'dist');
const packageDirs = target.packages.map((pkg) => path.join(repoRoot, target.root, pkg));
const appRoot = path.join(repoRoot, miniApp.root);
const clientDir = path.join(appRoot, miniApp.client);

// Fingerprints of each function's code, from the latest extraction. Kept in memory only.
let fingerprints: Record<string, string> = {};
const service = createGraphService({
  build: () => {
    const extraction = extractWithFingerprints({ repoRoot, ...target });
    fingerprints = extraction.fingerprints;
    return toJson(extraction.graph);
  },
  outFile: graphFile,
});
service.subscribe(() => console.log(`graph changed, rewrote ${path.relative(repoRoot, graphFile)}`));

console.log('extracting the graph...');
await service.refresh();

let parsed: { text: string; graph: Graph } | undefined;
function currentGraph(): Graph {
  const text = service.current();
  if (parsed?.text !== text) parsed = { text, graph: JSON.parse(text) as Graph };
  return parsed.graph;
}

// DG_STORE points at another database, such as a scratch one for a test run.
const dbFile = process.env.DG_STORE ? path.resolve(process.env.DG_STORE) : storeFile;
const db = openDatabase(dbFile);
const seeded = seedFeatures(db, featuresFile);
if (seeded) console.log(`filled ${path.relative(repoRoot, dbFile)} with ${seeded} features from ${path.relative(repoRoot, featuresFile)}`);

console.log("reading the app's interactions and their routes...");
const features = createFeatureService({
  interactions: () => findRoutes({ repoRoot, root: miniApp.root, client: miniApp.client, graph: currentGraph() }),
  context: () => ({ graph: currentGraph(), tables: findTables({ repoRoot, root: target.root, packages: target.packages, graph: currentGraph() }) }),
  store: createSqliteFeatureStore(db),
});
// A route only counts if a handler serves it, so a graph change can change them.
service.subscribe(() => features.refresh());

// Explanations follow the code: after any change, the rules in knowledge/reconcile.ts run
// again. An edit can change a fingerprint without changing graph.json, so they run after
// every extraction, not only when the graph text changes.
const knowledge = createKnowledgeService({ db, graph: currentGraph, fingerprints: () => fingerprints, features });
watchFolders(packageDirs, () => void service.refresh().then(() => knowledge.reconcile()));
watchFolders([clientDir], () => {
  features.refresh();
  knowledge.reconcile();
});

const tests = createTestRunner({
  appRoot,
  vitest: path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
  list: () => findNumberedTests({ repoRoot, root: miniApp.root, packages: miniApp.testPackages }),
  graph: currentGraph,
});

// One-off messages and commands to the open Workstation pages.
const channel = createPageChannel();

// The agent panel: Claude Code in the app's folder, with the skill and the MCP server.
const chat = createChatService({
  appRoot,
  pluginDir: path.join(repoRoot, 'doppelganger_util', 'server', 'agent-plugin'),
  mcpEntry: path.join(repoRoot, 'doppelganger_util', 'mcp', 'src', 'index.ts'),
  apiUrl: `http://127.0.0.1:${port}`,
  emit: (event) => channel.send('chat', event),
});

const api = createApi({
  features,
  knowledge,
  tests,
  database: () => readDatabase(path.join(appRoot, miniApp.dbFile)),
  routes: [pageRoutes({ channel, features, graph: currentGraph, repoRoot }), chatRoutes(chat)],
  pagePorts: [4001],
});

// The app is served from this port too, under /app/, so the page can look inside it.
const app = createAppProxy({ port: miniApp.clientPort });

// Local only: the page and the graph are for this machine.
createHttpServer(service, webDir, {
  handle: api,
  streams: [
    { event: 'features', current: features.current, subscribe: features.subscribe },
    { event: 'explanations', current: knowledge.current, subscribe: knowledge.subscribe },
  ],
  messages: channel,
  fallback: app.handle,
  upgrade: app.upgrade,
}).listen(port, '127.0.0.1', () => {
  console.log(`Doppelganger on http://localhost:${port}, with the app at http://localhost:${port}/app/`);
  console.log(`watching ${[...packageDirs, clientDir].map((dir) => path.relative(repoRoot, dir)).join(', ')}`);
});

if (process.env.DG_NO_APP) {
  console.log('DG_NO_APP is set, so the mini-app was not started');
} else {
  await startMiniApp({
    repoRoot,
    root: miniApp.root,
    client: miniApp.client,
    serverPort: miniApp.serverPort,
    clientPort: miniApp.clientPort,
    dbFile: miniApp.dbFile,
  });
}
