import { describe, expect, it } from 'vitest';
import type { GraphNode } from '@doppelganger/extractor/schema';
import { tableFunctions, tableLayer, visibleGraph, type CanvasEdge, type CanvasNode, type TableUseByFunction } from '../../src/workstation/graph/model';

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

describe('the tables drawn beside the functions', () => {
  const use: TableUseByFunction = {
    list: { changes: [], reads: ['items', 'orders'] },
    cancel: { changes: ['items', 'stock'], reads: ['orders'] },
    edit: { changes: ['Items'], reads: [] },
    report: { changes: [], reads: ['invoices'] },
  };

  it('draws each table the shown functions use, with a line per function', () => {
    const layer = tableLayer(['list', 'cancel', 'helper'], use);
    expect(layer.tables.map((table) => table.id)).toEqual(['table:items', 'table:orders', 'table:stock']);
    expect(layer.edges).toEqual([
      { id: 'reads:list>table:items', source: 'list', target: 'table:items', kind: 'reads' },
      { id: 'reads:list>table:orders', source: 'list', target: 'table:orders', kind: 'reads' },
      { id: 'changes:cancel>table:items', source: 'cancel', target: 'table:items', kind: 'changes' },
      { id: 'changes:cancel>table:stock', source: 'cancel', target: 'table:stock', kind: 'changes' },
      { id: 'reads:cancel>table:orders', source: 'cancel', target: 'table:orders', kind: 'reads' },
    ]);
  });

  it('counts a table\'s functions across the whole server, not only the ones shown', () => {
    // `edit` is not shown, and writes the name in another case: it still counts as changing items.
    const items = tableLayer(['list'], use).tables.find((table) => table.id === 'table:items');
    expect(items).toEqual({ id: 'table:items', name: 'items', changedBy: 2, readBy: 1 });
  });

  it('draws no table for functions that use none', () => {
    expect(tableLayer(['helper'], use)).toEqual({ tables: [], edges: [] });
    expect(tableLayer(['list'], {})).toEqual({ tables: [], edges: [] });
  });

  it('finds every function that uses a table, whatever it does to it', () => {
    expect(tableFunctions('table:items', use)).toEqual(['cancel', 'edit', 'list']);
    expect(tableFunctions('table:invoices', use)).toEqual(['report']);
    expect(tableFunctions('table:nope', use)).toEqual([]);
  });
});
