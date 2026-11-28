import { readFileSync } from 'node:fs';
import type { Graph } from '@doppelganger/extractor/schema';
import { describe, expect, it } from 'vitest';
import { buildView, expandedAt } from '../src/collapse';

const graph: Graph = JSON.parse(readFileSync(new URL('../../extractor/test/fixtures/todo-app/.doppelganger/graph.json', import.meta.url), 'utf8'));

const short = (id: string) => id.replace('dir:server/src/', '');

describe('the lever at folder', () => {
  const view = buildView(graph, { expanded: expandedAt(graph, 'folder', false), showSetup: false });

  it('shows the server package open, its folders closed, and setup hidden', () => {
    expect(view.frames).toEqual(['app', 'pkg:server']);
    expect(view.boxes.map(short)).toEqual(['middleware', 'routes', 'services', 'store']);
    expect(view.processes).toEqual([]);
  });

  it('merges edges the way the spec draws the folder view', () => {
    const edges = view.edges.map((e) => `${short(e.from)} ${e.kind}×${e.count} ${short(e.to)}`);
    expect(edges.sort()).toEqual([
      'middleware calls×1 services',
      'middleware next×4 routes',
      'routes calls×5 services',
      'services calls×10 store',
    ]);
    expect(Object.fromEntries([...view.inside].map(([k, v]) => [short(k), v]))).toEqual({ services: 6, store: 2 });
  });

  it('counts the processes inside each box by role', () => {
    expect(view.groups.get('dir:server/src/store')).toMatchObject({ total: 11, roles: { implements: 10, plain: 1 } });
    expect(view.groups.get('pkg:server')!.total).toBe(27);
  });
});

describe('the other lever positions and single groups', () => {
  it('starts at process: every request process on screen, nothing collapsed', () => {
    const view = buildView(graph, { expanded: expandedAt(graph, 'process', false), showSetup: false });
    expect(view.processes).toHaveLength(27);
    expect(view.boxes).toEqual([]);
  });

  it('folds everything into one app box at app, and one package box at package', () => {
    const app = buildView(graph, { expanded: expandedAt(graph, 'app', false), showSetup: false });
    expect(app.frames).toEqual([]);
    expect(app.boxes).toEqual(['app']);
    expect(app.inside.get('app')).toBe(28);
    const pkg = buildView(graph, { expanded: expandedAt(graph, 'package', false), showSetup: false });
    expect(pkg.boxes).toEqual(['pkg:server']);
  });

  it('shows owners as boxes at owner, with owner-less processes as cards', () => {
    const view = buildView(graph, { expanded: expandedAt(graph, 'owner', false), showSetup: false });
    expect(view.boxes).toEqual([
      'own:server/src/middleware#requireAuth',
      'own:server/src/routes#authRoutes',
      'own:server/src/routes#todoRoutes',
      'own:server/src/store#createSqliteStore',
    ]);
    expect(view.processes).toHaveLength(11);
  });

  it('keeps every edge with everything open and setup shown', () => {
    const view = buildView(graph, { expanded: expandedAt(graph, 'process', true), showSetup: true });
    expect(view.processes).toHaveLength(34);
    expect(view.boxes).toEqual([]);
    expect(view.edges.reduce((n, e) => n + e.count, 0)).toBe(34);
  });

  it('opens one folder while its neighbours stay closed', () => {
    const expanded = new Set([...expandedAt(graph, 'folder', false), 'dir:server/src/routes']);
    const view = buildView(graph, { expanded, showSetup: false });
    expect(view.frames).toContain('dir:server/src/routes');
    expect(view.boxes).toEqual([
      'dir:server/src/middleware',
      'own:server/src/routes#authRoutes',
      'own:server/src/routes#todoRoutes',
      'dir:server/src/services',
      'dir:server/src/store',
    ]);
    const next = view.edges.filter((e) => e.kind === 'next');
    expect(next).toEqual([
      { id: 'next:dir:server/src/middleware->own:server/src/routes#todoRoutes', from: 'dir:server/src/middleware', to: 'own:server/src/routes#todoRoutes', kind: 'next', count: 4 },
    ]);
  });
});
