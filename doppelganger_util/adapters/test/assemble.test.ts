import { describe, expect, it } from 'vitest';
import { assembleGraph, databaseNode, databaseNodeParts, matchCall, matchInteractions, routeText } from '../src/assemble';
import type { GraphFunction, GraphOutput, InteractionEntry, RoutesOutput } from '../src/contracts';

const fn = (role?: string): GraphFunction => ({ package: 'server', file: 'server/src/app.ts', lines: [1, 2], owner: null, ...(role ? { role } : {}) });

/** What a Graph adapter says of a small server: functions and calls, and nothing about routes. */
const functions = (): GraphOutput['graph'] => ({
  root: 'projects/x',
  packages: ['server'],
  nodes: {
    'a#‹module›': fn(),
    'a#createApp': fn('plain'),
    'a#migrate': fn(),
    'a#log': fn(),
    'a#auth': fn(),
    'a#userFor': fn(),
    'a#list': fn(),
    'a#add': fn(),
    'a#health': fn(),
    'a#store.all': fn('implements Store'),
    'a#onError': fn(),
    'a#dead': fn(),
  },
  calls: {
    'a#‹module›': ['a#migrate', 'a#createApp'],
    'a#createApp': ['a#store.all'],
    'a#auth': ['a#userFor'],
    'a#list': ['a#store.all'],
    'a#add': ['a#store.all', 'a#list'],
  },
  unresolved: { 'a#add': [{ line: 3, code: 'notify()', why: 'the callee has no known signature' }] },
  startup: ['a#‹module›'],
});

/** What a Routes adapter says of it. */
const routes = (): RoutesOutput => ({
  routes: [
    { method: 'GET', path: '/todos', handler: 'a#list', before: ['a#log', 'a#auth'] },
    { method: 'POST', path: '/todos', handler: 'a#add', before: ['a#log', 'a#auth'] },
    { method: 'GET', path: '/health', handler: 'a#health' },
    { method: 'GET', path: '/api-docs', handler: null, note: 'served by Swagger' },
  ],
  global: ['a#onError'],
  unresolved: [],
});

const rolesOf = (graph: { nodes: Record<string, { role: string }> }) => Object.fromEntries(Object.entries(graph.nodes).map(([id, node]) => [id, node.role]));
const phasesOf = (graph: { nodes: Record<string, { phase: string }> }) => Object.fromEntries(Object.entries(graph.nodes).map(([id, node]) => [id, node.phase]));

describe('assembleGraph', () => {
  it('gives each function its role from the routes: handler, middleware, or its own', () => {
    const { graph, problems } = assembleGraph(functions(), routes());
    expect(problems).toEqual([]);
    expect(rolesOf(graph)).toEqual({
      'a#‹module›': 'plain',
      'a#createApp': 'plain',
      'a#migrate': 'plain',
      'a#log': 'middleware',
      'a#auth': 'middleware',
      'a#userFor': 'plain',
      'a#list': 'handler',
      'a#add': 'handler',
      'a#health': 'handler',
      'a#store.all': 'implements Store',
      'a#onError': 'middleware',
      'a#dead': 'plain',
    });
  });

  it('writes on each handler the route it answers, and on nothing else', () => {
    const { graph } = assembleGraph(functions(), routes());
    const entries = Object.fromEntries(Object.entries(graph.nodes).filter(([, node]) => node.entry !== undefined).map(([id, node]) => [id, node.entry]));
    expect(entries).toEqual({ 'a#list': 'GET /todos', 'a#add': 'POST /todos', 'a#health': 'GET /health' });
    for (const node of Object.values(graph.nodes)) expect(node.entries).toBeUndefined();
  });

  it('a handler that answers several routes keeps them all, the first as its entry', () => {
    const several: RoutesOutput = {
      routes: [
        { method: 'PUT', path: '/todos/:id', handler: 'a#add' },
        { method: 'patch', path: '/todos/:id', handler: 'a#add' },
        { method: 'PUT', path: '/todos/:id', handler: 'a#add' },
        { method: 'GET', path: '/todos', handler: 'a#list' },
        { method: 'GET', path: '/todos', handler: 'a#list' },
      ],
      unresolved: [],
    };
    const { graph } = assembleGraph(functions(), several);
    expect(graph.nodes['a#add']).toMatchObject({ role: 'handler', entry: 'PUT /todos/:id', entries: ['PUT /todos/:id', 'PATCH /todos/:id'] });
    // The same route listed twice is one route.
    expect(graph.nodes['a#list'].entry).toBe('GET /todos');
    expect(graph.nodes['a#list'].entries).toBeUndefined();
  });

  it('draws next from each function that runs before a handler to the one after it, ending at the handler', () => {
    const { graph } = assembleGraph(functions(), routes());
    expect(graph.next).toEqual({ 'a#log': ['a#auth'], 'a#auth': ['a#add', 'a#list'] });
  });

  it('a route with nothing before it, or with no handler of the project\'s, adds no next of its own', () => {
    const found: RoutesOutput = { routes: [{ method: 'GET', path: '/health', handler: 'a#health' }, { method: 'GET', path: '/docs', handler: null, before: ['a#log', 'a#auth'] }, { method: 'GET', path: '/raw', handler: null }], unresolved: [] };
    const { graph, problems } = assembleGraph(functions(), found);
    expect(graph.next).toEqual({ 'a#log': ['a#auth'] });
    expect(rolesOf(graph)).toMatchObject({ 'a#health': 'handler', 'a#log': 'middleware', 'a#auth': 'middleware' });
    expect(problems).toEqual([]);
  });

  it('global functions are middleware with no next, and one that also answers a route stays a handler', () => {
    const found: RoutesOutput = { routes: [{ method: 'GET', path: '/todos', handler: 'a#list' }], global: ['a#onError', 'a#list'], unresolved: [] };
    const { graph, problems } = assembleGraph(functions(), found);
    expect(graph.nodes['a#onError'].role).toBe('middleware');
    expect(graph.nodes['a#list']).toMatchObject({ role: 'handler', entry: 'GET /todos' });
    expect(graph.next).toEqual({});
    expect(problems).toEqual([]);
  });

  it('works out each function\'s phase: request if a route reaches it, setup if only startup does, else unreached', () => {
    const { graph } = assembleGraph(functions(), routes());
    expect(phasesOf(graph)).toEqual({
      'a#‹module›': 'setup',
      'a#createApp': 'setup',
      'a#migrate': 'setup',
      'a#log': 'request',
      'a#auth': 'request',
      // Reached by a call from middleware.
      'a#userFor': 'request',
      'a#list': 'request',
      'a#add': 'request',
      'a#health': 'request',
      // Called at startup and by handlers: a request reaches it, so it is request.
      'a#store.all': 'request',
      'a#onError': 'request',
      'a#dead': 'unreached',
    });
  });

  it('with no startup, what only startup would reach is unreached; a startup ID the graph lacks is passed over', () => {
    const none = functions();
    delete none.startup;
    expect(phasesOf(assembleGraph(none, routes()).graph)).toMatchObject({ 'a#‹module›': 'unreached', 'a#createApp': 'unreached', 'a#migrate': 'unreached', 'a#store.all': 'request' });
    const { graph, problems } = assembleGraph({ ...functions(), startup: ['a#nowhere', 'a#migrate'] }, routes());
    expect(phasesOf(graph)).toMatchObject({ 'a#migrate': 'setup', 'a#‹module›': 'unreached', 'a#createApp': 'unreached' });
    expect(problems).toEqual([]);
  });

  it('reports a handler, a function before one, and a global the graph does not have, and uses the rest', () => {
    const found: RoutesOutput = {
      routes: [
        { method: 'GET', path: '/todos', handler: 'a#list', before: ['a#log', 'a#gone', 'a#auth'] },
        { method: 'delete', path: '/todos/:id', handler: 'a#remove', before: ['a#auth'] },
      ],
      global: ['a#nowhere', 'a#onError'],
      unresolved: [],
    };
    const { graph, problems } = assembleGraph(functions(), found);
    expect(problems).toEqual([
      'GET /todos runs before its handler: a#gone is not a function in the graph',
      'DELETE /todos/:id is answered by: a#remove is not a function in the graph',
      'A function that runs for every request: a#nowhere is not a function in the graph',
    ]);
    // Nothing is made up for the missing IDs, and the chain goes on past the gap.
    expect(Object.keys(graph.nodes)).toEqual(Object.keys(functions().nodes));
    expect(graph.next).toEqual({ 'a#log': ['a#auth'], 'a#auth': ['a#list'] });
    expect(rolesOf(graph)).toMatchObject({ 'a#list': 'handler', 'a#log': 'middleware', 'a#auth': 'middleware', 'a#onError': 'middleware' });
    expect(graph.nodes['a#list'].entry).toBe('GET /todos');
  });

  it('with no Routes output there are no handlers, so nothing is a request', () => {
    const { graph, problems } = assembleGraph(functions(), undefined);
    expect(problems).toEqual([]);
    expect(graph.next).toEqual({});
    expect(new Set(Object.values(rolesOf(graph)))).toEqual(new Set(['plain', 'implements Store']));
    expect(phasesOf(graph)).toMatchObject({ 'a#‹module›': 'setup', 'a#createApp': 'setup', 'a#migrate': 'setup', 'a#store.all': 'setup', 'a#list': 'unreached', 'a#auth': 'unreached' });
  });

  it('carries over where each function is, the calls (sorted) and what could not be read', () => {
    const { graph } = assembleGraph(functions(), routes());
    expect(graph.root).toBe('projects/x');
    expect(graph.packages).toEqual(['server']);
    expect(graph.nodes['a#store.all']).toEqual({ package: 'server', file: 'server/src/app.ts', lines: [1, 2], owner: null, role: 'implements Store', phase: 'request' });
    expect(graph.calls).toEqual({
      'a#‹module›': ['a#createApp', 'a#migrate'],
      'a#createApp': ['a#store.all'],
      'a#auth': ['a#userFor'],
      'a#list': ['a#store.all'],
      'a#add': ['a#list', 'a#store.all'],
    });
    expect(graph.unresolved).toEqual(functions().unresolved);
  });

  describe("the database's nodes, from the Table use adapter's operations", () => {
    const operations = { 'a#list': { todos: ['select' as const] }, 'a#add': { todos: ['insert' as const, 'select' as const], log: ['insert' as const] }, 'a#gone': { todos: ['delete' as const] } };

    it('adds one node per table and operation, called by every function that does it', () => {
      const { graph } = assembleGraph(functions(), routes(), operations);
      expect(graph.nodes[databaseNode('todos', 'select')]).toEqual({ package: 'database', file: 'database/tables/todos', lines: [1, 1], owner: null, role: 'implements database', phase: 'request' });
      // `list` and `add` both read todos: they meet at one node.
      expect(graph.calls['a#list']).toEqual(['a#store.all', 'database#todos.select']);
      expect(graph.calls['a#add']).toEqual(['a#list', 'a#store.all', 'database#log.insert', 'database#todos.insert', 'database#todos.select']);
      expect(Object.keys(graph.nodes).filter((id) => id.startsWith('database#')).sort()).toEqual(['database#log.insert', 'database#todos.insert', 'database#todos.select']);
    });

    it('passes over a function the graph does not have, and adds nothing without operations', () => {
      const { graph } = assembleGraph(functions(), routes(), operations);
      expect(graph.nodes['database#todos.delete']).toBeUndefined();
      const plain = assembleGraph(functions(), routes()).graph;
      expect(Object.keys(plain.nodes).some((id) => id.startsWith('database#'))).toBe(false);
      expect(assembleGraph(functions(), routes(), {}).graph).toEqual(plain);
    });

    it('reads a database node back into its table and operation', () => {
      expect(databaseNodeParts('database#round_items.update')).toEqual({ table: 'round_items', operation: 'update' });
      expect(databaseNodeParts('server/src/app.ts#update')).toBeNull();
      expect(databaseNodeParts('database#round_items.drop')).toBeNull();
    });
  });

  it('leaves what the adapters said as it was', () => {
    const [found, listed] = [functions(), routes()];
    assembleGraph(found, listed);
    expect(found).toEqual(functions());
    expect(listed).toEqual(routes());
  });
});

describe('routeText', () => {
  it('writes a route as METHOD /path', () => {
    expect(routeText({ method: 'delete', path: '/todos/:id' })).toBe('DELETE /todos/:id');
    expect(routeText({ method: 'GET', path: '/' })).toBe('GET /');
  });
});

describe('matchCall', () => {
  const server = ['GET /todos', 'POST /todos', 'GET /todos/:id', 'DELETE /todos/:id', 'GET /todos/stats', 'GET /users/:userId/todos/:todoId'];

  it('finds the route written the same way', () => {
    expect(matchCall('POST /todos', server)).toBe('POST /todos');
  });

  it('takes a parameter for a parameter, whatever each side calls it', () => {
    expect(matchCall('DELETE /todos/:todoId', server)).toBe('DELETE /todos/:id');
    expect(matchCall('GET /users/:id/todos/:id', server)).toBe('GET /users/:userId/todos/:todoId');
  });

  it('a written segment beats a parameter, whichever the server lists first', () => {
    expect(matchCall('GET /todos/stats', server)).toBe('GET /todos/stats');
    expect(matchCall('GET /todos/stats', [...server].reverse())).toBe('GET /todos/stats');
    expect(matchCall('GET /todos/42', server)).toBe('GET /todos/:id');
  });

  it('a parameter in the call is not taken for a written segment of the route', () => {
    expect(matchCall('GET /todos/:id', ['GET /todos/stats'])).toBeNull();
  });

  it('needs the same method and the same number of segments', () => {
    expect(matchCall('PUT /todos/:id', server)).toBeNull();
    expect(matchCall('GET /todos/:id/comments', server)).toBeNull();
    expect(matchCall('GET /', server)).toBeNull();
    expect(matchCall('get /todos', server)).toBe('GET /todos');
  });

  it('passes over a query string and a closing slash', () => {
    expect(matchCall('GET /todos?done=true', server)).toBe('GET /todos');
    expect(matchCall('GET /todos/', server)).toBe('GET /todos');
  });

  it('of two routes that fit equally, takes the first listed', () => {
    expect(matchCall('GET /a/b', ['GET /:x/b', 'GET /a/:y'])).toBe('GET /:x/b');
    expect(matchCall('GET /a/b', ['GET /a/:y', 'GET /:x/b'])).toBe('GET /a/:y');
  });

  it('is null when the server lists nothing that fits', () => {
    expect(matchCall('GET /todos', [])).toBeNull();
    expect(matchCall('GET /nothing', server)).toBeNull();
  });
});

describe('matchInteractions', () => {
  const press = (calls: string[], more: Partial<InteractionEntry> = {}): InteractionEntry => ({
    key: 'mobile/src/TodoItem.tsx#TodoItem/Pressable/onPress',
    file: 'mobile/src/TodoItem.tsx',
    line: 12,
    component: 'TodoItem',
    element: 'Pressable',
    name: 'Delete',
    nameFrom: 'label',
    event: 'onPress',
    data: [],
    handler: 'onDelete',
    calls,
    unresolved: [],
    ...more,
  });
  const listed: RoutesOutput = { routes: [{ method: 'DELETE', path: '/todos/:id', handler: 'a#remove' }, { method: 'get', path: '/todos', handler: 'a#list' }], unresolved: [] };

  it('rewrites each call as the route the Routes adapter lists', () => {
    const [found] = matchInteractions([press(['DELETE /todos/:todoId', 'GET /todos'])], listed);
    expect(found.calls).toEqual(['DELETE /todos/:id', 'GET /todos']);
    expect(found.unresolved).toEqual([]);
  });

  it('keeps a call no route answers as written, and reports it', () => {
    const before = [{ file: 'mobile/src/TodoItem.tsx', line: 14, code: 'request(method, url)', why: 'the path is not a literal string' }];
    const [found] = matchInteractions([press(['GET /todos', 'POST /todos/:id/share'], { unresolved: before })], listed);
    expect(found.calls).toEqual(['GET /todos', 'POST /todos/:id/share']);
    expect(found.unresolved).toEqual([...before, { file: 'mobile/src/TodoItem.tsx', line: 12, code: 'POST /todos/:id/share', why: 'No route in the Routes adapter answers POST /todos/:id/share' }]);
  });

  it('two calls that lead to one route are listed once', () => {
    const [found] = matchInteractions([press(['DELETE /todos/:a', 'DELETE /todos/:b'])], listed);
    expect(found.calls).toEqual(['DELETE /todos/:id']);
  });

  it('with no Routes output, leaves every call as written and reports nothing', () => {
    const [found] = matchInteractions([press(['DELETE /todos/:todoId'])], undefined);
    expect(found.calls).toEqual(['DELETE /todos/:todoId']);
    expect(found.unresolved).toEqual([]);
  });

  it('with a Routes output that lists no routes, reports every call', () => {
    const [found] = matchInteractions([press(['GET /todos'])], { routes: [], unresolved: [] });
    expect(found.calls).toEqual(['GET /todos']);
    expect(found.unresolved.map((item) => item.code)).toEqual(['GET /todos']);
  });

  it('keeps everything else about the interaction, and does not change what it was given', () => {
    const given = [press(['DELETE /todos/:todoId']), press([], { key: 'other', name: 'Open' })];
    const copy = structuredClone(given);
    const found = matchInteractions(given, listed);
    expect(found).toEqual([{ ...copy[0], calls: ['DELETE /todos/:id'] }, copy[1]]);
    expect(given).toEqual(copy);
  });
});
