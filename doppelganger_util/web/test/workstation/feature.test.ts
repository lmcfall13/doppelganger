import { describe, expect, it } from 'vitest';
import { entryNodes, featureNodes, findEntryNode, nodeLabel } from '../../src/workstation/feature';
import { entry, graph } from './fixture';

const labels = (ids: Set<string>) => [...ids].map(id => nodeLabel(id, graph.nodes[id])).sort();

describe('featureNodes', () => {
  it('PATCH /todos/:id is the handler, what it calls, and requireAuth with its own calls', () => {
    const nodes = featureNodes(graph, entry('PATCH /todos/:id'));
    expect(nodes.size).toBe(9);
    expect(labels(nodes)).toEqual([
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
    const nodes = featureNodes(graph, entry('POST /auth/login'));
    expect(nodes.size).toBe(5);
    expect(labels(nodes)).toEqual(['POST /auth/login', 'createUser', 'findUserByUsername', 'insertUser', 'login']);
  });

  it("does not follow requireAuth's next edges to the other routes", () => {
    const nodes = featureNodes(graph, entry('GET /todos'));
    for (const other of ['POST /todos', 'PATCH /todos/:id', 'DELETE /todos/:id']) expect(nodes.has(entry(other))).toBe(false);
  });

  it('only ever contains request-phase nodes on the fixture', () => {
    for (const id of entryNodes(graph)) {
      for (const n of featureNodes(graph, id)) expect(graph.nodes[n].phase).toBe('request');
    }
  });

  it('is empty for an unknown node', () => {
    expect(featureNodes(graph, 'nope#nope').size).toBe(0);
  });
});

describe('findEntryNode', () => {
  it('matches a concrete request against node.entry and pulls out the params', () => {
    expect(findEntryNode(graph, 'PATCH', '/todos/t_2')).toEqual({ id: entry('PATCH /todos/:id'), params: { id: 't_2' } });
    expect(findEntryNode(graph, 'post', '/todos')?.id).toBe(entry('POST /todos'));
    expect(findEntryNode(graph, 'POST', '/auth/register')).toBeNull();
  });
});
