import type { Graph } from '@doppelganger/extractor/schema';
import { featureNodes } from '@doppelganger/extractor/queries';
import { nodeLabel } from './labels';

/** One request's path through the code: node IDs in the order the request visits them. */
export interface Trace {
  steps: string[];
  /** What happened, e.g. "200 updated" or "404 missing or not yours". */
  label: string;
}

/** How the request gets from one step to the next. `return` walks a `calls` edge backwards. */
export type Hop = 'calls' | 'next' | 'return';

export function hopBetween(graph: Graph, from: string, to: string): Hop | null {
  if (graph.calls[from]?.includes(to)) return 'calls';
  if (graph.next[from]?.includes(to)) return 'next';
  if (graph.calls[to]?.includes(from)) return 'return';
  return null;
}

/** The React Flow edge a hop travels along, and whether the dot moves against its arrow. */
export function hopEdge(graph: Graph, from: string, to: string): { id: string; reverse: boolean } | null {
  const hop = hopBetween(graph, from, to);
  if (hop === 'calls' || hop === 'next') return { id: edgeId(hop, from, to), reverse: false };
  if (hop === 'return') return { id: edgeId('calls', to, from), reverse: true };
  return null;
}

export type EdgeKind = 'calls' | 'next';

export const edgeId = (kind: EdgeKind, source: string, target: string) => `${kind}:${source}>${target}`;

export interface TraceBranch {
  /**
   * The function that ends the request: its own calls still run, then the
   * request unwinds back to the handler (or middleware) it is in. With
   * `early`, it stops on arrival without calling anything.
   */
  halt?: { at: string; early?: boolean };
  /** Functions this request does not call, even though the graph says it can. */
  skip?: string[];
}

/**
 * Walks a feature the way a request runs it: through each middleware (and
 * back from what it calls), along `next` to the handler, then depth first
 * along `calls`, returning to the caller after each call. Every consecutive
 * pair of steps is a `calls`, `next` or return edge inside `featureNodes`.
 *
 * `halt` and `skip` name functions as shown on screen (e.g. `findOwnedTodo`),
 * or by full node ID.
 */
export function buildTrace(graph: Graph, entryId: string, label: string, branch: TraceBranch = {}): Trace {
  const inFeature = featureNodes(graph, entryId);
  if (!inFeature.size) return { steps: [], label };

  const is = (id: string, name: string) => id === name || nodeLabel(id, graph.nodes[id]) === name;
  const isHalt = (id: string) => !!branch.halt && is(id, branch.halt.at);
  const isSkipped = (id: string) => !!branch.skip?.some(name => is(id, name));

  const chain = [entryId];
  for (;;) {
    const head = chain[0];
    const prev = [...inFeature].find(id => !chain.includes(id) && graph.next[id]?.includes(head));
    if (!prev) break;
    chain.unshift(prev);
  }

  const steps: string[] = [chain[0]];
  let halted = false;

  const visit = (id: string, stack: string[]) => {
    if (isHalt(id) && branch.halt!.early) {
      halted = true;
      return;
    }
    for (const callee of graph.calls[id] ?? []) {
      if (!inFeature.has(callee) || stack.includes(callee) || isSkipped(callee)) continue;
      steps.push(callee);
      visit(callee, [...stack, callee]);
      steps.push(id);
      if (halted) return;
    }
    if (isHalt(id)) halted = true;
  };

  for (let i = 0; i < chain.length; i++) {
    visit(chain[i], [chain[i]]);
    if (halted || i === chain.length - 1) break;
    steps.push(chain[i + 1]);
  }
  return { steps, label };
}

/** Feature nodes in the order a full, successful request first reaches them. */
export function featureOrder(graph: Graph, entryId: string): string[] {
  const order = [...new Set(buildTrace(graph, entryId, '').steps)];
  for (const id of featureNodes(graph, entryId)) if (!order.includes(id)) order.push(id);
  return order;
}
