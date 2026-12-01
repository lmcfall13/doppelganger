import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { extractWithFingerprints, findNumberedTests, findRoutes, findScreens, findTables, repoRoot } from '@doppelganger/extractor';
import { ADAPTER_TYPES, assembleGraph, createAdapterHub, fillRun, readManifest, readyPort, resolveEntry, type AdapterType, type OutputOf } from '../src';
import { entryFor, makeProject, withKit, writeFiles, writeManifest } from './helpers';

// The to-do app is read as every project is: by the scripts in its own .doppelganger/adapters/
// folder, each run as a process of its own, which call the kit. On the to-do app, each must say
// exactly what the extractor says when it is called directly.

const projectDir = path.join(repoRoot, 'projects', 'todo-app');
const root = 'projects/todo-app';
const hub = createAdapterHub({ projectDir });

function output<T extends AdapterType>(type: T): OutputOf[T] {
  const result = hub.current(type);
  if (result?.status !== 'ok') throw new Error(`${type}: ${JSON.stringify(result)}`);
  return result.output;
}

describe('the to-do app\'s adapters.json', () => {
  const read = readManifest(projectDir);
  const adapters = read.ok ? read.manifest.adapters : [];

  it('lists every adapter type once, for the contract of today', () => {
    expect(read).toMatchObject({ ok: true });
    expect(adapters.map((item) => item.type).sort()).toEqual([...ADAPTER_TYPES].sort());
  });

  it('every adapter is a script of the project\'s own that loads the kit', () => {
    for (const item of adapters) {
      expect(item.status, item.type).toBe('exact');
      expect(item.entry, item.type).toMatch(/^adapters\/[a-z-]+\.mjs$/);
      const found = resolveEntry(projectDir, item.entry!);
      expect(found, item.type).toMatchObject({ ok: true });
      if (found.ok) expect(readFileSync(found.file, 'utf8'), item.type).toContain('await import(process.env.DG_KIT)');
    }
  });

  it('no adapter asks for a key', () => {
    expect(adapters.filter((item) => item.needs?.length)).toEqual([]);
  });
});

describe('on the to-do app', () => {
  const direct = extractWithFingerprints({ repoRoot, root, packages: ['server'] });

  // Every adapter that takes no arguments, three at a time. Four of them read the whole server.
  beforeAll(() => hub.refresh(), 240_000);

  it('graph is the extractor\'s functions, calls and fingerprints, with nothing about routes', () => {
    const found = output('graph');
    const functions = Object.fromEntries(
      Object.entries(direct.graph.nodes).map(([id, node]) => [id, { package: node.package, file: node.file, lines: node.lines, owner: node.owner, role: node.role === 'handler' || node.role === 'middleware' ? 'plain' : node.role }]),
    );
    const startup = Object.keys(direct.graph.nodes).filter((id) => id.endsWith('#‹module›')).sort();
    expect(found.graph).toEqual({ root, packages: ['server'], nodes: functions, calls: direct.graph.calls, unresolved: direct.graph.unresolved, startup });
    expect(found.fingerprints).toEqual(direct.fingerprints);
    expect(Object.keys(found.graph.nodes).length).toBeGreaterThan(20);
    expect(startup.length).toBeGreaterThan(0);
  });

  it('routes are the extractor\'s, each with its handler and what runs before it', () => {
    const found = output('routes');
    const byPath = (a: { method: string; path: string }, b: { method: string; path: string }) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`);
    expect(found.routes).toEqual([...direct.routes].sort(byPath));
    expect(found.routes.length).toBeGreaterThan(0);
    expect(found.routes.some((route) => route.before!.length > 0)).toBe(true);
    // Every function a route names is one the Graph adapter lists.
    const functions = output('graph').graph.nodes;
    for (const route of found.routes) for (const id of [route.handler!, ...route.before!]) expect(functions[id], id).toBeDefined();
  });

  it('routes list the middleware that belongs to no one route, and what could not be read', () => {
    const found = output('routes');
    const chained = new Set(direct.routes.flatMap((route) => route.before));
    const global = Object.keys(direct.graph.nodes).filter((id) => direct.graph.nodes[id].role === 'middleware' && !chained.has(id)).sort();
    expect(found.global ?? []).toEqual(global);
    expect(found.unresolved).toEqual(Object.entries(direct.graph.unresolved).flatMap(([id, items]) => items.map((item) => ({ file: direct.graph.nodes[id].file, ...item }))));
  });

  it('graph and routes put together are the graph the extractor draws by itself', () => {
    const assembled = assembleGraph(output('graph').graph, output('routes'));
    expect(assembled.problems).toEqual([]);
    expect(assembled.graph).toEqual(direct.graph);
    expect(Object.keys(assembled.graph.next).length).toBeGreaterThan(0);
  });

  it('interactions are the extractor\'s, with routes called calls', () => {
    const found = output('interactions');
    const expected = findRoutes({ repoRoot, root, client: 'mobile', graph: direct.graph });
    expect(found.interactions).toEqual(expected.map(({ routes, ...rest }) => ({ ...rest, calls: routes })));
    expect(found.interactions.some((item) => item.calls.length > 0)).toBe(true);
  });

  it('screens are the extractor\'s', () => {
    const found = output('screens');
    expect(found.screens).toEqual(findScreens(projectDir));
    expect(found.screens.screens.length).toBeGreaterThan(0);
  });

  it('table use is the extractor\'s', () => {
    const found = output('table-use');
    expect(found.tables).toEqual(findTables({ repoRoot, root, packages: ['server'], graph: direct.graph }));
    expect(Object.keys(found.tables).length).toBeGreaterThan(0);
  });

  it('tests are the extractor\'s, and it says where it looked', () => {
    const found = output('tests');
    expect(found.tests).toEqual(findNumberedTests({ repoRoot, root, packages: ['server', 'shared'] }));
    expect(found.tests.tests.length).toBeGreaterThan(0);
    // One line for each folder it looked in, naming the folder.
    expect(found.searched).toHaveLength(2);
    expect(found.searched![0]).toContain('server/');
    expect(found.searched![1]).toContain('shared/');
  });

  it('the database schema is what the server\'s schema.sql makes', () => {
    const found = output('database-schema');
    const db = new DatabaseSync(':memory:');
    db.exec(readFileSync(path.join(projectDir, 'server/src/store/schema.sql'), 'utf8'));
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((row) => String(row.name));
    expect(found.tables.map((table) => table.name)).toEqual(tables);
    for (const table of found.tables) {
      const columns = db.prepare(`PRAGMA table_info("${table.name}")`).all();
      expect(table.columns.map((column) => [column.name, column.type])).toEqual(columns.map((column) => [column.name, column.type]));
    }
    db.close();
    expect(tables.length).toBeGreaterThan(0);
    expect(found.enforcedBy).toBe('database');
  });

  it('run installs in the project\'s own folder, and leaves the ports to be filled in', () => {
    const found = output('run');
    expect(found.install).toEqual([{ cwd: '.', argv: ['npm', 'install', '--no-audit', '--no-fund'] }]);
    expect(found.web).toEqual({ url: 'http://localhost:{clientPort}' });
    expect(found.needs).toEqual([]);
  });

  it('run starts the server with tsx watch and the phone app with Expo', () => {
    const [server, mobile, ...more] = output('run').start;
    expect(server).toEqual({ name: 'server', cwd: 'server', argv: ['npx', 'tsx', 'watch', 'src/index.ts'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } });
    expect(mobile).toEqual({ name: 'mobile', cwd: 'mobile', argv: ['npx', 'expo', 'start', '--port', '{clientPort}', '--offline'], env: { BROWSER: 'none', EXPO_PUBLIC_API_URL: 'http://localhost:{serverPort}' }, ready: { port: '{clientPort}' } });
    expect(more).toEqual([]);
    // Once the ports are filled in, each step says where it listens, and the phone app knows where the server is.
    const filled = fillRun(output('run'), { server: 4100, client: 4200 });
    expect(filled.start.map(readyPort)).toEqual([4100, 4200]);
    expect(filled.start[1].env!.EXPO_PUBLIC_API_URL).toBe('http://localhost:4100');
    expect(filled.web).toEqual({ url: 'http://localhost:4200' });
  });
});

describe('a project laid out another way', () => {
  it('says where it keeps things in its own script', async () => {
    const home = path.join(makeProject(), 'app');
    writeFiles(home, {
      'api/tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, types: [] }, include: ['src'] }),
      'api/src/index.ts': 'export function ping() { return pong(); }\nfunction pong() { return 1; }\n',
      '.doppelganger/adapters/graph.mjs': withKit(`kit.extractor.graph({ packages: ['api'] })`),
    });
    writeManifest(home, [entryFor('graph', 'adapters/graph.mjs')]);
    const result = await createAdapterHub({ projectDir: home }).run('graph');
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(result.output.graph.packages).toEqual(['api']);
    expect(result.output.graph.root).toBe('app');
    expect(Object.keys(result.output.graph.nodes)).toEqual(['api/src/index.ts#ping', 'api/src/index.ts#pong']);
    expect(result.output.graph.calls).toEqual({ 'api/src/index.ts#ping': ['api/src/index.ts#pong'] });
  }, 60_000);
});
