import { readFileSync } from 'node:fs';
import { todoFixture } from '../src/config';
import { describe, expect, it } from 'vitest';
import { entriesOf, featureNodes, featureSubgraph, findEntryNode, functionTables, routesReaching, routeTables, tablesUsed, tableUsers } from '../src/queries';
import type { Graph } from '../src/schema';

const graph: Graph = JSON.parse(readFileSync(todoFixture.graphFile, 'utf8'));

const entry = (route: string) => {
  const id = Object.keys(graph.nodes).find((node) => graph.nodes[node].entry === route);
  if (!id) throw new Error(`no handler for ${route}`);
  return id;
};

/** A node's short name: its route, or its function name without owner or closure mark. */
const short = (id: string) => {
  const node = graph.nodes[id];
  if (node.entry) return node.entry;
  const name = id.slice(id.indexOf('#') + 1);
  return (node.owner && name.startsWith(`${node.owner}.`) ? name.slice(node.owner.length + 1) : name).replace(/›.*$/, '');
};
const labels = (ids: Set<string>) => [...ids].map(short).sort();

describe('featureNodes', () => {
  it('PATCH /todos/:id is the handler, what it calls, and requireAuth with its own calls', () => {
    expect(labels(featureNodes(graph, entry('PATCH /todos/:id')))).toEqual([
      'PATCH /todos/:id',
      'findOwnedTodo',
      'findTodo',
      'findUserById',
      'requireAuth',
      'setTodoDone',
      'toTodo',
      'updateTodo',
      'userIdForToken',
    ]);
  });

  it('POST /auth/login has no middleware in front of it', () => {
    expect(labels(featureNodes(graph, entry('POST /auth/login')))).toEqual([
      'POST /auth/login',
      'createUser',
      'findPasswordHash',
      'findUserByUsername',
      'hashPassword',
      'insertUser',
      'login',
      'setPasswordHash',
      'verifyPassword',
    ]);
  });

  it("does not follow requireAuth's next edges to the other routes", () => {
    const nodes = featureNodes(graph, entry('GET /todos'));
    for (const other of ['POST /todos', 'PATCH /todos/:id', 'DELETE /todos/:id']) {
      expect(nodes.has(entry(other))).toBe(false);
    }
  });

  it('is empty for an unknown node', () => {
    expect(featureNodes(graph, 'nope#nope').size).toBe(0);
  });
});

describe('featureSubgraph', () => {
  it('combines what each route reaches', () => {
    const login = featureNodes(graph, entry('POST /auth/login'));
    const list = featureNodes(graph, entry('GET /todos'));
    expect(featureSubgraph(graph, ['POST /auth/login', 'GET /todos'])).toEqual(new Set([...login, ...list]));
  });

  it('is empty for a feature with no routes, such as Log out', () => {
    expect(featureSubgraph(graph, []).size).toBe(0);
  });

  it('skips a route the graph does not have', () => {
    expect(featureSubgraph(graph, ['POST /nope', 'GET /todos'])).toEqual(featureNodes(graph, entry('GET /todos')));
  });
});

describe('findEntryNode', () => {
  it('matches a concrete request against node.entry and pulls out the params', () => {
    expect(findEntryNode(graph, 'PATCH', '/todos/t_2')).toEqual({ id: entry('PATCH /todos/:id'), params: { id: 't_2' } });
    expect(findEntryNode(graph, 'post', '/todos')?.id).toBe(entry('POST /todos'));
    expect(findEntryNode(graph, 'POST', '/auth/register')).toBeNull();
  });
});

describe('a handler that answers several routes', () => {
  // The same graph, with the PATCH handler answering PUT as well.
  const patch = entry('PATCH /todos/:id');
  const several: Graph = structuredClone(graph);
  several.nodes[patch].entries = ['PATCH /todos/:id', 'PUT /todos/:todoId'];

  it('entriesOf is every route it answers; one route for an ordinary handler; none for other functions', () => {
    expect(entriesOf(several.nodes[patch])).toEqual(['PATCH /todos/:id', 'PUT /todos/:todoId']);
    expect(entriesOf(graph.nodes[patch])).toEqual(['PATCH /todos/:id']);
    expect(entriesOf({})).toEqual([]);
    expect(entriesOf(graph.nodes['server/src/services/todoService.ts#setTodoDone'])).toEqual([]);
  });

  it('findEntryNode finds it by any of them, with that route\'s params', () => {
    expect(findEntryNode(several, 'PUT', '/todos/t_2')).toEqual({ id: patch, params: { todoId: 't_2' } });
    expect(findEntryNode(several, 'PATCH', '/todos/t_2')).toEqual({ id: patch, params: { id: 't_2' } });
    expect(findEntryNode(graph, 'PUT', '/todos/t_2')).toBeNull();
  });

  it('featureSubgraph finds it by any of them', () => {
    expect(featureSubgraph(several, ['PUT /todos/:todoId'])).toEqual(featureNodes(several, patch));
    expect(featureSubgraph(several, ['PUT /todos/:todoId']).size).toBeGreaterThan(1);
    expect(featureSubgraph(graph, ['PUT /todos/:todoId']).size).toBe(0);
  });
});

describe('who uses a table', () => {
  const node = (entry?: string) => ({ package: 'server', file: 'a.ts', lines: [1, 2] as [number, number], owner: null, role: 'plain' as const, phase: 'request' as const, ...(entry ? { entry } : {}) });
  const small: Graph = {
    root: '.',
    packages: ['server'],
    nodes: { auth: node(), pay: node('POST /pay'), move: node('POST /move'), save: node(), read: node(), boot: node() },
    calls: { pay: ['save', 'read'], move: ['save'], boot: ['save'] },
    next: { auth: ['pay', 'move'] },
    unresolved: {},
  };
  const uses = { auth: ['users'], save: ['Accounts', 'log'], read: ['accounts'], boot: ['accounts'] };
  const writes = { save: ['Accounts', 'log'], boot: ['accounts'] };

  it('gives each function the routes whose requests can run it, middleware included', () => {
    const reaching = routesReaching(small);
    expect(reaching.get('save')).toEqual(['POST /move', 'POST /pay']);
    expect(reaching.get('read')).toEqual(['POST /pay']);
    expect(reaching.get('auth')).toEqual(['POST /move', 'POST /pay']);
    expect(reaching.has('boot')).toBe(false);
  });

  it('splits the functions that change a table from the ones that only read it, in any case', () => {
    expect(tableUsers(small, uses, writes, 'accounts')).toEqual({
      changesKnown: true,
      changes: [{ id: 'boot', routes: [] }, { id: 'save', routes: ['POST /move', 'POST /pay'] }],
      reads: [{ id: 'read', routes: ['POST /pay'] }],
    });
  });

  it('lists every user as a reader when nothing says which uses are changes', () => {
    const users = tableUsers(small, uses, null, 'accounts');
    expect(users.changesKnown).toBe(false);
    expect(users.changes).toEqual([]);
    expect(users.reads.map((user) => user.id)).toEqual(['boot', 'read', 'save']);
  });

  it('gives each route the tables its request changes and the ones it only reads, middleware included', () => {
    expect(routeTables(small, uses, writes)).toEqual([
      { route: 'POST /move', id: 'move', changes: ['Accounts', 'log'], reads: ['users'] },
      { route: 'POST /pay', id: 'pay', changes: ['Accounts', 'log'], reads: ['accounts', 'users'] },
    ]);
    expect(routeTables(small, uses, null)[0]).toEqual({ route: 'POST /move', id: 'move', changes: [], reads: ['Accounts', 'log', 'users'] });
  });

  it('counts, per table, the functions that change it and the ones that only read it', () => {
    expect(tablesUsed(uses, writes)).toEqual([
      { table: 'Accounts', changedBy: 1, readBy: 0 },
      { table: 'accounts', changedBy: 1, readBy: 1 },
      { table: 'log', changedBy: 1, readBy: 0 },
      { table: 'users', changedBy: 0, readBy: 1 },
    ]);
  });

  it("splits each function's tables into the ones it changes and the ones it only reads", () => {
    expect(functionTables({ ...uses, both: ['users', 'log'], none: [] }, { ...writes, both: ['log'] })).toEqual({
      auth: { changes: [], reads: ['users'] },
      boot: { changes: ['accounts'], reads: [] },
      both: { changes: ['log'], reads: ['users'] },
      read: { changes: [], reads: ['accounts'] },
      save: { changes: ['Accounts', 'log'], reads: [] },
    });
    // When nothing says which uses are changes, every table is a read.
    expect(functionTables(uses, null).save).toEqual({ changes: [], reads: ['Accounts', 'log'] });
  });
});
