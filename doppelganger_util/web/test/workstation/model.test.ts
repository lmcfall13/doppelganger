import { describe, expect, it } from 'vitest';
import type { GraphNode } from '@doppelganger/extractor/schema';
import { visibleGraph, type CanvasEdge, type CanvasNode } from '../../src/workstation/graph/model';

const node = (id: string): CanvasNode => ({
  id,
  node: { package: 'server', file: 'a.ts', lines: [1, 2], owner: null, role: 'plain', phase: 'request' } satisfies GraphNode,
  label: id,
  folder: 'src',
});
const edge = (source: string, target: string): CanvasEdge => ({ id: `calls:${source}>${target}`, kind: 'calls', source, target });

const nodes = ['handler', 'service', 'store', 'other'].map(node);
const edges = [edge('handler', 'service'), edge('service', 'store'), edge('other', 'store')];

describe('what the canvas shows', () => {
  it('shows nothing until a feature is open', () => {
    expect(visibleGraph(nodes, edges, undefined, false)).toEqual({ nodes: [], edges: [] });
    expect(visibleGraph(nodes, edges, undefined, true)).toEqual({ nodes: [], edges: [] });
  });

  it("shows only the feature's subgraph and the edges inside it", () => {
    const shown = visibleGraph(nodes, edges, new Set(['handler', 'service', 'store']), false);
    expect(shown.nodes.map((item) => item.id)).toEqual(['handler', 'service', 'store']);
    expect(shown.edges.map((item) => item.id)).toEqual(['calls:handler>service', 'calls:service>store']);
  });

  it('shows everything with Show all', () => {
    expect(visibleGraph(nodes, edges, new Set(['handler']), true)).toEqual({ nodes, edges });
  });

  it("shows nothing for a feature that doesn't reach the server", () => {
    expect(visibleGraph(nodes, edges, new Set(), false)).toEqual({ nodes: [], edges: [] });
  });
});
