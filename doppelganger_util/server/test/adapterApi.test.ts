import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { AdapterResult, AdapterType } from '@doppelganger/adapters';
import { createApi } from '../src/api';
import { adapterRoutes, type AdapterService } from '../src/api/adapters';
import { summarize } from '../src/adapterSummary';
import { TestsUnavailable } from '../src/miniAppTests';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

const ok = (type: AdapterType, output: unknown): AdapterResult => ({ status: 'ok', type, output: output as never, ranAt: 0, ms: 12 });

async function start(service: Partial<AdapterService> = {}) {
  const calls: string[] = [];
  const full: AdapterService = {
    list: () => [{ type: 'routes', status: 'ok' }, { type: 'screens', status: 'unavailable', reason: 'expo-router' }],
    run: async (type, args) => {
      calls.push(`run ${type} ${JSON.stringify(args)}`);
      return ok('table-use', { tables: { 'a#f': ['todos'], 'a#g': ['todos', 'profiles'] } });
    },
    reload: async () => void calls.push('reload'),
    ...service,
  };
  const handle = createApi({
    features: {} as never,
    tests: { list: () => ({ tests: [], unnumbered: [], duplicates: [], unstructured: [] }), run: async () => [] },
    database: () => ({ file: 'x', missing: true, tables: [] }),
    routes: [adapterRoutes(full)],
  });
  const server = createServer((req, res) => {
    if (!handle(req, res, new URL(req.url ?? '/', 'http://localhost').pathname)) res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanup.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { base, post, calls };
}

describe('GET /api/adapters', () => {
  it('lists each adapter and whether it works', async () => {
    const { base } = await start();
    expect(await (await fetch(`${base}/api/adapters`)).json()).toEqual({ adapters: [{ type: 'routes', status: 'ok' }, { type: 'screens', status: 'unavailable', reason: 'expo-router' }] });
  });
});

describe('POST /api/adapters/:type/run', () => {
  it('runs the adapter, then reads the project again, and answers with counts', async () => {
    const { post, calls } = await start();
    const res = await post('/api/adapters/table-use/run', { args: ['--x'] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', type: 'table-use', ms: 12, counts: { functions: 2, tables: ['profiles', 'todos'] } });
    expect(calls).toEqual(['run table-use ["--x"]', 'reload']);
  });

  it('gives the whole output only when asked', async () => {
    const { post } = await start();
    const body = (await (await post('/api/adapters/table-use/run', { full: true })).json()) as { output: unknown };
    expect(body.output).toEqual({ tables: { 'a#f': ['todos'], 'a#g': ['todos', 'profiles'] } });
  });

  it('says why when an adapter did not work', async () => {
    const { post } = await start({ run: async () => ({ status: 'invalid', type: 'routes', problems: ['routes[0].path: must be a complete path starting with /'] }) });
    expect(await (await post('/api/adapters/routes/run', {})).json()).toMatchObject({ status: 'invalid', problems: [expect.stringContaining('complete path')] });
  });

  it('refuses a type that does not exist, and tells which do', async () => {
    const { post, calls } = await start();
    const res = await post('/api/adapters/telepathy/run', {});
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toContain('table-use');
    expect(calls).toEqual([]);
  });

  it.each([
    [{ args: 'x' }, 'args'],
    [{ args: Array(21).fill('a') }, 'at most 20'],
    [{ args: ['a'.repeat(501)] }, 'at most 20'],
    [{ full: 'yes' }, 'full'],
  ])('refuses %j', async (body, words) => {
    const { post, calls } = await start();
    const res = await post('/api/adapters/routes/run', body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain(words);
    expect(calls).toEqual([]);
  });

  it('refuses a request from another website', async () => {
    const { post, calls } = await start();
    expect((await post('/api/adapters/routes/run', {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect(calls).toEqual([]);
  });
});

describe('summarize', () => {
  it('counts a graph, so the agent can check it against the code', () => {
    const graph = { root: 'p', packages: ['server'], nodes: { a: {}, b: {} }, calls: { a: ['b'] }, unresolved: { a: [{}, {}] }, startup: ['a'] };
    const counts = (output: unknown) => (summarize(ok('graph', output), false) as { counts: Record<string, number> }).counts;
    // No `next`: what runs before a handler is counted with the routes.
    expect(counts({ graph, fingerprints: { a: 'x' } })).toEqual({ nodes: 2, calls: 1, startup: 1, unresolved: 2, fingerprints: 1 });
    expect(counts({ graph: { ...graph, startup: undefined } })).toEqual({ nodes: 2, calls: 1, startup: 0, unresolved: 2, fingerprints: 0 });
  });

  it('counts routes and actions, and shows a sample', () => {
    // Two routes have something that runs before the handler; an empty `before` is not one of them.
    const before = (i: number) => (i === 1 ? { before: ['auth'] } : i === 2 ? { before: ['auth', 'limit'] } : i === 3 ? { before: [] } : {});
    const routes = Array.from({ length: 15 }, (_, i) => ({ method: 'GET', path: `/r${i}`, handler: i === 0 ? null : `h${i}`, ...before(i) }));
    const summary = summarize(ok('routes', { routes, unresolved: [] }), false) as { counts: Record<string, number>; sample: unknown[] };
    expect(summary.counts).toEqual({ routes: 15, withoutHandler: 1, withBefore: 2, unresolved: 0 });
    expect(summary.sample).toHaveLength(10);
    const actions = [{ key: 'k', calls: ['GET /a'], unresolved: [] }, { key: 'j', calls: [], unresolved: [{}] }];
    expect(summarize(ok('interactions', { interactions: actions }), false)).toMatchObject({ counts: { actions: 2, withCalls: 1, unresolved: 1 } });
  });

  it('counts test results, and the tests that are not testing the app', () => {
    const result = (status: string, testsApp: boolean | null, ran: unknown = []) => ({ status, testsApp, ran });
    const summary = summarize(ok('test-results', { results: [result('passed', true), result('passed', false), result('failed', true), result('skipped', null, 'unavailable')] }), false);
    expect(summary).toMatchObject({ counts: { results: 4, passed: 2, failed: 1, skipped: 1, notTestingTheApp: 1, ranUnavailable: 1 } });
  });

  it('names what a Run adapter needs, and what has a fallback', () => {
    const run = { install: [{}], start: [{}, {}], web: { url: 'http://localhost:8081' }, needs: [{ name: 'MONGO_URI' }, { name: 'PORT', fallback: true }] };
    expect(summarize(ok('run', run), false)).toMatchObject({ counts: { install: 1, start: 2, web: 'http://localhost:8081', needs: ['MONGO_URI', 'PORT (has a fallback)'] } });
  });

  it('reports every kind of failure in words', () => {
    expect(summarize({ status: 'unavailable', type: 'database-schema', reason: 'no tables defined' }, false)).toEqual({ status: 'unavailable', type: 'database-schema', reason: 'no tables defined' });
    expect(summarize({ status: 'failed', type: 'graph', message: 'exited with code 1' }, false)).toEqual({ status: 'failed', type: 'graph', message: 'exited with code 1' });
    expect(summarize({ status: 'timeout', type: 'graph', message: 'too slow' }, false)).toMatchObject({ status: 'timeout' });
  });
});

describe('POST /api/tests/run when the Test results adapter can not run them', () => {
  it('answers 409 with why, not a server error', async () => {
    const handle = createApi({
      features: {} as never,
      tests: { list: () => ({ tests: [], unnumbered: [], duplicates: [], unstructured: [] }), run: async () => { throw new TestsUnavailable("The Test results adapter can't run the tests: it needs MONGO_URI"); } },
      database: () => ({ file: 'x', missing: true, tables: [] }),
    });
    const server = createServer((req, res) => void (handle(req, res, new URL(req.url ?? '/', 'http://localhost').pathname) || res.writeHead(404).end()));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/tests/run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: ['T001'] }) });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('needs MONGO_URI');
  });
});
