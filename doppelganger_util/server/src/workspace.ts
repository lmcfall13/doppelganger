import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { extractWithFingerprints, findNumberedTests, findRoutes, findTables, toJson } from '@doppelganger/extractor';
import type { DatabaseDump, Graph } from '@doppelganger/extractor/schema';
import type { ChatService } from './agent/chat';
import type { AppInfo } from './builtApps';
import { readDatabase } from './database';
import { createFeatureService, type FeatureService } from './featureView';
import { createGraphService, type GraphService } from './graphService';
import { createKnowledgeService, type KnowledgeService } from './knowledge/service';
import { createTestRunner, type TestRunner } from './miniAppTests';
import { openDatabase } from './store/db';
import { createSqliteFeatureStore, seedFeatures } from './store/features';
import { watchFolders } from './watch';

// Everything the Workstation reads about one app: its graph, its features and their
// explanations, its tests, its database and the agent panel's chat. Opening another app
// closes this one and builds a new one, and `createSwitchable` makes the page, the API and
// the MCP tools follow whichever is open.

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
  /** The seed an empty store is filled from (decision 0024). */
  featuresFile: string;
  /** Doppelgänger's own SQLite database for this app: features, explanations, proposals. */
  storeFile: string;
  /** The app's own database, absolute. Null when the app has no database. */
  dbFile: string | null;
}

export interface Workspace {
  app: AppInfo;
  graph: GraphService;
  currentGraph: () => Graph;
  features: FeatureService;
  knowledge: KnowledgeService;
  tests: TestRunner;
  database: () => DatabaseDump;
  chat: ChatService;
  close(): void;
}

/**
 * The to-do app keeps its graph in doppelganger_util/ and its store where DG_STORE or
 * the default says (decisions 0013 and 0024). An app built here keeps them in its own
 * folder, under .doppelganger/, so they travel with it.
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
    storeFile: path.join(own, 'doppelganger.sqlite'),
    dbFile: null,
  };
}

export async function openWorkspace(
  app: AppInfo,
  layout: AppLayout,
  repoRoot: string,
  chatFor: (appRoot: string) => ChatService,
  log: (message: string) => void = console.log,
): Promise<Workspace> {
  const appRoot = path.join(repoRoot, layout.root);
  mkdirSync(path.dirname(layout.graphFile), { recursive: true });
  mkdirSync(path.dirname(layout.storeFile), { recursive: true });

  // Fingerprints of each function's code, from the latest extraction. Kept in memory only.
  let fingerprints: Record<string, string> = {};
  const graph = createGraphService({
    build: () => {
      const extraction = extractWithFingerprints({ repoRoot, root: layout.root, packages: layout.packages });
      fingerprints = extraction.fingerprints;
      return toJson(extraction.graph);
    },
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

  const db = openDatabase(layout.storeFile);
  const seeded = seedFeatures(db, layout.featuresFile);
  if (seeded) log(`filled ${path.relative(repoRoot, layout.storeFile)} with ${seeded} features from ${path.relative(repoRoot, layout.featuresFile)}`);

  const features = createFeatureService({
    interactions: () => findRoutes({ repoRoot, root: layout.root, client: layout.client, graph: currentGraph() }),
    context: () => ({ graph: currentGraph(), tables: findTables({ repoRoot, root: layout.root, packages: layout.packages, graph: currentGraph() }) }),
    store: createSqliteFeatureStore(db),
    log,
  });
  // A route only counts if a handler serves it, so a graph change can change them.
  const unsubscribe = graph.subscribe(() => features.refresh());

  // Explanations follow the code: after any change, the rules in knowledge/reconcile.ts run
  // again. An edit can change a fingerprint without changing graph.json, so they run after
  // every extraction, not only when the graph text changes.
  const knowledge = createKnowledgeService({ db, graph: currentGraph, fingerprints: () => fingerprints, features });

  const tests = createTestRunner({
    appRoot,
    vitest: path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
    list: () => findNumberedTests({ repoRoot, root: layout.root, packages: layout.testPackages }),
    graph: currentGraph,
  });

  const packageDirs = layout.packages.map((pkg) => path.join(appRoot, pkg));
  const clientDir = path.join(appRoot, layout.client);
  const stopGraph = watchFolders(packageDirs, () => void graph.refresh().then(() => knowledge.reconcile()));
  const stopClient = watchFolders([clientDir], () => {
    features.refresh();
    knowledge.reconcile();
  });
  log(`reading ${app.name}: watching ${[...packageDirs, clientDir].map((dir) => path.relative(repoRoot, dir) || '.').join(', ')}`);

  const chat = chatFor(appRoot);
  return {
    app,
    graph,
    currentGraph,
    features,
    knowledge,
    tests,
    database: () => (layout.dbFile ? readDatabase(layout.dbFile) : { file: '', missing: true, tables: [] }),
    chat,
    close() {
      stopGraph();
      stopClient();
      unsubscribe();
      void chat.stop().catch(() => undefined);
      db.close();
    },
  };
}

/** Something whose changes the page listens to: graph, features, explanations. */
interface Stream {
  current(): string;
  subscribe(listener: (json: string) => void): () => void;
}

/**
 * The services the page, the API and the MCP tools use, following whichever workspace is
 * open. Each call goes to the open one. Switching sends the new app's graph, features and
 * explanations to every listener.
 */
export function createSwitchable(first: Workspace) {
  let current = first;
  const streams = {
    graph: (ws: Workspace): Stream => ws.graph,
    features: (ws: Workspace): Stream => ws.features,
    knowledge: (ws: Workspace): Stream => ws.knowledge,
  };
  type Name = keyof typeof streams;
  const listeners: Record<Name, Set<(json: string) => void>> = { graph: new Set(), features: new Set(), knowledge: new Set() };

  function hook(ws: Workspace) {
    const offs = (Object.keys(streams) as Name[]).map((name) => streams[name](ws).subscribe((json) => listeners[name].forEach((listener) => listener(json))));
    return () => offs.forEach((off) => off());
  }
  let unhook = hook(first);

  /** Calls go to the open workspace's service; `subscribe` listens across switches. */
  function follow<T extends object>(pick: (ws: Workspace) => T, stream?: Name): T {
    return new Proxy({} as T, {
      get(_, key) {
        if (key === 'subscribe' && stream) {
          return (listener: (json: string) => void) => {
            listeners[stream].add(listener);
            return () => listeners[stream].delete(listener);
          };
        }
        const service = pick(current);
        const value = (service as Record<string | symbol, unknown>)[key];
        return typeof value === 'function' ? value.bind(service) : value;
      },
    });
  }

  return {
    graph: follow((ws) => ws.graph, 'graph'),
    features: follow((ws) => ws.features, 'features'),
    knowledge: follow((ws) => ws.knowledge, 'knowledge'),
    tests: follow((ws) => ws.tests),
    chat: follow((ws) => ws.chat),
    currentGraph: () => current.currentGraph(),
    database: () => current.database(),
    app: () => current.app,
    /** Make `next` the open workspace, close the old one, and tell every listener. */
    switchTo(next: Workspace) {
      if (next === current) return;
      unhook();
      current.close();
      current = next;
      unhook = hook(next);
      for (const name of Object.keys(streams) as Name[]) for (const listener of listeners[name]) listener(streams[name](next).current());
    },
  };
}
