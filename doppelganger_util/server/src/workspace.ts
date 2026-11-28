import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { extractWithFingerprints, findNumberedTests, findRoutes, findTables, PROJECT_LAYOUT, projectPaths, toJson } from '@doppelganger/extractor';
import type { DatabaseDump, Graph } from '@doppelganger/extractor/schema';
import { createAgentRecords, type AgentRecords } from './agent/agentRecords';
import type { ChatService } from './agent/chat';
import type { AgentRole } from './agent/roles';
import { readDatabase } from './database';
import { createFeatureService, type FeatureService } from './featureView';
import { createGraphService, type GraphService } from './graphService';
import { createKnowledgeService, type KnowledgeService } from './knowledge/service';
import { createTestRunner, type TestRunner } from './miniAppTests';
import type { ProjectInfo } from './projects';
import { createScreenService, type ScreenService } from './screens';
import type { Database } from './store/db';
import { createSqliteFeatureStore, seedFeatures } from './store/features';
import { watchFolders } from './watch';

// Everything Doppelgänger reads about one project: its graph, its features and their
// explanations, its Build screens (its rows in Doppelgänger's one database), its tests, its
// own database and the agent panel's chat. Opening another project closes this one and
// builds a new one, and `createSwitchable` makes the page, the API and the MCP tools follow
// whichever is open. Every project has the same layout (PROJECT_LAYOUT).

export interface Workspace {
  project: ProjectInfo;
  graph: GraphService;
  currentGraph: () => Graph;
  features: FeatureService;
  knowledge: KnowledgeService;
  screens: ScreenService;
  tests: TestRunner;
  database: () => DatabaseDump;
  /** The Build agent's chat, the Workstation's. */
  chat: ChatService;
  /** Each agent's chat (vault/Decisions/0040). */
  chats: Record<AgentRole, ChatService>;
  close(): void;
}

/** Makes the three agents' chats for a project's folder, remembering which conversations are whose. */
export type ChatsFor = (projectRoot: string, records: AgentRecords) => Record<AgentRole, ChatService>;

export async function openWorkspace(
  project: ProjectInfo,
  repoRoot: string,
  chatsFor: ChatsFor,
  /** Doppelgänger's one database, shared by every project and left open across switches. */
  db: Database,
  log: (message: string) => void = console.log,
): Promise<Workspace> {
  const { root, graphFile, featuresFile } = projectPaths(project.slug);
  const layout = PROJECT_LAYOUT;
  const projectDir = path.join(repoRoot, root);
  mkdirSync(path.dirname(graphFile), { recursive: true });

  // Fingerprints of each function's code, from the latest extraction. Kept in memory only.
  let fingerprints: Record<string, string> = {};
  const graph = createGraphService({
    build: () => {
      const extraction = extractWithFingerprints({ repoRoot, root, packages: layout.packages });
      fingerprints = extraction.fingerprints;
      return toJson(extraction.graph);
    },
    outFile: graphFile,
    log,
  });
  await graph.refresh();

  let parsed: { text: string; graph: Graph } | undefined;
  const currentGraph = (): Graph => {
    const text = graph.current();
    if (parsed?.text !== text) parsed = { text, graph: JSON.parse(text) as Graph };
    return parsed.graph;
  };

  const seeded = seedFeatures(db, project.slug, featuresFile);
  if (seeded) log(`filled ${project.name}'s features from ${path.relative(repoRoot, featuresFile)}: ${seeded}`);

  const features = createFeatureService({
    interactions: () => findRoutes({ repoRoot, root, client: layout.client, graph: currentGraph() }),
    context: () => ({ graph: currentGraph(), tables: findTables({ repoRoot, root, packages: layout.packages, graph: currentGraph() }) }),
    store: createSqliteFeatureStore(db, project.slug),
    log,
  });
  // A route only counts if a handler serves it, so a graph change can change them.
  const unsubscribe = graph.subscribe(() => features.refresh());

  // Explanations follow the code: after any change, the rules in knowledge/reconcile.ts run
  // again. An edit can change a fingerprint without changing graph.json, so they run after
  // every extraction, not only when the graph text changes.
  const knowledge = createKnowledgeService({ db, project: project.slug, graph: currentGraph, fingerprints: () => fingerprints, features });

  const records = createAgentRecords(db, project.slug);

  // Build's screens: proposed ones from the database, built ones from the navigator. A design
  // brief's contract compares the app's fake routes with the graph's handlers.
  const screens = createScreenService({
    db,
    project: project.slug,
    projectDir,
    handlers: () => Object.values(currentGraph().nodes).flatMap((node) => (node.entry ? [node.entry] : [])),
    designEdits: (since) => records.editsSince('design', since),
  });
  // A new server route can close an open route in a brief's contract.
  const unsubscribeRoutes = graph.subscribe(() => screens.refresh());

  const tests = createTestRunner({
    appRoot: projectDir,
    vitest: path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
    list: () => findNumberedTests({ repoRoot, root, packages: layout.testPackages }),
    graph: currentGraph,
  });

  const packageDirs = layout.packages.map((pkg) => path.join(projectDir, pkg)).filter((dir) => existsSync(dir));
  // Tests can also live in a package the graph isn't built from (shared/), so it is watched too.
  const testOnlyDirs = layout.testPackages.map((pkg) => path.join(projectDir, pkg)).filter((dir) => existsSync(dir) && !packageDirs.includes(dir));
  const clientDir = path.join(projectDir, layout.client);
  const stopGraph = watchFolders(packageDirs, () => {
    tests.refresh();
    void graph.refresh().then(() => knowledge.reconcile());
  });
  const stopTests = watchFolders(testOnlyDirs, () => tests.refresh());
  const stopClient = watchFolders([clientDir], () => {
    features.refresh();
    knowledge.reconcile();
    screens.reconcile();
  });
  log(`reading ${project.name}: watching ${[...packageDirs, ...testOnlyDirs, clientDir].map((dir) => path.relative(repoRoot, dir) || '.').join(', ')}`);

  const chats = chatsFor(projectDir, records);
  const chat = chats.build;
  return {
    project,
    graph,
    currentGraph,
    features,
    knowledge,
    screens,
    tests,
    database: () => {
      const file = serverDatabase(path.join(projectDir, layout.packages[0]));
      return file ? readDatabase(file) : { file: `${root}/${layout.packages[0]}/*.sqlite`, missing: true, tables: [] };
    },
    chat,
    chats,
    close() {
      stopGraph();
      stopTests();
      stopClient();
      unsubscribe();
      unsubscribeRoutes();
      for (const each of Object.values(chats)) void each.stop().catch(() => undefined);
    },
  };
}

/**
 * The project's own database: the .sqlite file its server keeps in its folder, such as the
 * to-do app's server/todo.sqlite. The most recently changed one when there are several.
 */
export function serverDatabase(serverDir: string): string | null {
  if (!existsSync(serverDir)) return null;
  const files = readdirSync(serverDir)
    .filter((name) => name.endsWith('.sqlite'))
    .map((name) => path.join(serverDir, name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return files[0] ?? null;
}

/** Something whose changes the page listens to: graph, features, explanations, screens, tests. */
interface Stream {
  current(): string;
  subscribe(listener: (json: string) => void): () => void;
}

/**
 * The services the page, the API and the MCP tools use, following whichever workspace is
 * open. Each call goes to the open one. Switching sends the new project's graph, features,
 * explanations, screens and tests to every listener.
 */
export function createSwitchable(first: Workspace) {
  let current = first;
  const streams = {
    graph: (ws: Workspace): Stream => ws.graph,
    features: (ws: Workspace): Stream => ws.features,
    knowledge: (ws: Workspace): Stream => ws.knowledge,
    screens: (ws: Workspace): Stream => ws.screens,
    tests: (ws: Workspace): Stream => ws.tests,
  };
  type Name = keyof typeof streams;
  const listeners: Record<Name, Set<(json: string) => void>> = { graph: new Set(), features: new Set(), knowledge: new Set(), screens: new Set(), tests: new Set() };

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
    screens: follow((ws) => ws.screens, 'screens'),
    tests: follow((ws) => ws.tests, 'tests'),
    chat: follow((ws) => ws.chat),
    chats: {
      design: follow((ws) => ws.chats.design),
      build: follow((ws) => ws.chats.build),
      test: follow((ws) => ws.chats.test),
    },
    currentGraph: () => current.currentGraph(),
    database: () => current.database(),
    project: () => current.project,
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

export type Open = ReturnType<typeof createSwitchable>;
