import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { featureSubgraph, routeOf } from '@doppelganger/extractor/queries';
import type { AppGraph } from '@doppelganger/extractor/schema';
import type { FeatureService } from '../featureView';
import type { PageChannel } from '../pageChannel';
import { ApiError, isObject, match, readJson, readObject, send, text, type Routes } from './common';

// Routes that reach the open Workstation page, and node details for the agent.
//
// POST /api/page/show-feature   {key}: opens the feature on the page and outlines its
//                               button in the app if it is on screen. Answers
//                               {opened, onScreen} once the page replies, or
//                               {opened: false, reason} when no page answers.
// POST /api/page/show-scope     {scope}: opens a scope the agent set on the page
// POST /api/page/replies/:id    a page answering a command
// GET  /api/nodes/:id           a node, its source lines, callers, callees and the features that use it

export function pageRoutes(options: { channel: PageChannel; features: FeatureService; graph: () => AppGraph; repoRoot: string }): Routes {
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
      const scope = text(await readObject(req), 'scope', true);
      const reply = await options.channel.request({ type: 'show-scope', scope });
      send(res, 200, reply === null ? { opened: false, reason: 'No Workstation page is open, or none answered in time' } : { opened: true });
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

    return false;
  };
}

function nodeDetails(id: string, graph: AppGraph, features: FeatureService, repoRoot: string) {
  const node = graph.nodes[id];
  if (!node) throw new ApiError(404, `No node ${id}`);
  const file = path.join(repoRoot, graph.root, node.file);
  const source = existsSync(file)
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
    // A route is the Routes adapter's, not the graph node's, so it is added here for the page.
    ...(routeOf(graph, id) ? { entry: routeOf(graph, id) } : {}),
    source,
    callers: [...calls.in, ...next.in],
    callees: [...calls.out, ...next.out],
    features: features.view().filter((feature) => featureSubgraph(graph, feature.routes).has(id)).map((feature) => feature.key),
  };
}
