import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AppGraph } from '@doppelganger/extractor/schema';
import { replayOrder, replayPlan } from '../../src/workstation/replay';

const graph: AppGraph = JSON.parse(readFileSync(new URL('../../../extractor/test/fixtures/todo-app/.doppelganger/graph.json', import.meta.url), 'utf8'));
const id = (short: string) => {
  const found = Object.keys(graph.nodes).find((key) => key.endsWith(`#${short}`));
  if (!found) throw new Error(`no node ${short}`);
  return found;
};
const names = (ids: string[]) => ids.map((key) => key.slice(key.indexOf('#') + 1));

// What the recorder saw for T002, an empty title, and for a todo with a title.
const auth = { 'requireAuth›fn': 1, userIdForToken: 1, 'createSqliteStore.findUserById': 1 };
const counts = (shorts: Record<string, number>) => Object.fromEntries(Object.entries(shorts).map(([short, count]) => [id(short), count]));

describe('replaying a step', () => {
  it('stops where the request stopped: an empty title never reaches the service', () => {
    const plan = replayPlan(graph, { method: 'POST', path: '/todos' }, counts({ ...auth, "todoRoutes.post('/')": 1 }));
    expect(names(plan.visits)).toEqual(['requireAuth›fn', 'userIdForToken', 'createSqliteStore.findUserById', 'userIdForToken', 'requireAuth›fn', "todoRoutes.post('/')"]);
    expect(plan.hops.map((hop) => hop.kind)).toEqual(['calls', 'calls', 'return', 'return', 'next']);
  });

  it('goes all the way down when the request does, and comes back up', () => {
    const plan = replayPlan(graph, { method: 'POST', path: '/todos' }, counts({ ...auth, "todoRoutes.post('/')": 1, createTodo: 1, 'createSqliteStore.insertTodo': 1 }));
    expect(names(plan.visits).slice(5)).toEqual(["todoRoutes.post('/')", 'createTodo', 'createSqliteStore.insertTodo', 'createTodo', "todoRoutes.post('/')"]);
    expect(plan.hops.at(-1)).toMatchObject({ kind: 'return', edge: `calls:${id("todoRoutes.post('/')")}>${id('createTodo')}` });
  });

  it('matches a path written with a value from an earlier step', () => {
    const plan = replayPlan(graph, { method: 'DELETE', path: '/todos/{steps.0.body.id}' }, counts({ ...auth, "todoRoutes.delete('/:id')": 1 }));
    expect(plan.entry).toBe(id("todoRoutes.delete('/:id')"));
  });

  it('has nothing to replay when no handler ran', () => {
    expect(replayPlan(graph, { method: 'POST', path: '/todos' }, {}).visits).toEqual([]);
  });

  it('says the order in words, with returns marked', () => {
    const plan = replayPlan(graph, { method: 'POST', path: '/todos' }, counts({ ...auth, "todoRoutes.post('/')": 1 }));
    const short = (key: string) => key.slice(key.indexOf('#') + 1).replace(/^createSqliteStore\./, '');
    expect(replayOrder(plan, short)).toBe("requireAuth›fn → userIdForToken → findUserById ↩ userIdForToken ↩ requireAuth›fn → todoRoutes.post('/')");
  });
});
