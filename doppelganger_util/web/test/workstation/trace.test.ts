import { describe, expect, it } from 'vitest';
import { featureNodes, parseEntry } from '@doppelganger/extractor/queries';
import { entryNodes, nodeLabel } from '../../src/workstation/labels';
import { TESTS } from '../../src/workstation/features.data';
import { createMockBackend } from '../../src/workstation/mockBackend';
import { buildTrace, hopBetween, type Trace } from '../../src/workstation/trace';
import { fillPath, type TraceResult } from '../../src/workstation/types';
import { entry, graph } from './fixture';

/** Every consecutive pair is a real `calls` or `next` edge (or a return along `calls`), inside the feature. */
function expectRealEdges(trace: Trace, entryId: string) {
  const inFeature = featureNodes(graph, entryId);
  for (const id of trace.steps) expect(inFeature, `${id} is outside the feature`).toContain(id);
  for (let i = 1; i < trace.steps.length; i++) {
    const [a, b] = [trace.steps[i - 1], trace.steps[i]];
    expect(hopBetween(graph, a, b), `${a} → ${b}`).not.toBeNull();
  }
}

const names = (t: Trace) => t.steps.map(id => nodeLabel(id, graph.nodes[id]));

describe('buildTrace', () => {
  it('walks every feature along real edges', () => {
    for (const id of entryNodes(graph)) {
      const trace = buildTrace(graph, id, 'ok');
      expect(trace.steps.length).toBeGreaterThan(0);
      expectRealEdges(trace, id);
    }
  });

  it('goes through the middleware, hands off with next, and returns to each caller', () => {
    expect(names(buildTrace(graph, entry('PATCH /todos/:id'), '200 updated'))).toEqual([
      'requireAuth',
      'userIdForToken',
      'findUserById',
      'userIdForToken',
      'requireAuth',
      'PATCH /todos/:id',
      'setTodoDone',
      'findOwnedTodo',
      'findTodo',
      'toTodo',
      'findTodo',
      'findOwnedTodo',
      'setTodoDone',
      'updateTodo',
      'setTodoDone',
      'PATCH /todos/:id',
    ]);
  });

  it('stops where the request ends and unwinds to the handler', () => {
    const trace = buildTrace(graph, entry('PATCH /todos/:id'), '404 missing or not yours', { halt: { at: 'findOwnedTodo' } });
    expect(trace.label).toBe('404 missing or not yours');
    expect(names(trace).slice(-4)).toEqual(['findTodo', 'findOwnedTodo', 'setTodoDone', 'PATCH /todos/:id']);
    expect(names(trace)).not.toContain('updateTodo');
    expectRealEdges(trace, entry('PATCH /todos/:id'));
  });

  it('stops at the middleware without a next edge when there is no token', () => {
    const trace = buildTrace(graph, entry('GET /todos'), '401 no token', { halt: { at: 'requireAuth', early: true } });
    expect(names(trace)).toEqual(['requireAuth']);
  });

  it('skips calls the request does not make', () => {
    const trace = buildTrace(graph, entry('POST /auth/login'), '200 signed in', { skip: ['createUser'] });
    expect(names(trace)).toEqual(['POST /auth/login', 'login', 'findUserByUsername', 'login', 'POST /auth/login']);
  });
});

describe('mock backend traces', () => {
  it('every test request produces a trace made only of real edges', async () => {
    for (const t of TESTS) {
      const backend = createMockBackend(() => graph);
      const { method, path } = parseEntry(graph.nodes[t.node].entry!);
      const res = (await backend.request(method, fillPath(path, t.request.params), {
        token: t.request.auth ? backend.demoToken : null,
        body: t.request.body,
      })) as TraceResult;
      expect(res.trace.steps.length, t.id).toBeGreaterThan(0);
      expect(res.trace.label, t.id).toMatch(/^\d{3} /);
      expectRealEdges(res.trace, t.node);
      if (res.stopAt) expect(res.trace.steps).toContain(res.stopAt);
    }
  });

  it('a request with no handler node in the graph gets an empty trace', async () => {
    const backend = createMockBackend(() => graph);
    const res = (await backend.request('POST', '/auth/register', { body: { username: 'tim', password: 'x' } })) as TraceResult;
    expect(res.trace.steps).toEqual([]);
    expect(res.reply?.code).toBe(201);
  });
});
