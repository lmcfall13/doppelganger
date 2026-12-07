import { findEntryNode } from '@doppelganger/extractor/queries';
import type { AppGraph } from '@doppelganger/extractor/schema';

// Replaying one step of a test: the order in which the data went through the code.
// Which functions ran comes from the run itself; the order between them comes from
// the graph's edges, because the run only says what ran and how often.

export type HopKind = 'calls' | 'next' | 'return';

export interface Hop {
  from: string;
  to: string;
  kind: HopKind;
  /** The canvas edge the data travels along. A return travels a calls edge backwards. */
  edge: string;
}

export interface ReplayPlan {
  /** The route's handler, if the request matched one. */
  entry: string | null;
  /** Every function that ran, as graph nodes. */
  ran: Set<string>;
  /** The functions in the order the data reached them, returns included. */
  visits: string[];
  hops: Hop[];
}

export function replayPlan(graph: AppGraph, request: { method: string; path: string }, counts: Record<string, number>): ReplayPlan {
  const ran = new Set(Object.keys(counts).filter((id) => graph.nodes[id]));
  const entry = findEntryNode(graph.routes, request.method, request.path)?.id ?? null;
  if (!entry || !ran.has(entry)) return { entry, ran, visits: [], hops: [] };

  // The middleware that handed the request on, back to the first one that ran.
  const chain = [entry];
  for (;;) {
    const before = [...ran].find((id) => !chain.includes(id) && graph.next[id]?.includes(chain[0]));
    if (!before) break;
    chain.unshift(before);
  }

  const visits: string[] = [chain[0]];
  const visit = (id: string, stack: string[]) => {
    for (const callee of graph.calls[id] ?? []) {
      if (!ran.has(callee) || stack.includes(callee)) continue;
      visits.push(callee);
      visit(callee, [...stack, callee]);
      visits.push(id);
    }
  };
  chain.forEach((id, index) => {
    visit(id, [id]);
    if (index < chain.length - 1) visits.push(chain[index + 1]);
  });

  const hops: Hop[] = [];
  for (let i = 1; i < visits.length; i++) {
    const from = visits[i - 1];
    const to = visits[i];
    if (graph.calls[from]?.includes(to)) hops.push({ from, to, kind: 'calls', edge: `calls:${from}>${to}` });
    else if (graph.next[from]?.includes(to)) hops.push({ from, to, kind: 'next', edge: `next:${from}>${to}` });
    else hops.push({ from, to, kind: 'return', edge: `calls:${to}>${from}` });
  }
  return { entry, ran, visits, hops };
}

/** The order in words, such as "requireAuth → userIdForToken ↩ requireAuth → POST /todos". */
export function replayOrder(plan: ReplayPlan, label: (id: string) => string): string {
  if (plan.visits.length === 0) return '';
  return plan.hops.reduce((text, hop) => `${text} ${hop.kind === 'return' ? '↩' : '→'} ${label(hop.to)}`, label(plan.visits[0]));
}
