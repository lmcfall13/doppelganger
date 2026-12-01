import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { toJson } from '@doppelganger/extractor';
import type { DatabaseDump, Graph } from '@doppelganger/extractor/schema';
import { createAgentRecords, type AgentRecords } from './agent/agentRecords';
import type { ChatService } from './agent/chat';
import type { AgentRole } from './agent/roles';
import { createFeatureService, type FeatureService } from './featureView';
import { createGraphService, type GraphService } from './graphService';
import { createKnowledgeService, type KnowledgeService } from './knowledge/service';
import { createTestRunner, type TestRunner } from './miniAppTests';
import type { ProjectInfo } from './projects';
import type { AdapterResult, AdapterType } from '@doppelganger/adapters';
import type { AdapterFacts } from './importReport';
import { createProjectAdapters, ensureManifest, type AdapterStatus } from './projectAdapters';
import { createScreenService, type ScreenService } from './screens';
import type { Database } from './store/db';
import { createSqliteFeatureStore, seedFeatures } from './store/features';
import { watchFolders } from './watch';

// Everything Doppelgänger reads about one project: its graph, its features and their
// explanations, its Build screens (its rows in Doppelgänger's one database), its tests, its
// own database and the agent panel's chat. Opening another project closes this one and
// builds a new one, and `createSwitchable` makes the page, the API and the MCP tools follow
// whichever is open. Doppelgänger reads a project's code only through its adapters
// (vault/Decisions/0041), listed in its .doppelganger/adapters.json.

export interface Workspace {
  project: ProjectInfo;
  graph: GraphService;
  currentGraph: () => Graph;
  /** For each function, the tables it uses and the ones it changes (null when the Table use adapter doesn't say). */
  tableUse: () => { tables: Record<string, string[]>; writes: Record<string, string[]> | null };
  features: FeatureService;
  knowledge: KnowledgeService;
  screens: ScreenService;
  tests: TestRunner;
  /** Each of the project's adapters, and whether it is working. */
  adapters: () => AdapterStatus[];
  /** The last good output of the adapters the accuracy table compares with the code. */
  adapterOutputs: () => AdapterFacts;
  /** Runs one adapter now. `args` go to it as command-line arguments. */
  runAdapter: (type: AdapterType, args: string[]) => Promise<AdapterResult>;
  /** Reads the project again through its adapters, and everything that follows from them. */
  reload: () => Promise<void>;
  database: () => DatabaseDump | Promise<DatabaseDump>;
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
  const root = project.root;
  const projectDir = path.join(repoRoot, root);
  // Doppelgänger's own files for the project, in the repo this workspace was opened on.
  const graphFile = path.join(projectDir, '.doppelganger', 'graph.json');
  const featuresFile = path.join(projectDir, '.doppelganger', 'features.json');
  mkdirSync(path.dirname(graphFile), { recursive: true });

  ensureManifest(projectDir, log);
  const adapters = createProjectAdapters({ projectDir, log });
  // Every adapter runs once up front, so the services below can read their output without waiting.
  await adapters.refresh();

  // Fingerprints of each function's code, from the latest graph. Kept in memory only.
  let fingerprints: Record<string, string> = {};
  const graph = createGraphService({
    build: async () => {
      try {
        const output = await adapters.graph();
        fingerprints = output.fingerprints;
        return toJson(output.graph);
      } catch (error) {
        // Keep the last graph if there is one. A project with none yet (its Graph adapter isn't written, or is unavailable)
        // gets an empty one, so the page is never sent an empty message, which it can't read as a graph.
        if (graph.current() !== '') throw error;
        log(`${project.name} has no graph yet: ${error instanceof Error ? error.message : error}`);
        return toJson({ root, packages: [], nodes: {}, calls: {}, next: {}, unresolved: {} });
      }
    },
    outFile: graphFile,
    log,
  });
  await graph.refresh();

  let parsed: { text: string; graph: Graph } | undefined;
  const currentGraph = (): Graph => {
    const text = graph.current();
    // With no graph yet (its adapter is unavailable, or failed on the first run) the graph is empty.
    if (text === '') return { root, packages: [], nodes: {}, calls: {}, next: {}, unresolved: {} };
    if (parsed?.text !== text) parsed = { text, graph: JSON.parse(text) as Graph };
    return parsed.graph;
  };

  const seeded = seedFeatures(db, project.slug, featuresFile);
  if (seeded) log(`filled ${project.name}'s features from ${path.relative(repoRoot, featuresFile)}: ${seeded}`);

  const features = createFeatureService({
    interactions: () => adapters.interactions(),
    context: () => ({ graph: currentGraph(), tables: adapters.tables() }),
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

  // Build's screens: proposed ones from the database, built ones from the screens adapter. A design
  // brief's contract compares the app's fake routes with the graph's handlers.
  const screens = createScreenService({
    db,
    project: project.slug,
    projectDir,
    read: () => adapters.screens(),
    handlers: () => Object.values(currentGraph().nodes).flatMap((node) => (node.entry ? [node.entry] : [])),
    designEdits: (since) => records.editsSince('design', since),
  });
  // A new server route can close an open route in a brief's contract.
  const unsubscribeRoutes = graph.subscribe(() => screens.refresh());

  const tests = createTestRunner({
    appRoot: projectDir,
    results: (ids) => adapters.testResults(ids),
    list: () => adapters.tests(),
    graph: currentGraph,
  });

  // Watch whatever the adapters say they read. When it changes, they run again (those whose
  // files did not change answer from memory), and everything that follows from them is read again.
  let reloading: Promise<void> | undefined;
  let again = false;
  const reload = (): Promise<void> => {
    if (reloading) {
      again = true;
      return reloading;
    }
    reloading = (async () => {
      do {
        again = false;
        await adapters.refresh();
        tests.refresh();
        await graph.refresh();
        features.refresh();
        knowledge.reconcile();
        screens.reconcile();
      } while (again);
    })()
      .catch((error) => log(`could not read ${project.name} again: ${error instanceof Error ? error.message : error}`))
      .finally(() => {
        reloading = undefined;
      });
    return reloading;
  };
  const watched = adapters.watchFolders();
  // The graph file and Doppelgänger's other files are written under .doppelganger/, so changes there are not changes to the project.
  const stopWatching = watchFolders(watched, () => void reload(), 200, (name) => !/(^|[\\/])(\.doppelganger|\.git)([\\/]|$)|\.sqlite/.test(name));
  log(`reading ${project.name}: watching ${watched.map((dir) => path.relative(repoRoot, dir) || '.').join(', ') || 'nothing'}`);

  const readRows = rowsReader();
  const chats = chatsFor(projectDir, records);
  const chat = chats.build;
  return {
    project,
    graph,
    currentGraph,
    tableUse: () => ({ tables: adapters.tables(), writes: adapters.tableWrites() }),
    features,
    knowledge,
    screens,
    tests,
    adapters: () => adapters.statuses(),
    adapterOutputs: () => ({
      needs: adapters.hub.output('run')?.needs,
      routes: adapters.hub.output('routes')?.routes.length,
      tests: ((tests) => (tests ? tests.tests.tests.length + tests.tests.unnumbered.length : undefined))(adapters.hub.output('tests')),
      actions: adapters.hub.output('interactions')?.interactions.length,
      tables: adapters.hub.output('database-schema')?.tables.length,
      statuses: adapters.statuses(),
    }),
    runAdapter: (type, args) => adapters.hub.run(type, args),
    reload,
    database: () => {
      // Every project's database is read through its two Database adapters, the to-do app's included.
      const schema = adapters.hub.output('database-schema');
      if (schema) {
        return readRows(
          schema.tables,
          (table) => adapters.hub.run('database-rows', ['--table', table, '--limit', '200', '--offset', '0']),
          (tables) => adapters.hub.run('database-rows', ['--tables', tables.join(','), '--limit', '200']),
        );
      }
      const why = adapters.statuses().find((status) => status.type === 'database-schema')?.reason ?? 'This project lists no Database schema adapter';
      return { file: why, missing: true, tables: [] };
    },
    chat,
    chats,
    close() {
      stopWatching();
      unsubscribe();
      unsubscribeRoutes();
      for (const each of Object.values(chats)) void each.stop().catch(() => undefined);
    },
  };
}

type SchemaTables = { name: string; columns: { name: string }[] }[];

/**
 * Reads a project's tables through its adapters: the Schema adapter lists them and the Rows
 * adapter gives each one's rows. A table whose rows can't be read says why. One reader per open
 * project, so two projects with the same table names never share rows.
 */
export function rowsReader(): (tables: SchemaTables, rows: (table: string) => Promise<AdapterResult>, all?: (tables: string[]) => Promise<AdapterResult>) => Promise<DatabaseDump> {
  let cache: { at: number; key: string; dump: DatabaseDump } | undefined;
  // Whether the Rows adapter answers for several tables at once. Not known until it is asked.
  let together: boolean | undefined;
  let reading: Promise<DatabaseDump> | undefined;
  const plain = (value: string | number | boolean | null) => (typeof value === 'boolean' ? String(value) : value);
  return async (tables, rows, all) => {
    const key = tables.map((table) => table.name).join(',');
    // The page asks every 2 seconds; a live database is asked at most every 5, and one read at a time.
    if (cache && cache.key === key && Date.now() - cache.at < 5000) return cache.dump;
    if (reading) return reading;
    reading = (async () => {
      // One run for every table, when the adapter can: a process per table on every refresh is slow.
      if (all && together !== false && tables.length > 1) {
        const result = await all(tables.map((table) => table.name));
        const found = result.status === 'ok' && result.type === 'database-rows' ? (result.output as { tables?: ({ name: string } & ({ columns: string[]; rows: (string | number | boolean | null)[][]; total: number } | { why: string }))[] }).tables : undefined;
        together = Array.isArray(found);
        if (found) {
          const dump: DatabaseDump = {
            file: 'through the Database adapters',
            missing: false,
            tables: tables.map((table) => {
              const one = found.find((item) => item.name === table.name);
              if (one && 'columns' in one) return { name: table.name, columns: one.columns, rows: one.rows.map((row) => row.map(plain)), truncated: one.total > one.rows.length };
              return { name: table.name, columns: table.columns.map((column) => column.name), rows: [], truncated: false, why: one && 'why' in one ? one.why : 'the Rows adapter said nothing about this table' };
            }),
          };
          cache = { at: Date.now(), key, dump };
          return dump;
        }
      }
      return oneByOne(tables, rows, key);
    })().finally(() => {
      reading = undefined;
    });
    return reading;
  };

  async function oneByOne(tables: SchemaTables, rows: (table: string) => Promise<AdapterResult>, key: string): Promise<DatabaseDump> {
    const read = await Promise.all(
      tables.map(async (table) => {
        const result = await rows(table.name);
        if (result.status === 'ok' && result.type === 'database-rows') {
          const out = result.output as { columns: string[]; rows: (string | number | boolean | null)[][]; total: number };
          return { name: table.name, columns: out.columns, rows: out.rows.map((row) => row.map((value) => (typeof value === 'boolean' ? String(value) : value))), truncated: out.total > out.rows.length };
        }
        const why =
          result.status === 'unavailable' || result.status === 'missing' ? result.reason : result.status === 'invalid' ? result.problems.join('; ') : 'message' in result ? result.message : 'could not be read';
        return { name: table.name, columns: table.columns.map((column) => column.name), rows: [], truncated: false, why };
      }),
    );
    const dump: DatabaseDump = { file: 'through the Database adapters', missing: false, tables: read };
    cache = { at: Date.now(), key, dump };
    return dump;
  }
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
    tableUse: () => current.tableUse(),
    adapters: {
      list: () => current.adapters(),
      run: (type: AdapterType, args: string[]) => current.runAdapter(type, args),
      facts: () => current.adapterOutputs(),
      reload: () => current.reload(),
    },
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
