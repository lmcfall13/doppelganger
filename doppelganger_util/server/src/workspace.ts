import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { extract, findNumberedTests, findRoutes, findTables, toJson } from '@doppelganger/extractor';
import type { DatabaseDump, Graph } from '@doppelganger/extractor/schema';
import type { AppInfo } from './builtApps';
import { readDatabase } from './database';
import { createFeatureStore } from './featureStore';
import { createFeatureService, type FeatureService } from './featureView';
import { createGraphService, type GraphService } from './graphService';
import { createTestRunner, type TestRunner } from './miniAppTests';
import { watchFolders } from './watch';

// Everything the Workstation reads about one app: its graph, its features, its
// tests and its database. Opening another app closes this one and builds a new
// one, and the page's feed (`createSwitchable`) follows whichever is open.

/** Where one app's code and Doppelgänger's files about it live. */
export interface AppLayout {
  /** The app's folder, relative to repoRoot. */
  root: string;
  /** Server packages under root that the graph is built from. Empty for an app with no server. */
  packages: string[];
  /** The client package under root. Empty when the client is the root itself. */
  client: string;
  /** Packages under root with numbered tests. */
  testPackages: string[];
  graphFile: string;
  featuresFile: string;
  /** Absolute. Null when the app has no database. */
  dbFile: string | null;
}

export interface Workspace {
  app: AppInfo;
  graph: GraphService;
  features: FeatureService;
  tests: TestRunner;
  database: () => DatabaseDump;
  close(): void;
}

/**
 * The to-do app keeps its graph and features in doppelganger_util/ (decisions 0013 and 0019).
 * An app built here keeps them in its own folder, under .doppelganger/, so they travel with it.
 */
export function layoutOf(app: AppInfo, repoRoot: string, example: AppLayout): AppLayout {
  if (app.kind === 'example') return example;
  const own = path.join(repoRoot, app.root, '.doppelganger');
  return {
    root: app.root,
    packages: [],
    client: '',
    testPackages: [],
    graphFile: path.join(own, 'graph.json'),
    featuresFile: path.join(own, 'features.json'),
    dbFile: null,
  };
}

export async function openWorkspace(app: AppInfo, layout: AppLayout, repoRoot: string, log: (message: string) => void = console.log): Promise<Workspace> {
  const appRoot = path.join(repoRoot, layout.root);
  mkdirSync(path.dirname(layout.graphFile), { recursive: true });
  mkdirSync(path.dirname(layout.featuresFile), { recursive: true });

  const graph = createGraphService({
    build: () => toJson(extract({ repoRoot, root: layout.root, packages: layout.packages })),
    outFile: layout.graphFile,
    log,
  });
  await graph.refresh();

  let parsed: { text: string; graph: Graph } | undefined;
  const currentGraph = (): Graph => {
    const text = graph.current();
    if (parsed?.text !== text) parsed = { text, graph: JSON.parse(text) as Graph };
    return parsed.graph;
  };

  const features = createFeatureService({
    interactions: () => findRoutes({ repoRoot, root: layout.root, client: layout.client, graph: currentGraph() }),
    context: () => ({ graph: currentGraph(), tables: findTables({ repoRoot, root: layout.root, packages: layout.packages, graph: currentGraph() }) }),
    store: createFeatureStore(layout.featuresFile),
    log,
  });

  const tests = createTestRunner({
    appRoot,
    vitest: path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
    list: () => findNumberedTests({ repoRoot, root: layout.root, packages: layout.testPackages }),
    graph: currentGraph,
  });

  const packageDirs = layout.packages.map((pkg) => path.join(appRoot, pkg));
  const clientDir = path.join(appRoot, layout.client);
  const stopGraph = watchFolders(packageDirs, () => void graph.refresh());
  const stopClient = watchFolders([clientDir], () => features.refresh());
  // A route only counts if a handler serves it, so a graph change can change them.
  const unsubscribe = graph.subscribe(() => features.refresh());
  log(`reading ${app.name}: watching ${[...packageDirs, clientDir].map((dir) => path.relative(repoRoot, dir) || '.').join(', ')}`);

  return {
    app,
    graph,
    features,
    tests,
    database: () => (layout.dbFile ? readDatabase(layout.dbFile) : { file: '', missing: true, tables: [] }),
    close() {
      stopGraph();
      stopClient();
      unsubscribe();
    },
  };
}

/**
 * The graph and features the page listens to, following whichever workspace is
 * open. Switching sends the new app's graph and features to every listener.
 */
export function createSwitchable(first: Workspace) {
  let current = first;
  const graphListeners = new Set<(json: string) => void>();
  const featureListeners = new Set<(json: string) => void>();
  let unhook = hook(first);

  function hook(ws: Workspace) {
    const offGraph = ws.graph.subscribe((json) => graphListeners.forEach((listener) => listener(json)));
    const offFeatures = ws.features.subscribe((json) => featureListeners.forEach((listener) => listener(json)));
    return () => {
      offGraph();
      offFeatures();
    };
  }

  const graph: GraphService = {
    current: () => current.graph.current(),
    refresh: () => current.graph.refresh(),
    subscribe(listener) {
      graphListeners.add(listener);
      return () => graphListeners.delete(listener);
    },
  };

  const features: FeatureService = {
    view: () => current.features.view(),
    current: () => current.features.current(),
    has: (key) => current.features.has(key),
    refresh: () => current.features.refresh(),
    update: (key, patch) => current.features.update(key, patch),
    subscribe(listener) {
      featureListeners.add(listener);
      return () => featureListeners.delete(listener);
    },
  };

  const tests: TestRunner = {
    list: () => current.tests.list(),
    run: (ids) => current.tests.run(ids),
  };

  return {
    graph,
    features,
    tests,
    database: () => current.database(),
    app: () => current.app,
    /** Make `next` the open workspace, close the old one, and tell every listener. */
    switchTo(next: Workspace) {
      if (next === current) return;
      unhook();
      current.close();
      current = next;
      unhook = hook(next);
      for (const listener of graphListeners) listener(next.graph.current());
      for (const listener of featureListeners) listener(next.features.current());
    },
  };
}
