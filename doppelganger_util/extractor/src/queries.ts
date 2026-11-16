import type { ClientPath, Graph } from './schema';

// Pure questions about a graph. Only type imports, so the page can use this
// module without bundling ts-morph.

/**
 * Every node a request to `entryId` can touch: the handler, everything it
 * reaches along `calls` and `next`, and the middleware that hands requests to
 * it (with what that middleware calls, but not the other routes it hands to).
 */
export function featureNodes(graph: Graph, entryId: string): Set<string> {
  const out = new Set<string>();
  if (!graph.nodes[entryId]) return out;

  const reach = (start: string, followNext: boolean) => {
    const stack = [start];
    while (stack.length) {
      const id = stack.pop()!;
      if (out.has(id) || !graph.nodes[id]) continue;
      out.add(id);
      stack.push(...(graph.calls[id] ?? []));
      if (followNext) stack.push(...(graph.next[id] ?? []));
    }
  };

  reach(entryId, true);
  for (const mw of handsInto(graph, entryId)) reach(mw, false);
  return out;
}

/** A feature's subgraph: everything reached from each route it calls. Unknown routes add nothing. */
export function featureSubgraph(graph: Graph, routes: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const route of routes) {
    const id = Object.keys(graph.nodes).find((node) => graph.nodes[node].entry === route);
    if (!id) continue;
    for (const node of featureNodes(graph, id)) out.add(node);
  }
  return out;
}

/** Nodes that hand the request on to `id` along `next`, directly or through other middleware. */
export function handsInto(graph: Graph, id: string): string[] {
  const out: string[] = [];
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const target = queue.shift()!;
    for (const [from, tos] of Object.entries(graph.next)) {
      if (seen.has(from) || !tos.includes(target) || !graph.nodes[from]) continue;
      seen.add(from);
      out.push(from);
      queue.push(from);
    }
  }
  return out;
}

export function parseEntry(entry: string): { method: string; path: string } {
  const at = entry.indexOf(' ');
  return { method: entry.slice(0, at).toUpperCase(), path: entry.slice(at + 1) };
}

/**
 * Matches a concrete request (`PATCH`, `/todos/t_2`) against a route entry
 * (`PATCH /todos/:id`). Returns the route params, or null if it doesn't match.
 */
export function matchEntry(entry: string, method: string, path: string): Record<string, string> | null {
  const route = parseEntry(entry);
  if (route.method !== method.toUpperCase()) return null;
  const want = route.path.split('/').filter(Boolean);
  const got = path.split('?')[0].split('/').filter(Boolean);
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = decodeURIComponent(got[i]);
    else if (want[i] !== got[i]) return null;
  }
  return params;
}

/** The handler node that serves `method path`, if the graph has one. */
export function findEntryNode(graph: Graph, method: string, path: string): { id: string; params: Record<string, string> } | null {
  for (const [id, node] of Object.entries(graph.nodes)) {
    if (!node.entry) continue;
    const params = matchEntry(node.entry, method, path);
    if (params) return { id, params };
  }
  return null;
}

/** One path for code reached from several places: a feature's triggers, or every button on a screen. */
export function mergePaths(paths: ClientPath[]): ClientPath {
  const merged: ClientPath = { nodes: {}, edges: [] };
  const seen = new Set<string>();
  for (const path of paths) {
    for (const [id, node] of Object.entries(path.nodes)) merged.nodes[id] ??= node;
    for (const edge of path.edges) {
      const key = `${edge.from}>${edge.to}>${edge.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.edges.push(edge);
    }
  }
  return merged;
}
