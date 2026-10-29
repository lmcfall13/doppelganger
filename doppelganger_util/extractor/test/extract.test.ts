import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { extract, graphFile, repoRoot, target, toJson, type Graph } from '../src';

// The expected graph for the toy server: vault/Specs/Graph and Feature Spec.md.
// Fixed here, not read from config.ts, so it holds whichever app the graph is built from.
const toyServer = { repoRoot, root: 'examples/todo-app', packages: ['server'] };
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

  'server/src/middleware/requireAuth.ts#requireAuth›fn': ['middleware', 'requireAuth', 'request'],
  "server/src/routes/authRoutes.ts#authRoutes.post('/login')": ['handler', 'authRoutes', 'request', 'POST /auth/login'],
  [`${routes}.get('/')`]: ['handler', 'todoRoutes', 'request', 'GET /todos'],
  [`${routes}.post('/')`]: ['handler', 'todoRoutes', 'request', 'POST /todos'],
  [`${routes}.patch('/:id')`]: ['handler', 'todoRoutes', 'request', 'PATCH /todos/:id'],
  [`${routes}.delete('/:id')`]: ['handler', 'todoRoutes', 'request', 'DELETE /todos/:id'],
  ...Object.fromEntries(
    ['login', 'userIdForToken', 'createUser'].map((f) => [auth + f, ['plain', null, 'request']]),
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
  'server/src/app.ts#createApp': ['server/src/routes/authRoutes.ts#authRoutes', routes],
  [routes]: ['server/src/middleware/requireAuth.ts#requireAuth'],
  'server/src/middleware/requireAuth.ts#requireAuth›fn': [auth + 'userIdForToken'],
  [auth + 'userIdForToken']: [`${store}.findUserById`],
  "server/src/routes/authRoutes.ts#authRoutes.post('/login')": [auth + 'login'],
  [auth + 'login']: [auth + 'createUser', `${store}.findUserByUsername`],
  [auth + 'createUser']: [`${store}.insertUser`],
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
  let json: string;

  beforeAll(() => {
    graph = extract(toyServer);
    json = toJson(graph);
  }, 120_000);

  it('has 29 nodes, 24 calls, 4 next and nothing unresolved', () => {
    expect(Object.keys(graph.nodes)).toHaveLength(29);
    expect(count(graph.calls)).toBe(24);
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

  it('gives byte-identical output on a second run', () => {
    expect(toJson(extract(toyServer))).toBe(json);
  }, 120_000);
});

describe('the committed graph', () => {
  it('matches a fresh run of the target in config.ts (run `npm run dg:graph` if this fails)', () => {
    const json = toJson(extract({ repoRoot, ...target }));
    expect(readFileSync(graphFile, 'utf8').replace(/\r\n/g, '\n')).toBe(json);
  }, 120_000);
});

describe('code outside the supported patterns', () => {
  const file = 'unsupported/src/index.ts';
  let graph: Graph;

  beforeAll(() => {
    graph = extract({ repoRoot, root: 'doppelganger_util/extractor/test/fixtures', packages: ['unsupported'] });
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

describe('a library', () => {
  const chart = 'library/src/chart.ts#';
  const legend = 'library/src/plugins/legend.js#';
  let graph: Graph;

  beforeAll(() => {
    graph = extract({
      repoRoot,
      root: 'doppelganger_util/extractor/test/fixtures',
      packages: ['library'],
      api: ['library/src/index.ts'],
    });
  }, 120_000);

  const entries = () =>
    Object.fromEntries(Object.entries(graph.nodes).flatMap(([id, n]) => (n.entry ? [[id, n.entry]] : [])));

  it('makes every exported function, public method and exported object hook an entry', () => {
    expect(entries()).toEqual({
      [`${chart}Chart.constructor`]: 'new Chart',
      [`${chart}Chart.register`]: 'Chart.register',
      [`${chart}Chart.resize`]: 'Chart.resize',
      [`${chart}Chart.update`]: 'Chart.update',
      [`${chart}createChart`]: 'createChart',
      'library/src/helpers.ts#clamp': 'helpers.clamp',
      'library/src/helpers.ts#round': 'helpers.round',
      [`${legend}LegendBox.fit`]: 'LegendBox.fit',
      [`${legend}afterUpdate`]: 'Legend.afterUpdate',
      [`${legend}beforeDraw`]: 'Legend.beforeDraw',
    });
    for (const id of Object.keys(entries())) expect(graph.nodes[id].role).toBe('api');
  });

  it('keeps private, #private and JSDoc @private members out, but reaches them through calls', () => {
    for (const id of [`${chart}Chart.layout`, `${chart}Chart.#reset`, `${legend}LegendBox.measure`, `${legend}draw`]) {
      expect(graph.nodes[id]).toMatchObject({ role: 'plain', phase: 'request' });
      expect(graph.nodes[id].entry).toBeUndefined();
    }
  });

  it('leaves code nothing exported reaches as unreached', () => {
    expect(graph.nodes[`${chart}neverExported`].phase).toBe('unreached');
  });

  it('fails loudly on an API file that is not in any package', () => {
    expect(() =>
      extract({ repoRoot, root: 'doppelganger_util/extractor/test/fixtures', packages: ['library'], api: ['library/src/nope.ts'] }),
    ).toThrow('API files not found in any package: library/src/nope.ts');
  }, 120_000);
});
