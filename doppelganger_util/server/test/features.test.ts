import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Graph, Interaction } from '@doppelganger/extractor/schema';
import { createApi } from '../src/api';
import { createFeatureStore } from '../src/featureStore';
import { buildFeatureView, createFeatureService } from '../src/featureView';
import { createGraphService } from '../src/graphService';
import { createHttpServer } from '../src/http';
import { TestRunBusy, UnknownTests } from '../src/miniAppTests';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length > 0) cleanup.pop()!();
});

const tempFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'dg-features-')), 'features.json');

const interaction = (key: string): Interaction => ({
  key,
  file: 'mobile/src/A.tsx',
  line: 1,
  component: 'A',
  element: 'Button',
  name: 'Go',
  event: 'onPress',
  data: [],
});

const graph: Graph = {
  root: 'app',
  packages: ['server'],
  nodes: {
    'a#h': { package: 'server', file: 'a', lines: [1, 2], owner: null, role: 'handler', phase: 'request', entry: 'GET /todos' },
  },
  calls: {},
  next: {},
  unresolved: {},
};

describe('the feature store', () => {
  it('creates a record with defaults and writes sorted, stable text', () => {
    const file = tempFile();
    const store = createFeatureStore(file);
    expect(store.read()).toEqual({ features: {} });

    store.update('b', { description: 'B' });
    store.update('a', { tests: ['T001'], layout: { z: { x: 1, y: 2 }, y: { x: 3, y: 4 } } });

    expect(readFileSync(file, 'utf8')).toBe(`${JSON.stringify(
      {
        features: {
          a: { description: '', routes: [], tests: ['T001'], layout: { y: { x: 3, y: 4 }, z: { x: 1, y: 2 } } },
          b: { description: 'B', routes: [], tests: [], layout: {} },
        },
      },
      null,
      2,
    )}\n`);
    expect(existsSync(`${file}.tmp`)).toBe(false);
  });

  it('leaves other records and other fields alone', () => {
    const store = createFeatureStore(tempFile());
    store.update('a', { description: 'A', tests: ['T001'] });
    store.update('b', { description: 'B' });
    store.update('a', { routes: ['GET /todos'] });
    expect(store.read().features).toEqual({
      a: { description: 'A', routes: ['GET /todos'], tests: ['T001'], layout: {} },
      b: { description: 'B', routes: [], tests: [], layout: {} },
    });
  });
});

describe('the feature view', () => {
  it('marks each feature current, new or stale, and keeps stale records', () => {
    const view = buildFeatureView([interaction('saved'), interaction('fresh')], {
      features: {
        saved: { description: 'Saved', routes: [], tests: [], layout: {} },
        gone: { description: 'Gone', routes: [], tests: ['T001'], layout: {} },
      },
    });
    expect(view.map((feature) => [feature.key, feature.status, feature.description])).toEqual([
      ['fresh', 'new', ''],
      ['gone', 'stale', 'Gone'],
      ['saved', 'current', 'Saved'],
    ]);
    expect(view[1].interaction).toBeNull();
    expect(view[1].tests).toEqual(['T001']);
  });

  it('tells subscribers only when the view changes', () => {
    const service = createFeatureService({ interactions: () => [interaction('a')], store: createFeatureStore(tempFile()) });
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
      store: createFeatureStore(tempFile()),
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
    writeFileSync(file, '{"features":{}}');
    const features = createFeatureService({ interactions: () => [interaction('m/A.tsx#A/Button[Go]/onPress')], store: createFeatureStore(file) });
    const outFile = path.join(path.dirname(file), 'graph.json');
    const service = createGraphService({ build: () => '{}\n', outFile, log: () => {} });
    const tests = {
      list: () => ({ tests: [{ id: 'T001', name: 'a', package: 'p', file: 'f', line: 1 }], unnumbered: [], duplicates: [] }),
      run: async (ids: string[]) => {
        if (ids.includes('T999')) throw new UnknownTests('No test numbered T999');
        if (ids.includes('T500')) throw new TestRunBusy('Tests are already running');
        return ids.map((id) => ({ id, status: 'passed' as const, durationMs: 1 }));
      },
    };
    const database = () => ({ file: 'x', missing: true, tables: [] });
    const log = [{ method: 'GET', path: '/todos', entry: 'GET /todos', at: 'now' }];
    const requests = { log: () => [...log], clear: () => void log.splice(0) };
    const handle = createApi({ features, graph: () => graph, tests, database, requests, pagePorts: [4001] });
    const server = createHttpServer(service, path.dirname(file), { handle, features });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    const port = (server.address() as AddressInfo).port;
    return { base: `http://127.0.0.1:${port}`, port, file };
  }

  const key = encodeURIComponent('m/A.tsx#A/Button[Go]/onPress');
  const json = { 'content-type': 'application/json' };

  it('lists features and saves a change', async () => {
    const { base, file } = await start();
    const before = await (await fetch(`${base}/api/features`)).json();
    expect(before[0].status).toBe('new');

    const res = await fetch(`${base}/api/features/${key}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ description: 'Go', routes: ['GET /todos'], tests: ['T001'] }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'current', description: 'Go', routes: ['GET /todos'], tests: ['T001'] });
    expect(JSON.parse(readFileSync(file, 'utf8')).features['m/A.tsx#A/Button[Go]/onPress'].description).toBe('Go');
  });

  it.each([
    ['an unknown test', { tests: ['T999'] }, 400],
    ['a route no handler serves', { routes: ['GET /nope'] }, 400],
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

  it('shows and clears recorded requests', async () => {
    const { base } = await start();
    expect((await (await fetch(`${base}/api/requests`)).json())[0].entry).toBe('GET /todos');
    expect((await fetch(`${base}/api/requests`, { method: 'DELETE', headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await fetch(`${base}/api/requests`, { method: 'DELETE' })).status).toBe(200);
    expect(await (await fetch(`${base}/api/requests`)).json()).toEqual([]);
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
