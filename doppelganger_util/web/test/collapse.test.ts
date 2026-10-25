import { readFileSync } from 'node:fs';
import type { Graph } from '@doppelganger/extractor/schema';
import { describe, expect, it } from 'vitest';
import { allGroups, buildView, defaultExpanded } from '../src/collapse';

const graph: Graph = JSON.parse(readFileSync(new URL('../../graph.json', import.meta.url), 'utf8'));

const short = (id: string) => id.replace('dir:server/src/', '');

describe('the default view of the committed graph', () => {
  const view = buildView(graph, { expanded: defaultExpanded(graph), showSetup: false });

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
      'services calls×8 store',
    ]);
    expect(Object.fromEntries([...view.inside].map(([k, v]) => [short(k), v]))).toEqual({ services: 3, store: 2 });
  });

  it('counts the processes inside each box by role', () => {
    expect(view.groups.get('dir:server/src/store')).toMatchObject({ total: 9, roles: { implements: 8, plain: 1 } });
    expect(view.groups.get('pkg:server')!.total).toBe(23);
  });
});

describe('expanding and the setup toggle', () => {
  it('shows every process and keeps every edge when everything is expanded', () => {
    const view = buildView(graph, { expanded: allGroups(graph, true), showSetup: true });
    expect(view.processes).toHaveLength(29);
    expect(view.boxes).toEqual([]);
    expect(view.edges.reduce((n, e) => n + e.count, 0)).toBe(28);
  });

  it('opens one folder while its neighbours stay closed', () => {
    const expanded = new Set([...defaultExpanded(graph), 'dir:server/src/routes']);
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
