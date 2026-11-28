import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseDump, Feature } from '@doppelganger/extractor/schema';
import { ApiError, isLocalHost, isObject, LOCAL_NAMES, match, readJson, safeUrl, send, stringList, type RouteContext, type Routes } from './api/common';
import { knowledgeRoutes } from './api/knowledge';
import type { FeatureService } from './featureView';
import { KnowledgeError, type KnowledgeService } from './knowledge/service';
import { TestRunBusy, TestsUnavailable, UnknownTests, type TestRunner } from './miniAppTests';

export { isLocalHost } from './api/common';

// The one surface for reading and changing Doppelganger's data. The page and the
// agent's MCP tools both use it, so they always change the same records.
//
// GET   /api/features        every feature, merged with what the source says today
// PATCH /api/features/:key   change a feature's description, tests or layout
// GET   /api/tests           the mini-app's numbered tests
// POST  /api/tests/run       run some by number; the results are returned, not stored
// GET   /api/database        the mini-app's database, read-only
// The explanation layer's routes are listed in api/knowledge.ts, the agent panel's in
// api/chat.ts, the projects' in api/projects.ts and the Build tab's in api/screens.ts.

export interface ApiOptions {
  features: FeatureService;
  /** Only listing and running: the page follows the list on the `tests` stream instead. */
  tests: Pick<TestRunner, 'list' | 'run'>;
  database: () => DatabaseDump | Promise<DatabaseDump>;
  knowledge?: KnowledgeService;
  /** More groups of routes, tried in order after these. */
  routes?: Routes[];
  /** Ports the page may be served from, besides this server's own. */
  pagePorts?: number[];
}

export function createApi(options: ApiOptions) {
  const groups: Routes[] = [coreRoutes, ...(options.knowledge ? [knowledgeRoutes(options.knowledge)] : []), ...(options.routes ?? [])];

  return function handle(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return false;
    void respond(req, res, pathname).catch((error: unknown) => {
      const status = error instanceof ApiError || error instanceof KnowledgeError ? error.status : 500;
      if (status === 500) console.error(error);
      send(res, status, { error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  };

  async function respond(req: IncomingMessage, res: ServerResponse, pathname: string) {
    if (!isLocalHost(req)) throw new ApiError(403, 'This server only answers to localhost');
    const method = req.method ?? 'GET';
    const context: RouteContext = {
      req,
      res,
      method,
      pathname,
      checkOrigin: () => checkOrigin(req),
      checkWrite: () => {
        checkOrigin(req);
        if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ApiError(415, 'Send application/json');
      },
    };
    for (const group of groups) if (await group(context)) return;
    throw new ApiError(404, `Nothing at ${method} ${pathname}`);
  }

  async function coreRoutes({ req, res, method, pathname, checkWrite }: RouteContext): Promise<boolean> {
    if (pathname === '/api/features' && method === 'GET') {
      send(res, 200, options.features.view());
      return true;
    }

    const feature = match('/api/features/:key', pathname);
    if (feature && method === 'PATCH') {
      checkWrite();
      if (!options.features.has(feature.key)) throw new ApiError(404, `No feature with the key ${feature.key}`);
      const patch = validatePatch(await readJson(req));
      send(res, 200, options.features.update(feature.key, patch));
      return true;
    }

    if (pathname === '/api/tests' && method === 'GET') {
      send(res, 200, options.tests.list());
      return true;
    }

    if (pathname === '/api/tests/run' && method === 'POST') {
      checkWrite();
      const body = await readJson(req);
      const ids = stringList(isObject(body) ? body.ids : undefined, 'ids');
      if (ids.length === 0) throw new ApiError(400, 'ids is empty');
      try {
        send(res, 200, { results: await options.tests.run(ids) });
      } catch (error) {
        if (error instanceof UnknownTests) throw new ApiError(400, error.message);
        if (error instanceof TestRunBusy || error instanceof TestsUnavailable) throw new ApiError(409, error.message);
        throw error;
      }
      return true;
    }

    if (pathname === '/api/database' && method === 'GET') {
      send(res, 200, await options.database());
      return true;
    }

    return false;
  }

  // Browsers send Origin on a cross-site write, and it can't be faked from a
  // page. Requests with no Origin come from tools on this machine.
  function checkOrigin(req: IncomingMessage) {
    const origin = req.headers.origin;
    if (origin) {
      const url = safeUrl(origin);
      const ports = new Set([String(req.socket.localPort), ...(options.pagePorts ?? []).map(String)]);
      if (!url || !LOCAL_NAMES.has(url.hostname) || !ports.has(url.port)) {
        throw new ApiError(403, `Writes from ${origin} are not allowed`);
      }
    }
  }

  function validatePatch(body: unknown): Partial<Feature> {
    if (!isObject(body)) throw new ApiError(400, 'Send an object');
    const patch: Partial<Feature> = {};
    for (const [field, value] of Object.entries(body)) {
      if (field === 'description') {
        if (typeof value !== 'string') throw new ApiError(400, 'description must be a string');
        patch.description = value;
      } else if (field === 'tests') {
        patch.tests = stringList(value, field);
        const known = new Set(options.tests.list().tests.map((test) => test.id));
        const unknown = patch.tests.filter((test) => !known.has(test));
        if (unknown.length) throw new ApiError(400, `No test numbered ${unknown.join(', ')}`);
      } else if (field === 'layout') {
        patch.layout = layout(value);
      } else {
        throw new ApiError(400, `Unknown field ${field}`);
      }
    }
    return patch;
  }
}

function layout(value: unknown): Feature['layout'] {
  if (!isObject(value)) throw new ApiError(400, 'layout must be an object');
  for (const position of Object.values(value)) {
    if (!isObject(position) || typeof position.x !== 'number' || typeof position.y !== 'number') {
      throw new ApiError(400, 'Each layout position needs a numeric x and y');
    }
  }
  return value as Feature['layout'];
}
