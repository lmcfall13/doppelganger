import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { extract, extractWithFingerprints, repoRoot, todoFixture, toJson, type Graph } from '../src';
import type { ExtractedRoute } from '../src/extract';

// The expected graph for the toy server: vault/Specs/Graph and Feature Spec.md.
const routes = 'server/src/routes/todoRoutes.ts#todoRoutes';
const auth = 'server/src/services/authService.ts#';
const todos = 'server/src/services/todoService.ts#';
const store = 'server/src/store/sqliteStore.ts#createSqliteStore';

// id → [role, owner, phase, entry]
const expectedNodes: Record<string, [string, string | null, string, string?]> = {
  'server/src/index.ts#‹module›': ['plain', null, 'setup'],
  'server/src/app.ts#createApp': ['plain', null, 'setup'],
  'server/src/routes/authRoutes.ts#authRoutes': ['plain', null, 'setup'],
  [routes]: ['plain', null, 'setup'],
  'server/src/middleware/requireAuth.ts#requireAuth': ['plain', null, 'setup'],
  [store]: ['plain', null, 'setup'],
  'server/src/store/sqliteStore.ts#migrate': ['plain', null, 'setup'],

  'server/src/middleware/requireAuth.ts#requireAuth›fn': ['middleware', 'requireAuth', 'request'],
  "server/src/routes/authRoutes.ts#authRoutes.post('/login')": ['handler', 'authRoutes', 'request', 'POST /auth/login'],
  [`${routes}.get('/')`]: ['handler', 'todoRoutes', 'request', 'GET /todos'],
  [`${routes}.post('/')`]: ['handler', 'todoRoutes', 'request', 'POST /todos'],
  [`${routes}.patch('/:id')`]: ['handler', 'todoRoutes', 'request', 'PATCH /todos/:id'],
  [`${routes}.delete('/:id')`]: ['handler', 'todoRoutes', 'request', 'DELETE /todos/:id'],
  ...Object.fromEntries(
    ['login', 'userIdForToken', 'createUser', 'hashPassword', 'verifyPassword'].map((f) => [auth + f, ['plain', null, 'request']]),
  ),
  ...Object.fromEntries(
    ['listTodos', 'createTodo', 'setTodoDone', 'deleteTodo', 'findOwnedTodo'].map((f) => [
      todos + f,
      ['plain', null, 'request'],
    ]),
  ),
  ...Object.fromEntries(
    [
      'findUserByUsername',
      'findUserById',
      'insertUser',
      'findPasswordHash',
      'setPasswordHash',
      'listTodosByOwner',
      'findTodo',
      'insertTodo',
      'updateTodo',
      'removeTodo',
    ].map((m) => [`${store}.${m}`, ['implements Store', 'createSqliteStore', 'request']]),
  ),
  'server/src/store/sqliteStore.ts#toTodo': ['plain', null, 'request'],
};

const expectedCalls: Record<string, string[]> = {
  'server/src/index.ts#‹module›': ['server/src/app.ts#createApp', store],
  [store]: ['server/src/store/sqliteStore.ts#migrate'],
  'server/src/app.ts#createApp': ['server/src/routes/authRoutes.ts#authRoutes', routes],
  [routes]: ['server/src/middleware/requireAuth.ts#requireAuth'],
  'server/src/middleware/requireAuth.ts#requireAuth›fn': [auth + 'userIdForToken'],
  [auth + 'userIdForToken']: [`${store}.findUserById`],
  "server/src/routes/authRoutes.ts#authRoutes.post('/login')": [auth + 'login'],
  [auth + 'login']: [
    auth + 'createUser',
    auth + 'hashPassword',
    auth + 'verifyPassword',
    `${store}.findPasswordHash`,
    `${store}.findUserByUsername`,
    `${store}.setPasswordHash`,
  ],
  [auth + 'createUser']: [auth + 'hashPassword', `${store}.insertUser`],
  [`${routes}.get('/')`]: [todos + 'listTodos'],
  [todos + 'listTodos']: [`${store}.listTodosByOwner`],
  [`${routes}.post('/')`]: [todos + 'createTodo'],
  [todos + 'createTodo']: [`${store}.insertTodo`],
  [`${routes}.patch('/:id')`]: [todos + 'setTodoDone'],
  [todos + 'setTodoDone']: [todos + 'findOwnedTodo', `${store}.updateTodo`],
  [`${routes}.delete('/:id')`]: [todos + 'deleteTodo'],
  [todos + 'deleteTodo']: [todos + 'findOwnedTodo', `${store}.removeTodo`],
  [todos + 'findOwnedTodo']: [`${store}.findTodo`],
  [`${store}.listTodosByOwner`]: ['server/src/store/sqliteStore.ts#toTodo'],
  [`${store}.findTodo`]: ['server/src/store/sqliteStore.ts#toTodo'],
};

const expectedNext: Record<string, string[]> = {
  'server/src/middleware/requireAuth.ts#requireAuth›fn': [
    `${routes}.delete('/:id')`,
    `${routes}.get('/')`,
    `${routes}.patch('/:id')`,
    `${routes}.post('/')`,
  ],
};

const count = (edges: Record<string, string[]>) => Object.values(edges).reduce((n, t) => n + t.length, 0);

describe('the toy server', () => {
  let graph: Graph;
  let listed: ExtractedRoute[];
  let json: string;

  beforeAll(() => {
    const found = extractWithFingerprints({ repoRoot, root: todoFixture.root, packages: todoFixture.packages });
    graph = found.graph;
    listed = found.routes;
    json = toJson(graph);
  }, 120_000);

  it('has 34 nodes, 30 calls, 4 next and nothing unresolved', () => {
    expect(Object.keys(graph.nodes)).toHaveLength(34);
    expect(count(graph.calls)).toBe(30);
    expect(count(graph.next)).toBe(4);
    expect(graph.unresolved).toEqual({});
  });

  it('gives every node the expected role, owner, phase and entry', () => {
    const actual = Object.fromEntries(
      Object.entries(graph.nodes).map(([id, n]) => [id, n.entry ? [n.role, n.owner, n.phase, n.entry] : [n.role, n.owner, n.phase]]),
    );
    expect(actual).toEqual(expectedNodes);
  });

  it('records where each process is written', () => {
    for (const [id, node] of Object.entries(graph.nodes)) {
      expect(node.package).toBe('server');
      expect(node.file).toBe(id.slice(0, id.indexOf('#')));
      expect(node.lines[0]).toBeLessThanOrEqual(node.lines[1]);
    }
    expect(graph.nodes[`${routes}.patch('/:id')`].lines).toEqual([24, 36]);
  });

  it('has exactly the expected calls and next edges', () => {
    const sorted = (edges: Record<string, string[]>) =>
      Object.fromEntries(Object.entries(edges).map(([k, v]) => [k, [...v].sort()]));
    expect(graph.calls).toEqual(sorted(expectedCalls));
    expect(graph.next).toEqual(sorted(expectedNext));
  });

  it('lists each route in the order it is registered, with its handler and the middleware before it', () => {
    const auth = 'server/src/middleware/requireAuth.ts#requireAuth›fn';
    expect(listed).toEqual([
      { method: 'POST', path: '/auth/login', handler: "server/src/routes/authRoutes.ts#authRoutes.post('/login')", before: [] },
      { method: 'GET', path: '/todos', handler: `${routes}.get('/')`, before: [auth] },
      { method: 'POST', path: '/todos', handler: `${routes}.post('/')`, before: [auth] },
      { method: 'PATCH', path: '/todos/:id', handler: `${routes}.patch('/:id')`, before: [auth] },
      { method: 'DELETE', path: '/todos/:id', handler: `${routes}.delete('/:id')`, before: [auth] },
    ]);
  });

  it('lists the same routes the graph writes on its handlers, and the same chains as its next edges', () => {
    const entries = Object.values(graph.nodes).flatMap((node) => (node.entry ? [node.entry] : []));
    expect(listed.map((route) => `${route.method} ${route.path}`).sort()).toEqual(entries.sort());
    const next: Record<string, Set<string>> = {};
    for (const route of listed) {
      expect(graph.nodes[route.handler]).toMatchObject({ role: 'handler', entry: `${route.method} ${route.path}` });
      const chain = [...route.before, route.handler];
      for (let i = 1; i < chain.length; i++) (next[chain[i - 1]] ??= new Set()).add(chain[i]);
      for (const id of route.before) expect(graph.nodes[id].role).toBe('middleware');
    }
    expect(Object.fromEntries(Object.entries(next).map(([id, targets]) => [id, [...targets].sort()]))).toEqual(graph.next);
  });

  it('gives byte-identical output on a second run', () => {
    expect(toJson(extract({ repoRoot, root: todoFixture.root, packages: todoFixture.packages }))).toBe(json);
  }, 120_000);

  it('matches the committed graph.json (run `npm run dg:graph` if this fails)', () => {
    expect(readFileSync(todoFixture.graphFile, 'utf8').replace(/\r\n/g, '\n')).toBe(json);
  });
});

describe('code outside the supported patterns', () => {
  const file = 'unsupported/src/index.ts';
  let graph: Graph;
  let listed: ExtractedRoute[];

  beforeAll(() => {
    const found = extractWithFingerprints({ repoRoot, root: 'doppelganger_util/extractor/test/fixtures', packages: ['unsupported'] });
    graph = found.graph;
    listed = found.routes;
  }, 120_000);

  const whys = (id: string) => (graph.unresolved[id] ?? []).map((u) => u.why);

  it('does not guess which of two implementations a call through an interface reaches', () => {
    expect(graph.calls[`${file}#count`]).toBeUndefined();
    expect(whys(`${file}#count`)).toEqual(['2 implementations of Store.size']);
  });

  it('reports a computed method, a computed path and a function passed as a value', () => {
    expect(whys(`${file}#‹module›`).sort()).toEqual([
      'neverCalled is passed as a value',
      'showUsers is passed as a value',
      'the callee has no known signature',
      'the route path is not a literal string',
    ]);
  });

  it('lists the route it could read, and not the one whose path is computed', () => {
    expect(listed).toEqual([{ method: 'GET', path: '/count', handler: `${file}#app.get('/count')`, before: [] }]);
  });

  it('marks functions nothing reaches as unreached', () => {
    for (const name of ['showUsers', 'neverCalled', 'dead']) {
      expect(graph.nodes[`${file}#${name}`].phase).toBe('unreached');
    }
  });

  it('still follows the supported parts', () => {
    const handler = graph.nodes[`${file}#app.get('/count')`];
    expect(handler).toMatchObject({ role: 'handler', phase: 'request', entry: 'GET /count' });
    expect(graph.calls[`${file}#app.get('/count')`]).toEqual([`${file}#count`, 'unsupported/src/store.ts#memoryStore']);
    expect(graph.nodes['unsupported/src/store.ts#memoryStore.size']).toMatchObject({ role: 'implements Store' });
  });
});
