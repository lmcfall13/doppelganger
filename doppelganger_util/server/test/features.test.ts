import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Graph, GraphNode, InteractionRoutes } from '@doppelganger/extractor/schema';
import { createApi } from '../src/api';
import { buildFeatureView, createFeatureService, mergePaths } from '../src/featureView';
import { createGraphService } from '../src/graphService';
import { createHttpServer } from '../src/http';
import { TestRunBusy, UnknownTests } from '../src/miniAppTests';
import { nextId, openDatabase, schemaVersion } from '../src/store/db';
import { createSqliteFeatureStore, seedFeatures } from '../src/store/features';
import { MIGRATIONS } from '../src/store/schema';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length > 0) cleanup.pop()!();
});

const tempFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'dg-features-')), 'features.json');
const memoryStore = () => createSqliteFeatureStore(openDatabase(':memory:'));

const interaction = (key: string, routes: string[] = [], handler: string | null = null): InteractionRoutes => ({
  handler,
  routes,
  unresolved: [],
  client: { nodes: {}, edges: [] },
  key,
  file: 'mobile/src/A.tsx',
  line: 1,
  component: 'A',
  element: 'Button',
  name: 'Go',
  nameFrom: 'label',
  event: 'onPress',
  data: [],
});

describe('the database', () => {
  it('brings a new database to the latest schema version, and opens an existing one without change', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'store.sqlite');
    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    createSqliteFeatureStore(db).update('a', { description: 'A' });
    db.close();
    const again = openDatabase(file);
    expect(schemaVersion(again)).toBe(MIGRATIONS.length);
    expect(createSqliteFeatureStore(again).read().features.a.description).toBe('A');
    again.close();
  });

  it('hands out IDs that are never reused', () => {
    const db = openDatabase(':memory:');
    expect([nextId(db, 't'), nextId(db, 't'), nextId(db, 'p'), nextId(db, 't')]).toEqual(['t1', 't2', 'p1', 't3']);
  });
});

describe('the feature store', () => {
  it('creates a record with defaults', () => {
    const store = memoryStore();
    expect(store.read()).toEqual({ features: {} });
    store.update('b', { description: 'B' });
    store.update('a', { tests: ['T001'], layout: { z: { x: 1, y: 2 } } });
    expect(store.read().features).toEqual({
      a: { description: '', tests: ['T001'], layout: { z: { x: 1, y: 2 } } },
      b: { description: 'B', tests: [], layout: {} },
    });
  });

  it('fills an empty database from the seed once, and never writes the seed', () => {
    const seed = tempFile();
    writeFileSync(seed, JSON.stringify({ features: { a: { description: 'A', tests: ['T001'], layout: {} } } }));
    const before = statSync(seed).mtimeMs;
    const db = openDatabase(':memory:');
    expect(seedFeatures(db, seed)).toBe(1);
    const store = createSqliteFeatureStore(db);
    expect(store.read().features.a).toEqual({ description: 'A', tests: ['T001'], layout: {} });

    store.update('a', { description: 'Changed' });
    expect(seedFeatures(db, seed)).toBe(0);
    expect(store.read().features.a.description).toBe('Changed');
    expect(JSON.parse(readFileSync(seed, 'utf8')).features.a.description).toBe('A');
    expect(statSync(seed).mtimeMs).toBe(before);
  });

  it('starts empty when there is no seed', () => {
    const db = openDatabase(':memory:');
    expect(seedFeatures(db, path.join(tmpdir(), 'no-such-features.json'))).toBe(0);
    expect(createSqliteFeatureStore(db).read()).toEqual({ features: {} });
  });

  it('leaves other records and other fields alone', () => {
    const store = memoryStore();
    store.update('a', { description: 'A', tests: ['T001'] });
    store.update('b', { description: 'B' });
    store.update('a', { layout: { n: { x: 1, y: 2 } } });
    expect(store.read().features).toEqual({
      a: { description: 'A', tests: ['T001'], layout: { n: { x: 1, y: 2 } } },
      b: { description: 'B', tests: [], layout: {} },
    });
  });
});

describe('the feature view', () => {
  it('marks each feature current, new or stale, and keeps stale records', () => {
    const view = buildFeatureView([interaction('saved'), interaction('fresh')], {
      features: {
        saved: { description: 'Saved', tests: [], layout: {} },
        gone: { description: 'Gone', tests: ['T001'], layout: {} },
      },
    });
    expect(view.map((feature) => [feature.key, feature.status, feature.description])).toEqual([
      ['fresh', 'new', ''],
      ['gone', 'stale', 'Gone'],
      ['saved', 'current', 'Saved'],
    ]);
    expect(view[1].triggers).toEqual([]);
    expect(view[1].tests).toEqual(['T001']);
  });

  it('makes interactions that run the same named function one feature, keyed by that function', () => {
    const handler = 'mobile/src/Login.tsx#Login.submit';
    const view = buildFeatureView(
      [
        interaction('mobile/src/Login.tsx#Login/TextInput[Username]/onSubmitEditing', ['POST /login', 'GET /todos'], handler),
        interaction('mobile/src/Login.tsx#Login/Button[Log in]/onPress', ['POST /login', 'GET /todos'], handler),
        interaction('mobile/src/Row.tsx#Row/Pressable[Delete]/onPress', ['DELETE /todos/:id']),
      ],
      { features: { [handler]: { description: 'Log in', tests: ['T001'], layout: {} } } },
    );
    expect(view.map((feature) => feature.key)).toEqual([handler, 'mobile/src/Row.tsx#Row/Pressable[Delete]/onPress']);
    expect(view[0]).toMatchObject({ status: 'current', handler, description: 'Log in', routes: ['GET /todos', 'POST /login'] });
    expect(view[0].triggers.map((trigger) => trigger.key)).toEqual([
      'mobile/src/Login.tsx#Login/Button[Log in]/onPress',
      'mobile/src/Login.tsx#Login/TextInput[Username]/onSubmitEditing',
    ]);
    expect(Object.keys(view[0].triggers[0]).sort()).toEqual(['component', 'data', 'element', 'event', 'file', 'key', 'line', 'name', 'nameFrom']);
    expect(view[1]).toMatchObject({ status: 'new', handler: null });
  });

  it("works out a feature's tables from the functions in its subgraph", () => {
    const node = (entry?: string): GraphNode => ({ package: 'server', file: 'a', lines: [1, 2], owner: null, role: entry ? 'handler' : 'plain', phase: 'request', ...(entry ? { entry } : {}) });
    const graph: Graph = {
      root: 'app',
      packages: ['server'],
      nodes: { list: node('GET /todos'), owner: node(), read: node(), unrelated: node() },
      calls: { list: ['owner'], owner: ['read'] },
      next: {},
      unresolved: {},
    };
    const tables = { read: ['todos'], owner: ['users'], unrelated: ['secrets'] };
    const view = buildFeatureView([interaction('a', ['GET /todos']), interaction('b')], { features: {} }, { graph, tables });
    expect(view[0].tables).toEqual(['todos', 'users']);
    expect(view[1].tables).toEqual([]);
  });

  it('computes routes from the source, and never stores them, even from an old seed', () => {
    const seed = tempFile();
    writeFileSync(seed, JSON.stringify({ features: { a: { description: 'A', routes: ['GET /old'], tests: [], layout: {} } } }));
    const db = openDatabase(':memory:');
    seedFeatures(db, seed);
    const store = createSqliteFeatureStore(db);
    const service = createFeatureService({ interactions: () => [interaction('a', ['GET /new'])], store });
    expect(service.view()[0].routes).toEqual(['GET /new']);
    service.update('a', { description: 'Changed' });
    expect(JSON.stringify(store.read())).not.toContain('routes');
  });

  it('gives a stale feature no routes', () => {
    const view = buildFeatureView([], { features: { gone: { description: '', tests: [], layout: {} } } });
    expect(view[0]).toMatchObject({ status: 'stale', routes: [], unresolved: [] });
  });

  it('tells subscribers only when the view changes', () => {
    const service = createFeatureService({ interactions: () => [interaction('a')], store: memoryStore() });
    const seen: string[] = [];
    cleanup.push(service.subscribe((json) => seen.push(json)));

    service.refresh();
    expect(seen).toEqual([]);
    service.update('a', { description: 'Now it has one' });
    expect(seen).toHaveLength(1);
  });

  it('keeps the last good interactions when the source fails to parse', () => {
    let broken = false;
    const service = createFeatureService({
      interactions: () => {
        if (broken) throw new Error('mid-edit');
        return [interaction('a')];
      },
      store: memoryStore(),
      log: () => {},
    });
    broken = true;
    service.refresh();
    expect(service.view()[0].status).toBe('new');
  });
});

describe('the API', () => {
  async function start() {
    const file = tempFile();
    const store = memoryStore();
    const features = createFeatureService({ interactions: () => [interaction('m/A.tsx#A/Button[Go]/onPress', ['GET /todos'])], store });
    const outFile = path.join(path.dirname(file), 'graph.json');
    const service = createGraphService({ build: () => '{}\n', outFile, log: () => {} });
    const tests = {
      list: () => ({
        tests: [{ id: 'T001', name: 'a', package: 'p', file: 'f', line: 1, kind: 'unstructured' as const, spec: null, problems: [] }],
        unnumbered: [],
        duplicates: [],
        unstructured: [],
      }),
      run: async (ids: string[]) => {
        if (ids.includes('T999')) throw new UnknownTests('No test numbered T999');
        if (ids.includes('T500')) throw new TestRunBusy('Tests are already running');
        return ids.map((id) => ({ id, status: 'passed' as const, durationMs: 1 }));
      },
    };
    const database = () => ({ file: 'x', missing: true, tables: [] });
    const handle = createApi({ features, tests, database, pagePorts: [4001] });
    const server = createHttpServer(service, path.dirname(file), { handle, streams: [{ event: 'features', current: features.current, subscribe: features.subscribe }] });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    const port = (server.address() as AddressInfo).port;
    return { base: `http://127.0.0.1:${port}`, port, store };
  }

  const key = encodeURIComponent('m/A.tsx#A/Button[Go]/onPress');
  const json = { 'content-type': 'application/json' };

  it('lists features and saves a change', async () => {
    const { base, store } = await start();
    const before = await (await fetch(`${base}/api/features`)).json();
    expect(before[0].status).toBe('new');

    const res = await fetch(`${base}/api/features/${key}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ description: 'Go', tests: ['T001'] }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'current', description: 'Go', routes: ['GET /todos'], tests: ['T001'] });
    expect(store.read().features['m/A.tsx#A/Button[Go]/onPress'].description).toBe('Go');
  });

  it.each([
    ['an unknown test', { tests: ['T999'] }, 400],
    ['routes, which are computed and never stored', { routes: ['GET /todos'] }, 400],
    ['an unknown field', { owner: 'x' }, 400],
    ['a bad layout', { layout: { a: { x: 'no' } } }, 400],
  ])('rejects %s', async (_name, body, status) => {
    const { base } = await start();
    const res = await fetch(`${base}/api/features/${key}`, { method: 'PATCH', headers: json, body: JSON.stringify(body) });
    expect(res.status).toBe(status);
  });

  it('rejects a key that is not a feature', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/features/nope`, { method: 'PATCH', headers: json, body: '{}' });
    expect(res.status).toBe(404);
  });

  it('rejects a write from another origin but allows the page and local tools', async () => {
    const { base, port } = await start();
    const patch = (origin?: string) =>
      fetch(`${base}/api/features/${key}`, {
        method: 'PATCH',
        headers: { ...json, ...(origin ? { origin } : {}) },
        body: '{}',
      });
    expect((await patch('https://evil.example')).status).toBe(403);
    expect((await patch('http://localhost:9999')).status).toBe(403);
    expect((await patch(`http://localhost:${port}`)).status).toBe(200);
    expect((await patch('http://localhost:4001')).status).toBe(200);
    expect((await patch()).status).toBe(200);
  });

  it('rejects a write that is not JSON', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/features/${key}`, { method: 'PATCH', headers: { 'content-type': 'text/plain' }, body: '{}' });
    expect(res.status).toBe(415);
  });

  it('rejects a Host other than this machine', async () => {
    const { port } = await start();
    const { request } = await import('node:http');
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/api/features', headers: { host: 'evil.example' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });

  it('runs tests by number and returns the results', async () => {
    const { base } = await start();
    const run = (ids: unknown) => fetch(`${base}/api/tests/run`, { method: 'POST', headers: json, body: JSON.stringify({ ids }) });
    expect(await (await run(['T001'])).json()).toEqual({ results: [{ id: 'T001', status: 'passed', durationMs: 1 }] });
    expect((await run(['T999'])).status).toBe(400);
    expect((await run(['T500'])).status).toBe(409);
    expect((await run([])).status).toBe(400);
    expect((await run('T001')).status).toBe(400);
  });

  it('lists tests and shows the database', async () => {
    const { base } = await start();
    expect((await (await fetch(`${base}/api/tests`)).json()).tests[0].id).toBe('T001');
    expect((await (await fetch(`${base}/api/database`)).json()).missing).toBe(true);
  });

  it('rejects a test run from another origin', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/tests/run`, {
      method: 'POST',
      headers: { ...json, origin: 'https://evil.example' },
      body: JSON.stringify({ ids: ['T001'] }),
    });
    expect(res.status).toBe(403);
  });

  it('sends the graph first, then the features, over server-sent events', async () => {
    const { base } = await start();
    const controller = new AbortController();
    cleanup.push(() => controller.abort());
    const res = await fetch(`${base}/events`, { signal: controller.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!text.includes('event: features')) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    expect(text.indexOf('event: graph')).toBeLessThan(text.indexOf('event: features'));
  });
});

describe("a feature's client path", () => {
  it('merges the paths of the triggers that run the same function, without repeats', () => {
    const node = (label: string) => ({ kind: 'function' as const, label, file: 'f.tsx', lines: [1, 1] as [number, number] });
    const merged = mergePaths([
      { nodes: { button: node('button'), submit: node('submit') }, edges: [{ from: 'button', to: 'submit', kind: 'calls' }] },
      { nodes: { enter: node('enter'), submit: node('submit') }, edges: [{ from: 'enter', to: 'submit', kind: 'calls' }, { from: 'button', to: 'submit', kind: 'calls' }] },
    ]);
    expect(Object.keys(merged.nodes)).toEqual(['button', 'submit', 'enter']);
    expect(merged.edges).toEqual([
      { from: 'button', to: 'submit', kind: 'calls' },
      { from: 'enter', to: 'submit', kind: 'calls' },
    ]);
  });
});
