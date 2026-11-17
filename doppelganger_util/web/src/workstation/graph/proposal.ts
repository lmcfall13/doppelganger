import type { GraphNode, Proposal } from '@doppelganger/extractor/schema';
import { folderOf } from '../../collapse';
import { edgeId, type CanvasEdge, type CanvasNode } from './model';
import type { ProposalMark } from './nodes';

// Proposals drawn over the graph (vault/Specs/Agent Tools and Storage Spec.md).
// They never change the graph: an added node is a ghost until the code has it, and a
// removed node or edge stays where it is, marked, until the code no longer has it.

export interface ProposalOverlay {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  nodeMarks: Map<string, ProposalMark>;
  edgeMarks: Map<string, ProposalMark>;
}

const LIVE: Proposal['status'][] = ['open', 'approved'];

/** The visible graph with every live proposal of the feature drawn over it. */
export function withProposals(nodes: CanvasNode[], edges: CanvasEdge[], proposals: Proposal[]): ProposalOverlay {
  const nodeMarks = new Map<string, ProposalMark>();
  const edgeMarks = new Map<string, ProposalMark>();
  const outNodes = [...nodes];
  const outEdges = [...edges];
  const shown = new Set(nodes.map((node) => node.id));
  const shownEdges = new Set(edges.map((edge) => edge.id));

  for (const proposal of proposals.filter((p) => LIVE.includes(p.status))) {
    for (const node of proposal.nodes) {
      if (node.change === 'remove') {
        if (shown.has(node.id)) nodeMarks.set(node.id, 'remove');
        continue;
      }
      if (shown.has(node.id)) continue;
      const ghost: GraphNode = { package: node.file.split('/')[0] ?? '', file: node.file, lines: [0, 0], owner: null, role: 'plain', phase: 'request' };
      outNodes.push({ id: node.id, node: ghost, label: node.name.split('.').pop() ?? node.name, folder: folderOf(ghost) });
      shown.add(node.id);
      nodeMarks.set(node.id, 'add');
    }
    for (const edge of proposal.edges) {
      const id = edgeId(edge.kind, edge.from, edge.to);
      if (edge.change === 'remove') {
        if (shownEdges.has(id)) edgeMarks.set(id, 'remove');
        continue;
      }
      if (!shownEdges.has(id) && shown.has(edge.from) && shown.has(edge.to)) {
        outEdges.push({ id, kind: edge.kind, source: edge.from, target: edge.to });
        shownEdges.add(id);
      }
      if (shownEdges.has(id)) edgeMarks.set(id, 'add');
    }
  }
  return { nodes: outNodes, edges: outEdges, nodeMarks, edgeMarks };
}

/** What the API takes to revise a proposal: nodes as add {name, file} or remove {id}, and edges. */
export interface ProposalInput {
  nodes: ({ change: 'add'; name: string; file: string } | { change: 'remove'; id: string })[];
  edges: Proposal['edges'];
}

/**
 * The user's edits to an open proposal: items dropped, and ghost nodes renamed. Dropping a
 * node drops the edges that only made sense with it, and renaming a ghost moves its edges.
 */
export function reviseProposal(proposal: Proposal, drop: { nodes: Set<string>; edges: Set<number> }, renames: Map<string, string>): ProposalInput {
  const newId = new Map<string, string>();
  const nodes: ProposalInput['nodes'] = [];
  for (const node of proposal.nodes) {
    if (drop.nodes.has(node.id)) continue;
    if (node.change === 'remove') {
      nodes.push({ change: 'remove', id: node.id });
      continue;
    }
    const name = renames.get(node.id)?.trim() || node.name;
    newId.set(node.id, `${node.file}#${name}`);
    nodes.push({ change: 'add', name, file: node.file });
  }
  const dropped = new Set(drop.nodes);
  const edges = proposal.edges
    .filter((edge, index) => !drop.edges.has(index))
    // An edge to or from a dropped ghost has nothing to attach to; a removal that came
    // with a dropped node removal goes with it.
    .filter((edge) => !(dropped.has(edge.from) || dropped.has(edge.to)))
    .map((edge) => ({ ...edge, from: newId.get(edge.from) ?? edge.from, to: newId.get(edge.to) ?? edge.to }));
  return { nodes, edges };
}
