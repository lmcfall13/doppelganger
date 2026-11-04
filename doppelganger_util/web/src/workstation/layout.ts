export interface LayoutNode {
  id: string;
  width: number;
  height: number;
  /** Nodes sharing a group (a folder) are kept in one band of columns, so the group can be framed. */
  group?: string;
}

export interface LayoutEdge {
  id: string;
  source: string;
  target: string;
}

/** Top-left corner of each node, in absolute flow coordinates. */
export type Positions = Map<string, { x: number; y: number }>;

const COL_GAP = 48;
const ROW_GAP = 24;

/**
 * Places nodes left to right in the direction of their edges. Async and
 * self-contained so it can be replaced by an ELK layered layout with the
 * same signature.
 *
 * Groups are ranked by the edges between them (so `middleware → routes →
 * services → store`), then each group gets its own columns, ranked by the
 * edges inside it. Rows follow the average height of each node's callers.
 */
export async function layoutGraph(nodes: LayoutNode[], edges: LayoutEdge[]): Promise<Positions> {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const live = edges.filter(e => e.source !== e.target && byId.has(e.source) && byId.has(e.target));
  const groupOf = (id: string) => byId.get(id)!.group ?? '';

  const longestPath = (ids: string[], links: [string, string][]) => {
    const preds = new Map<string, string[]>(ids.map(id => [id, []]));
    for (const [a, b] of links) if (preds.has(a) && preds.has(b) && a !== b) preds.get(b)!.push(a);
    const rank = new Map<string, number>();
    const visit = (id: string, onStack: Set<string>): number => {
      if (rank.has(id)) return rank.get(id)!;
      if (onStack.has(id)) return 0;
      onStack.add(id);
      const r = Math.max(-1, ...preds.get(id)!.map(p => visit(p, onStack))) + 1;
      onStack.delete(id);
      rank.set(id, r);
      return r;
    };
    for (const id of [...ids].sort()) visit(id, new Set());
    return rank;
  };

  const groups = [...new Set(nodes.map(n => n.group ?? ''))];
  const groupRank = longestPath(
    groups,
    live.map(e => [groupOf(e.source), groupOf(e.target)]),
  );
  const innerRank = new Map<string, number>();
  for (const g of groups) {
    const members = nodes.filter(n => (n.group ?? '') === g).map(n => n.id);
    const inside = live.filter(e => groupOf(e.source) === g && groupOf(e.target) === g);
    for (const [id, r] of longestPath(members, inside.map(e => [e.source, e.target]))) innerRank.set(id, r);
  }

  const orderedGroups = [...groups].sort((a, b) => groupRank.get(a)! - groupRank.get(b)! || a.localeCompare(b));
  const column = new Map<string, number>();
  let start = 0;
  for (const g of orderedGroups) {
    const members = nodes.filter(n => (n.group ?? '') === g);
    let width = 0;
    for (const n of members) {
      const c = start + innerRank.get(n.id)!;
      column.set(n.id, c);
      width = Math.max(width, innerRank.get(n.id)! + 1);
    }
    start += width;
  }

  const columns: string[][] = [];
  for (const n of [...nodes].sort((a, b) => a.id.localeCompare(b.id))) {
    (columns[column.get(n.id)!] ??= []).push(n.id);
  }
  const colX: number[] = [];
  let x = 0;
  for (const ids of columns) {
    colX.push(x);
    x += Math.max(0, ...(ids ?? []).map(id => byId.get(id)!.width)) + COL_GAP;
  }

  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const e of live) {
    (preds.get(e.target) ?? preds.set(e.target, []).get(e.target)!).push(e.source);
    (succs.get(e.source) ?? succs.set(e.source, []).get(e.source)!).push(e.target);
  }

  const y = new Map<string, number>();
  const centre = (id: string) => y.get(id)! + byId.get(id)!.height / 2;
  const stack = (ids: string[], want: (id: string) => number) => {
    const sorted = [...ids].sort((a, b) => want(a) - want(b) || a.localeCompare(b));
    let floor = -Infinity;
    for (const id of sorted) {
      const top = Math.max(want(id) - byId.get(id)!.height / 2, floor);
      y.set(id, top);
      floor = top + byId.get(id)!.height + ROW_GAP;
    }
  };
  const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;

  let fallback = 0;
  for (const ids of columns) {
    if (!ids) continue;
    const want = new Map<string, number>();
    for (const id of ids) {
      const placed = (preds.get(id) ?? []).filter(p => y.has(p));
      want.set(id, placed.length ? mean(placed.map(centre)) : fallback);
      if (!placed.length) fallback += byId.get(id)!.height + ROW_GAP;
    }
    stack(ids, id => want.get(id)!);
  }

  // Sources (nothing points at them) sit level with what they lead to.
  for (const ids of columns) {
    if (!ids) continue;
    if (!ids.some(id => !(preds.get(id) ?? []).length && (succs.get(id) ?? []).length)) continue;
    stack(ids, id => {
      const out = succs.get(id) ?? [];
      return !(preds.get(id) ?? []).length && out.length ? mean(out.map(centre)) : centre(id);
    });
  }

  const minY = Math.min(0, ...y.values());
  const out: Positions = new Map();
  for (const n of nodes) out.set(n.id, { x: colX[column.get(n.id)!], y: y.get(n.id)! - minY });
  return out;
}
