import type { Graph, GraphNode, Phase, Role } from '@doppelganger/extractor/schema';
import type { GraphOutput, InteractionEntry, RoutesOutput, TableOperation, TableUseOutput } from './contracts';

// Puts the Graph adapter's functions and the Routes adapter's routes together into the graph
// Doppelgänger shows. Routes come only from the Routes adapter: which function answers which
// route, what runs before it, and so which functions run for a request at all. The Graph adapter
// says only which functions there are and who calls whom.
//
// When the Table use adapter gives `operations`, the database gets nodes too: one per table and
// operation, such as `database#round_items.update`, called by every function that does it. They
// stand where a project with a store or a repository has its own functions.

export interface Assembled {
  graph: Graph;
  /** Things in the Routes output that don't fit the graph, for a person to read. */
  problems: string[];
}

/** `METHOD /path`, as a route is written everywhere in Doppelgänger. */
export const routeText = (route: { method: string; path: string }): string => `${route.method.toUpperCase()} ${route.path}`;

/** The package the database's nodes are in, and the start of their IDs. */
export const DATABASE = 'database';

/** The node for one operation on one table: `database#round_items.update`. */
export const databaseNode = (table: string, operation: TableOperation): string => `${DATABASE}#${table}.${operation}`;

/** A database node's table and operation, or null for any other node. */
export function databaseNodeParts(id: string): { table: string; operation: TableOperation } | null {
  const found = /^database#(.+)\.(select|insert|update|delete)$/.exec(id);
  return found ? { table: found[1], operation: found[2] as TableOperation } : null;
}

export function assembleGraph(found: GraphOutput['graph'], routes: RoutesOutput | undefined, operations?: TableUseOutput['operations']): Assembled {
  const problems: string[] = [];
  const nodes: Record<string, GraphNode> = {};
  for (const [id, node] of Object.entries(found.nodes)) {
    nodes[id] = { package: node.package, file: node.file, lines: node.lines, owner: node.owner, role: (node.role ?? 'plain') as Role, phase: 'unreached' };
  }
  const next = new Map<string, Set<string>>();
  const entries = new Map<string, string[]>();

  const known = (id: string, what: string): boolean => {
    if (nodes[id]) return true;
    problems.push(`${what}: ${id} is not a function in the graph`);
    return false;
  };

  for (const route of routes?.routes ?? []) {
    const text = routeText(route);
    const chain = (route.before ?? []).filter((id) => known(id, `${text} runs before its handler`));
    for (const id of chain) nodes[id].role = 'middleware';
    if (route.handler !== null && known(route.handler, `${text} is answered by`)) {
      nodes[route.handler].role = 'handler';
      entries.set(route.handler, [...(entries.get(route.handler) ?? []), text]);
      chain.push(route.handler);
    }
    for (let i = 1; i < chain.length; i++) {
      // The same function twice in a row (a check made for the whole router and again for the route) hands on to itself: no edge.
      if (chain[i - 1] === chain[i]) continue;
      if (!next.has(chain[i - 1])) next.set(chain[i - 1], new Set());
      next.get(chain[i - 1])!.add(chain[i]);
    }
  }
  for (const id of routes?.global ?? []) {
    if (known(id, 'A function that runs for every request') && nodes[id].role !== 'handler') nodes[id].role = 'middleware';
  }

  for (const [id, texts] of entries) {
    const unique = [...new Set(texts)];
    nodes[id].entry = unique[0];
    // A function that answers several routes keeps them all, so a call to any of them finds it.
    if (unique.length > 1) nodes[id].entries = unique;
  }

  // The database's nodes, and a call to each from every function that does that to the table.
  const calls = new Map<string, Set<string>>(Object.entries(found.calls).map(([id, targets]) => [id, new Set(targets)]));
  for (const [id, tables] of Object.entries(operations ?? {})) {
    if (!nodes[id]) continue;
    for (const [table, kinds] of Object.entries(tables)) {
      for (const kind of kinds) {
        const target = databaseNode(table, kind);
        nodes[target] ??= { package: DATABASE, file: `${DATABASE}/tables/${table}`, lines: [1, 1], owner: null, role: `implements ${DATABASE}`, phase: 'unreached' };
        if (!calls.has(id)) calls.set(id, new Set());
        calls.get(id)!.add(target);
      }
    }
  }

  const graph: Graph = {
    root: found.root,
    packages: [...found.packages],
    nodes,
    calls: Object.fromEntries([...calls].map(([id, targets]) => [id, [...targets].sort()])),
    next: Object.fromEntries([...next].map(([id, targets]) => [id, [...targets].sort()])),
    unresolved: found.unresolved,
  };
  assignPhases(graph, found.startup ?? []);
  return { graph, problems };
}

/** `request` if a handler or middleware reaches it, `setup` if only code that runs at startup does, `unreached` otherwise. */
function assignPhases(graph: Graph, startup: string[]) {
  const out = new Map<string, string[]>();
  for (const edges of [graph.calls, graph.next]) {
    for (const [from, targets] of Object.entries(edges)) out.set(from, [...(out.get(from) ?? []), ...targets]);
  }
  const reach = (roots: string[]) => {
    const seen = new Set(roots);
    const queue = [...roots];
    while (queue.length > 0) {
      for (const to of out.get(queue.pop()!) ?? []) {
        if (!seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
    return seen;
  };
  const ids = Object.keys(graph.nodes);
  const request = reach(ids.filter((id) => graph.nodes[id].role === 'handler' || graph.nodes[id].role === 'middleware'));
  const setup = reach(startup.filter((id) => graph.nodes[id]));
  for (const id of ids) {
    const phase: Phase = request.has(id) ? 'request' : setup.has(id) ? 'setup' : 'unreached';
    graph.nodes[id].phase = phase;
  }
}

/** A route's method and the parts of its path. */
function segments(text: string): { method: string; parts: string[] } {
  const at = text.indexOf(' ');
  const path = text.slice(at + 1).split('?')[0];
  return { method: text.slice(0, at).toUpperCase(), parts: path.split('/').filter(Boolean) };
}

/**
 * The route a call written in the client leads to, or null. A data segment (`:id`) in the call
 * matches a data segment in the route, whatever its name; a written segment matches the same
 * written segment, or a data segment of the route. The route with the most written segments in
 * common wins, as a server that lists `/todos/stats` before `/todos/:id` would answer.
 */
export function matchCall(call: string, routes: readonly string[]): string | null {
  const want = segments(call);
  let best: { route: string; exact: number } | null = null;
  for (const route of routes) {
    const have = segments(route);
    if (have.method !== want.method || have.parts.length !== want.parts.length) continue;
    let exact = 0;
    let ok = true;
    for (let i = 0; i < have.parts.length && ok; i++) {
      const [a, b] = [want.parts[i], have.parts[i]];
      const [aData, bData] = [a.startsWith(':'), b.startsWith(':')];
      if (aData && bData) continue;
      if (a === b) exact++;
      else if (aData || !bData) ok = false;
    }
    if (ok && (!best || exact > best.exact)) best = { route, exact };
  }
  return best?.route ?? null;
}

/**
 * Each interaction's calls, rewritten as the routes the Routes adapter lists (so `DELETE /todos/:todoId`
 * in the client is `DELETE /todos/:id` if that is how the server writes it). A call no route answers
 * stays as written and is reported, never dropped.
 */
export function matchInteractions(interactions: InteractionEntry[], routes: RoutesOutput | undefined): InteractionEntry[] {
  const all = (routes?.routes ?? []).map(routeText);
  return interactions.map((interaction) => {
    const calls: string[] = [];
    const unresolved = [...interaction.unresolved];
    for (const call of interaction.calls) {
      const route = matchCall(call, all);
      if (route) calls.push(route);
      else {
        calls.push(call);
        if (routes) unresolved.push({ file: interaction.file, line: interaction.line, code: call, why: `No route in the Routes adapter answers ${call}` });
      }
    }
    return { ...interaction, calls: [...new Set(calls)], unresolved };
  });
}
