import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { featureSubgraph, routeTables, tablesUsed, tableUsers, type TableUser } from '@doppelganger/extractor/queries';
import type { Graph } from '@doppelganger/extractor/schema';
import type { FeatureService } from '../featureView';
import type { PageChannel } from '../pageChannel';
import { databaseNodeParts } from '@doppelganger/adapters';
import { ApiError, isObject, match, readJson, readObject, send, text, type Routes } from './common';

// Routes that reach the open Workstation page, and node details for the agent.
//
// POST /api/page/show-feature   {key}: opens the feature on the page and outlines its
//                               button in the app if it is on screen. Answers
//                               {opened, onScreen} once the page replies, or
//                               {opened: false, reason} when no page answers.
// POST /api/page/show-scope     {scope, stay?}: opens a scope the agent set on the page. With `stay`, a feature
//                               that is open stays open, and the answer names it: {opened, feature}
// POST /api/page/replies/:id    a page answering a command
// GET  /api/nodes/:id           a node, its source lines, callers, callees and the features that use it
// GET  /api/tables/use          every table the server's functions use, with how many change it and how many read it
// GET  /api/tables/:name/use    the functions that change one table and the ones that only read it, each with the
//                               routes whose requests can run it
// GET  /api/routes/use          every route with its handler and the tables a request to it changes and only reads

/** For each function, the tables it uses and the ones it changes (null when nothing says which uses are changes). */
export type TableUseSource = () => { tables: Record<string, string[]>; writes: Record<string, string[]> | null };

/** A function that only reads a table can be on every route (a sign-in check, say): its routes are cut here. */
const READ_ROUTES_SHOWN = 12;

export function pageRoutes(options: { channel: PageChannel; features: FeatureService; graph: () => Graph; tableUse?: TableUseSource; repoRoot: string }): Routes {
  return async ({ req, res, method, pathname, checkWrite }) => {
    let p: Record<string, string> | null;

    if (pathname === '/api/page/show-feature' && method === 'POST') {
      checkWrite();
      const key = text(await readObject(req), 'key', true);
      if (!options.features.has(key)) throw new ApiError(404, `No feature with the key ${key}`);
      const reply = await options.channel.request({ type: 'show-feature', key });
      if (reply === null) {
        send(res, 200, { opened: false, reason: 'No Workstation page is open, or none answered in time' });
      } else {
        const onScreen = isObject(reply) && typeof reply.onScreen === 'number' ? reply.onScreen : 0;
        send(res, 200, { opened: true, onScreen });
      }
      return true;
    }

    if (pathname === '/api/page/show-scope' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      const scope = text(body, 'scope', true);
      const reply = await options.channel.request({ type: 'show-scope', scope, ...(body.stay === true ? { stay: true } : {}) });
      const feature = isObject(reply) && typeof reply.feature === 'string' && options.features.has(reply.feature) ? reply.feature : null;
      send(res, 200, reply === null ? { opened: false, reason: 'No Workstation page is open, or none answered in time' } : { opened: true, ...(feature ? { feature } : {}) });
      return true;
    }

    if ((p = match('/api/page/replies/:id', pathname)) && method === 'POST') {
      checkWrite();
      const body = await readJson(req);
      if (!options.channel.reply(p.id, body)) throw new ApiError(404, 'Nothing is waiting for that reply');
      send(res, 200, { ok: true });
      return true;
    }

    if ((p = match('/api/nodes/:id', pathname)) && method === 'GET') {
      send(res, 200, nodeDetails(p.id, options.graph(), options.features, options.repoRoot));
      return true;
    }

    if (pathname === '/api/routes/use' && method === 'GET') {
      const use = options.tableUse?.() ?? { tables: {}, writes: null };
      const graph = options.graph();
      send(res, 200, {
        changesKnown: use.writes !== null,
        routes: routeTables(graph, use.tables, use.writes).map((row) => {
          const node = graph.nodes[row.id];
          return { route: row.route, function: row.id, ...(node ? { file: node.file, lines: node.lines } : {}), changes: row.changes, reads: row.reads };
        }),
      });
      return true;
    }

    if (pathname === '/api/tables/use' && method === 'GET') {
      const use = options.tableUse?.() ?? { tables: {}, writes: null };
      send(res, 200, { changesKnown: use.writes !== null, tables: tablesUsed(use.tables, use.writes) });
      return true;
    }

    if ((p = match('/api/tables/:name/use', pathname)) && method === 'GET') {
      const use = options.tableUse?.() ?? { tables: {}, writes: null };
      const graph = options.graph();
      const users = tableUsers(graph, use.tables, use.writes, p.name);
      if (!users.changes.length && !users.reads.length) {
        const known = tablesUsed(use.tables, use.writes).map((table) => table.table);
        throw new ApiError(404, `No function uses a table called ${p.name}. ${known.length ? `Tables in use: ${known.join(', ')}` : 'No table use is known for this project.'}`);
      }
      const shown = (user: TableUser, limit?: number) => {
        const node = graph.nodes[user.id];
        const routes = limit !== undefined && user.routes.length > limit ? user.routes.slice(0, limit) : user.routes;
        return {
          function: user.id,
          ...(node ? { file: node.file, lines: node.lines } : {}),
          routes,
          ...(routes.length < user.routes.length ? { moreRoutes: user.routes.length - routes.length } : {}),
          ...(user.routes.length === 0 ? { note: 'No route reaches it: it runs at start-up, or from code the graph does not follow.' } : {}),
        };
      };
      send(res, 200, {
        table: p.name,
        changesKnown: users.changesKnown,
        changes: users.changes.map((user) => shown(user)),
        reads: users.reads.map((user) => shown(user, READ_ROUTES_SHOWN)),
      });
      return true;
    }

    return false;
  };
}

function nodeDetails(id: string, graph: Graph, features: FeatureService, repoRoot: string) {
  const node = graph.nodes[id];
  if (!node) throw new ApiError(404, `No node ${id}`);
  // A database node stands for one operation on one table: there is no code of its own to show.
  const database = databaseNodeParts(id);
  const file = path.join(repoRoot, graph.root, node.file);
  const source = database
    ? ''
    : existsSync(file)
    ? readFileSync(file, 'utf8').split(/\r?\n/).slice(node.lines[0] - 1, node.lines[1]).join('\n')
    : '';
  const edges = (kind: 'calls' | 'next') => ({
    out: (graph[kind][id] ?? []).map((to) => ({ id: to, kind })),
    in: Object.entries(graph[kind]).filter(([, tos]) => tos.includes(id)).map(([from]) => ({ id: from, kind })),
  });
  const calls = edges('calls');
  const next = edges('next');
  return {
    id,
    ...node,
    source,
    ...(database
      ? {
          database,
          note: `Not a function in the code. It stands for every ${database.operation.toUpperCase()} on the table ${database.table}: its callers are the functions whose SQL does that. Read a caller to see the statement.`,
        }
      : {}),
    callers: [...calls.in, ...next.in],
    callees: [...calls.out, ...next.out],
    features: features.view().filter((feature) => featureSubgraph(graph, feature.routes).has(id)).map((feature) => feature.key),
  };
}
