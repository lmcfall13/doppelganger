import type { FeatureKey, Graph, Proposal } from '@doppelganger/extractor/schema';
import type { AnnotationRow, SelectionRow } from '../store/knowledge';

// Keeps explanations true to the code, by the rules in vault/Decisions/0023:
// - same node, different fingerprint: the code was edited, so the annotation is marked check
// - node gone, and exactly one node in the feature has its fingerprint: it was renamed or
//   moved, so the annotation moves across
// - node gone otherwise, or no longer in the feature's subgraph: stale
// - a selection whose node is gone: check
// - an approved proposal whose additions exist and whose removals are gone: done
// Pure, and gives the same answer however often it runs on the same input.

export interface ReconcileInput {
  annotations: AnnotationRow[];
  selections: SelectionRow[];
  proposals: Proposal[];
  graph: Graph;
  fingerprints: Record<string, string>;
  /** Each feature's subgraph as it is now. A feature missing here has none. */
  subgraphs: Map<FeatureKey, Set<string>>;
}

export interface ReconcileResult {
  /** Annotations that changed. `from` is the node they were stored under. */
  annotations: { from: string; row: AnnotationRow }[];
  selections: SelectionRow[];
  proposals: Proposal[];
}

const LIVE: Proposal['status'][] = ['open', 'approved'];

export function reconcile(input: ReconcileInput): ReconcileResult {
  const { graph, fingerprints } = input;
  const exists = (node: string) => node in graph.nodes;
  const ghosts = ghostsByFeature(input.proposals);
  const ghostOf = (feature: FeatureKey, node: string) => ghosts.get(feature)?.has(node) ?? false;

  const result: ReconcileResult = { annotations: [], selections: [], proposals: [] };
  const moves = new Map<FeatureKey, Map<string, string>>();

  const byFeature = new Map<FeatureKey, AnnotationRow[]>();
  for (const row of input.annotations) byFeature.set(row.feature, [...(byFeature.get(row.feature) ?? []), row]);

  for (const [feature, rows] of byFeature) {
    const subgraph = input.subgraphs.get(feature) ?? new Set<string>();
    const taken = new Set(rows.map((row) => row.node));
    for (const row of rows) {
      let next: AnnotationRow = row;
      if (!exists(row.node)) {
        if (ghostOf(feature, row.node)) {
          next = { ...row, status: 'ok' };
        } else {
          const candidates = row.fingerprint
            ? [...subgraph].filter((node) => !taken.has(node) && fingerprints[node] === row.fingerprint)
            : [];
          if (candidates.length === 1) {
            next = { ...row, node: candidates[0], status: 'ok' };
            taken.add(candidates[0]);
            if (!moves.has(feature)) moves.set(feature, new Map());
            moves.get(feature)!.set(row.node, candidates[0]);
          } else {
            next = { ...row, status: 'stale' };
          }
        }
      } else if (!subgraph.has(row.node)) {
        next = { ...row, status: 'stale' };
      } else if (row.fingerprint && fingerprints[row.node] && fingerprints[row.node] !== row.fingerprint) {
        next = { ...row, status: 'check' };
      } else {
        next = { ...row, status: 'ok' };
      }
      if (next.node !== row.node || next.status !== row.status) result.annotations.push({ from: row.node, row: next });
    }
  }

  for (const selection of input.selections) {
    const moved = moves.get(selection.feature);
    const rename = (node: string) => moved?.get(node) ?? node;
    const nodes = selection.nodes.map(rename);
    const edges = selection.edges.map((edge) => ({ from: rename(edge.from), to: rename(edge.to) }));
    const referenced = [...nodes, ...edges.flatMap((edge) => [edge.from, edge.to])];
    const status = referenced.every((node) => exists(node) || ghostOf(selection.feature, node)) ? 'ok' : 'check';
    const next = { ...selection, nodes, edges, status } satisfies SelectionRow;
    if (JSON.stringify(next) !== JSON.stringify(selection)) result.selections.push(next);
  }

  for (const proposal of input.proposals) {
    if (proposal.status === 'approved' && proposalMatches(proposal, graph)) result.proposals.push({ ...proposal, status: 'done' });
  }
  return result;
}

/** Whether the graph now holds what the proposal adds and no longer holds what it removes. */
export function proposalMatches(proposal: Proposal, graph: Graph): boolean {
  const hasEdge = (from: string, to: string, kind: 'calls' | 'next') => graph[kind][from]?.includes(to) ?? false;
  return (
    proposal.nodes.every((node) => (node.change === 'add') === node.id in graph.nodes) &&
    proposal.edges.every((edge) => (edge.change === 'add') === hasEdge(edge.from, edge.to, edge.kind))
  );
}

/** The nodes that open or approved proposals add, per feature. They can be annotated before they exist. */
export function ghostsByFeature(proposals: Proposal[]): Map<FeatureKey, Set<string>> {
  const out = new Map<FeatureKey, Set<string>>();
  for (const proposal of proposals) {
    if (!LIVE.includes(proposal.status) || !proposal.feature) continue;
    for (const node of proposal.nodes) {
      if (node.change !== 'add') continue;
      if (!out.has(proposal.feature)) out.set(proposal.feature, new Set());
      out.get(proposal.feature)!.add(node.id);
    }
  }
  return out;
}
