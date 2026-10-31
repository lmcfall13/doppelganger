import type { Graph, GraphNode, Role } from '@doppelganger/extractor/schema';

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

/** `handler`, `middleware`, `implements` or `plain`: the suffix of the node's `role-*` class. */
export type RoleFamily = 'handler' | 'middleware' | 'implements' | 'plain';

export function roleFamily(role: Role): RoleFamily {
  return role.startsWith('implements ') ? 'implements' : (role as RoleFamily);
}

/** What to call a node on screen: the route for handlers, otherwise the function name. */
export function nodeLabel(id: string, node: GraphNode | undefined): string {
  if (node?.entry) return node.entry;
  let name = id.slice(id.indexOf('#') + 1);
  if (node?.owner && name.startsWith(`${node.owner}.`)) name = name.slice(node.owner.length + 1);
  return name.replace(/›.*$/, '') || name;
}

/** The node's folder inside its package, e.g. `src/routes`. */
export function folderOf(node: GraphNode): string {
  const dir = node.file.split('/').slice(0, -1).join('/');
  return dir.startsWith(`${node.package}/`) ? dir.slice(node.package.length + 1) : dir;
}

export function fileRef(node: GraphNode): string {
  const [a, b] = node.lines;
  return b && b !== a ? `${node.file}:${a}–${b}` : `${node.file}:${a}`;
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

const METHOD_ORDER = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Handler nodes, grouped by path and then ordered GET, POST, PUT, PATCH, DELETE. */
export function entryNodes(graph: Graph): string[] {
  const key = (id: string) => {
    const { method, path } = parseEntry(graph.nodes[id].entry!);
    const base = path.replace(/\/:[^/]+/g, '');
    const rank = METHOD_ORDER.indexOf(method);
    return [base, rank < 0 ? METHOD_ORDER.length : rank, path] as const;
  };
  return Object.keys(graph.nodes)
    .filter(id => graph.nodes[id].entry)
    .sort((a, b) => {
      const [ab, am, ap] = key(a);
      const [bb, bm, bp] = key(b);
      return ab.localeCompare(bb) || am - bm || ap.localeCompare(bp);
    });
}
