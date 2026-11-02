import path from 'node:path';
import {
  extract,
  extractInteractions,
  featuresFile,
  findNumberedTests,
  graphFile,
  miniApp,
  repoRoot,
  target,
  toJson,
} from '@doppelganger/extractor';
import type { Graph } from '@doppelganger/extractor/schema';
import { createApi } from './api';
import { readDatabase } from './database';
import { createFeatureStore } from './featureStore';
import { createFeatureService } from './featureView';
import { createGraphService } from './graphService';
import { createHttpServer } from './http';
import { startMiniApp } from './miniApp';
import { createTestRunner } from './miniAppTests';
import { createRequestProxy } from './proxy';
import { watchFolders } from './watch';

const port = Number(process.env.PORT ?? 4000);
const webDir = path.join(repoRoot, 'doppelganger_util', 'web', 'dist');
const packageDirs = target.packages.map((pkg) => path.join(repoRoot, target.root, pkg));
const appRoot = path.join(repoRoot, miniApp.root);
const clientDir = path.join(appRoot, miniApp.client);

const service = createGraphService({
  build: () => toJson(extract({ repoRoot, ...target })),
  outFile: graphFile,
});
service.subscribe(() => console.log(`graph changed, rewrote ${path.relative(repoRoot, graphFile)}`));

console.log('extracting the graph...');
await service.refresh();
watchFolders(packageDirs, () => void service.refresh());

let parsed: { text: string; graph: Graph } | undefined;
function currentGraph(): Graph {
  const text = service.current();
  if (parsed?.text !== text) parsed = { text, graph: JSON.parse(text) as Graph };
  return parsed.graph;
}

console.log("reading the app's interactions...");
const features = createFeatureService({
  interactions: () => extractInteractions({ repoRoot, root: miniApp.root, client: miniApp.client }),
  store: createFeatureStore(featuresFile),
});
watchFolders([clientDir], () => features.refresh());

const tests = createTestRunner({
  appRoot,
  vitest: path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
  list: () => findNumberedTests({ repoRoot, root: miniApp.root, packages: miniApp.testPackages }),
});

const proxy = createRequestProxy({ port: miniApp.serverPort, graph: currentGraph });
const api = createApi({
  features,
  graph: currentGraph,
  tests,
  database: () => readDatabase(path.join(appRoot, miniApp.dbFile)),
  requests: proxy,
  pagePorts: [4001],
});

// Local only: the page and the graph are for this machine.
createHttpServer(service, webDir, {
  handle: (req, res, pathname) => proxy.handle(req, res, pathname) || api(req, res, pathname),
  features,
}).listen(port, '127.0.0.1', () => {
  console.log(`Doppelganger on http://localhost:${port}`);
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
    apiUrl: `http://localhost:${port}/app-api`,
  });
}
