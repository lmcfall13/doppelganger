import type { Graph } from './schema';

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
    const id = Object.keys(graph.nodes).find((node) => entriesOf(graph.nodes[node]).includes(route));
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

/** Every route a node answers: usually one. */
export function entriesOf(node: { entry?: string; entries?: string[] }): string[] {
  return node.entries ?? (node.entry ? [node.entry] : []);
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
    for (const entry of entriesOf(node)) {
      const params = matchEntry(entry, method, path);
      if (params) return { id, params };
    }
  }
  return null;
}

/** For every function, the routes whose requests can run it, sorted. A function no route reaches is left out. */
export function routesReaching(graph: Graph): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const [id, node] of Object.entries(graph.nodes)) {
    const entries = entriesOf(node);
    if (!entries.length) continue;
    for (const reached of featureNodes(graph, id)) {
      const routes = found.get(reached) ?? new Set<string>();
      for (const entry of entries) routes.add(entry);
      found.set(reached, routes);
    }
  }
  return new Map([...found].map(([id, routes]) => [id, [...routes].sort()]));
}

/** One function that uses a table, and the routes whose requests can run it (none for start-up code). */
export interface TableUser {
  id: string;
  routes: string[];
}

export interface TableUsers {
  /** Functions whose code adds, updates or removes the table's rows. */
  changes: TableUser[];
  /** Functions that use the table without changing it. When `changesKnown` is false, every user is here. */
  reads: TableUser[];
  /** False when nothing says which uses are changes. */
  changesKnown: boolean;
}

/**
 * Who uses one table. `uses` and `writes` map a function to its tables, as the Table use adapter gives them;
 * `writes` is null when the adapter can't tell reading from changing. Table names match in any case.
 */
export function tableUsers(graph: Graph, uses: Record<string, string[]>, writes: Record<string, string[]> | null, table: string): TableUsers {
  const wanted = table.toLowerCase();
  const has = (tables: string[] | undefined) => !!tables?.some((name) => name.toLowerCase() === wanted);
  const reaching = routesReaching(graph);
  const out: TableUsers = { changes: [], reads: [], changesKnown: writes !== null };
  for (const id of Object.keys(uses).sort()) {
    if (!has(uses[id])) continue;
    const user = { id, routes: reaching.get(id) ?? [] };
    if (writes && has(writes[id])) out.changes.push(user);
    else out.reads.push(user);
  }
  return out;
}

/** Every table some function uses, with how many functions change it and how many only read it, by name. */
export function tablesUsed(uses: Record<string, string[]>, writes: Record<string, string[]> | null): { table: string; changedBy: number; readBy: number }[] {
  const counts = new Map<string, { table: string; changedBy: number; readBy: number }>();
  for (const [id, tables] of Object.entries(uses)) {
    for (const table of tables) {
      const count = counts.get(table) ?? { table, changedBy: 0, readBy: 0 };
      if (writes?.[id]?.includes(table)) count.changedBy += 1;
      else count.readBy += 1;
      counts.set(table, count);
    }
  }
  return [...counts.values()].sort((a, b) => (a.table < b.table ? -1 : a.table > b.table ? 1 : 0));
}

/** What one function does to the database: the tables it changes, and the ones it uses without changing. */
export interface FunctionTables {
  changes: string[];
  reads: string[];
}

/**
 * Every function that touches a table, with its tables split into changed and only read, each sorted.
 * With no `writes` (the adapter can't tell a change from a read), every table is under `reads`.
 */
export function functionTables(uses: Record<string, string[]>, writes: Record<string, string[]> | null): Record<string, FunctionTables> {
  const out: Record<string, FunctionTables> = {};
  for (const id of Object.keys(uses).sort()) {
    const tables = [...uses[id]].sort();
    if (tables.length === 0) continue;
    const changed = new Set(writes?.[id] ?? []);
    out[id] = { changes: tables.filter((table) => changed.has(table)), reads: tables.filter((table) => !changed.has(table)) };
  }
  return out;
}

/** One route, the function that answers it, and the tables a request to it can change or only read. */
export interface RouteTables {
  route: string;
  id: string;
  /** Tables some function the request reaches changes, sorted. Empty when nothing says which uses are changes. */
  changes: string[];
  /** Tables the request's functions use without changing, sorted. */
  reads: string[];
}

/**
 * Every route with the tables its request can touch, through every function it reaches (its middleware included).
 * `uses` and `writes` are the Table use adapter's maps, as in `tableUsers`. Sorted by path, then method.
 */
export function routeTables(graph: Graph, uses: Record<string, string[]>, writes: Record<string, string[]> | null): RouteTables[] {
  const out: RouteTables[] = [];
  for (const [id, node] of Object.entries(graph.nodes)) {
    const entries = entriesOf(node);
    if (!entries.length) continue;
    const changes = new Set<string>();
    const touched = new Set<string>();
    for (const reached of featureNodes(graph, id)) {
      for (const table of uses[reached] ?? []) touched.add(table);
      for (const table of writes?.[reached] ?? []) changes.add(table);
    }
    const row = { id, changes: [...changes].sort(), reads: [...touched].filter((table) => !changes.has(table)).sort() };
    for (const route of entries) out.push({ route, ...row });
  }
  const key = (route: string) => {
    const { method, path } = parseEntry(route);
    return `${path} ${method}`;
  };
  return out.sort((a, b) => (key(a.route) < key(b.route) ? -1 : key(a.route) > key(b.route) ? 1 : 0));
}
