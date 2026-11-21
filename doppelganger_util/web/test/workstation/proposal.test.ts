import { describe, expect, it } from 'vitest';
import type { GraphNode, Proposal } from '@doppelganger/extractor/schema';
import type { CanvasEdge, CanvasNode } from '../../src/workstation/graph/model';
import { reviseProposal, withProposals } from '../../src/workstation/graph/proposal';

const node = (id: string): CanvasNode => ({ id, label: id, folder: 'services', node: { package: 'server', file: 'server/src/services/a.ts', lines: [1, 2], owner: null, role: 'plain', phase: 'request' } as GraphNode });
const edge = (source: string, target: string): CanvasEdge => ({ id: `calls:${source}>${target}`, kind: 'calls', source, target });

const GHOST = 'server/src/services/a.ts#validateTitle';
const proposal: Proposal = {
  id: 'p1',
  feature: 'f',
  scope: null,
  status: 'open',
  nodes: [
    { id: GHOST, name: 'validateTitle', file: 'server/src/services/a.ts', change: 'add' },
    { id: 'old', name: 'old', file: 'server/src/services/a.ts', change: 'remove' },
  ],
  edges: [
    { from: 'handler', to: GHOST, kind: 'calls', change: 'add' },
    { from: 'handler', to: 'old', kind: 'calls', change: 'remove' },
  ],
};

describe('drawing proposals over the graph', () => {
  it('adds ghosts and their edges, and marks removals without taking them away', () => {
    const overlay = withProposals([node('handler'), node('old')], [edge('handler', 'old')], [proposal]);
    expect(overlay.nodes.map((n) => n.id)).toEqual(['handler', 'old', GHOST]);
    expect(overlay.nodes[2]).toMatchObject({ label: 'validateTitle', folder: 'src/services' });
    expect([...overlay.nodeMarks]).toEqual([[GHOST, 'add'], ['old', 'remove']]);
    expect([...overlay.edgeMarks]).toEqual([[`calls:handler>${GHOST}`, 'add'], ['calls:handler>old', 'remove']]);
    expect(overlay.edges.map((e) => e.id)).toEqual(['calls:handler>old', `calls:handler>${GHOST}`]);
  });

  it('leaves cancelled and done proposals out', () => {
    const overlay = withProposals([node('handler')], [], [{ ...proposal, status: 'cancelled' }, { ...proposal, id: 'p2', status: 'done' }]);
    expect(overlay.nodes).toHaveLength(1);
    expect(overlay.nodeMarks.size).toBe(0);
  });
});

describe('revising a proposal', () => {
  it('renames a ghost and moves its edges with it', () => {
    expect(reviseProposal(proposal, { nodes: new Set(), edges: new Set() }, new Map([[GHOST, 'checkTitle']]))).toEqual({
      nodes: [{ change: 'add', name: 'checkTitle', file: 'server/src/services/a.ts' }, { change: 'remove', id: 'old' }],
      edges: [
        { from: 'handler', to: 'server/src/services/a.ts#checkTitle', kind: 'calls', change: 'add' },
        { from: 'handler', to: 'old', kind: 'calls', change: 'remove' },
      ],
    });
  });

  it('drops a node together with the edges that only made sense with it', () => {
    const revised = reviseProposal(proposal, { nodes: new Set(['old']), edges: new Set() }, new Map());
    expect(revised.nodes).toEqual([{ change: 'add', name: 'validateTitle', file: 'server/src/services/a.ts' }]);
    expect(revised.edges).toEqual([{ from: 'handler', to: GHOST, kind: 'calls', change: 'add' }]);
  });

  it('drops a single edge by its place in the list', () => {
    expect(reviseProposal(proposal, { nodes: new Set(), edges: new Set([0]) }, new Map()).edges).toEqual([{ from: 'handler', to: 'old', kind: 'calls', change: 'remove' }]);
  });
});
