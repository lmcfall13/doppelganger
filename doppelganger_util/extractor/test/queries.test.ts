import { readFileSync } from 'node:fs';
import { todoFixture } from '../src/config';
import { describe, expect, it } from 'vitest';
import { featureNodes, featureSubgraph, findEntryNode } from '../src/queries';
import type { AppGraph } from '../src/schema';

const graph: AppGraph = JSON.parse(readFileSync(todoFixture.graphFile, 'utf8'));

const entry = (route: string) => {
  const id = graph.routes.find((item) => `${item.method} ${item.path}` === route)?.handler;
  if (!id) throw new Error(`no handler for ${route}`);
  return id;
};

/** A node's short name: its route, or its function name without owner or closure mark. */
const short = (id: string) => {
  const node = graph.nodes[id];
  const route = graph.routes.find((item) => item.handler === id);
  if (route) return `${route.method} ${route.path}`;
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
  it('matches a concrete request against the routes and pulls out the params', () => {
    expect(findEntryNode(graph.routes, 'PATCH', '/todos/t_2')).toEqual({ id: entry('PATCH /todos/:id'), params: { id: 't_2' } });
    expect(findEntryNode(graph.routes, 'post', '/todos')?.id).toBe(entry('POST /todos'));
    expect(findEntryNode(graph.routes, 'POST', '/auth/register')).toBeNull();
  });
});
