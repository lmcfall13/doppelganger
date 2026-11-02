import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseDump, Feature, Graph, RecordedRequest } from '@doppelganger/extractor/schema';
import type { FeatureService } from './featureView';
import { TestRunBusy, UnknownTests, type TestRunner } from './miniAppTests';

// The one surface for reading and changing Doppelganger's data. The page uses it
// now, and the agent's tools will wrap it later.
//
// GET   /api/features        every feature, merged with what the source says today
// PATCH /api/features/:key   change a feature's description, routes, tests or layout
// GET   /api/tests           the mini-app's numbered tests
// POST  /api/tests/run       run some by number; the results are returned, not stored
// GET   /api/database        the mini-app's database, read-only
// GET   /api/requests        what the app recently asked its server: method and path only
// DELETE /api/requests       forget those

export interface ApiOptions {
  features: FeatureService;
  graph: () => Graph;
  tests: TestRunner;
  database: () => DatabaseDump;
  requests: { log(): RecordedRequest[]; clear(): void };
  /** Ports the page may be served from, besides this server's own. */
  pagePorts?: number[];
}

const MAX_BODY = 1024 * 1024;
const LOCAL_NAMES = new Set(['localhost', '127.0.0.1']);

// Any web page can send requests to localhost. A page that rebinds its own
// domain to this machine arrives with a Host other than these names.
export function isLocalHost(req: IncomingMessage): boolean {
  return LOCAL_NAMES.has((req.headers.host ?? '').replace(/:\d+$/, ''));
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createApi(options: ApiOptions) {
  return function handle(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return false;
    void respond(req, res, pathname).catch((error: unknown) => {
      const status = error instanceof ApiError ? error.status : 500;
      if (status === 500) console.error(error);
      send(res, status, { error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  };

  async function respond(req: IncomingMessage, res: ServerResponse, pathname: string) {
    checkHost(req);
    const method = req.method ?? 'GET';

    if (pathname === '/api/features' && method === 'GET') {
      send(res, 200, options.features.view());
      return;
    }

    const featureMatch = /^\/api\/features\/([^/]+)$/.exec(pathname);
    if (featureMatch && method === 'PATCH') {
      checkWrite(req);
      const key = decodeKey(featureMatch[1]);
      if (!options.features.has(key)) throw new ApiError(404, `No feature with the key ${key}`);
      const patch = validatePatch(await readJson(req));
      send(res, 200, options.features.update(key, patch));
      return;
    }

    if (pathname === '/api/tests' && method === 'GET') {
      send(res, 200, options.tests.list());
      return;
    }

    if (pathname === '/api/tests/run' && method === 'POST') {
      checkWrite(req);
      const body = await readJson(req);
      const ids = stringList(isObject(body) ? body.ids : undefined, 'ids');
      if (ids.length === 0) throw new ApiError(400, 'ids is empty');
      try {
        send(res, 200, { results: await options.tests.run(ids) });
      } catch (error) {
        if (error instanceof UnknownTests) throw new ApiError(400, error.message);
        if (error instanceof TestRunBusy) throw new ApiError(409, error.message);
        throw error;
      }
      return;
    }

    if (pathname === '/api/database' && method === 'GET') {
      send(res, 200, options.database());
      return;
    }

    if (pathname === '/api/requests' && method === 'GET') {
      send(res, 200, options.requests.log());
      return;
    }

    if (pathname === '/api/requests' && method === 'DELETE') {
      checkOrigin(req);
      options.requests.clear();
      send(res, 200, []);
      return;
    }

    throw new ApiError(404, `Nothing at ${method} ${pathname}`);
  }

  function checkHost(req: IncomingMessage) {
    if (!isLocalHost(req)) throw new ApiError(403, 'This server only answers to localhost');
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

  function checkWrite(req: IncomingMessage) {
    checkOrigin(req);
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) {
      throw new ApiError(415, 'Send application/json');
    }
  }

  function validatePatch(body: unknown): Partial<Feature> {
    if (!isObject(body)) throw new ApiError(400, 'Send an object');
    const patch: Partial<Feature> = {};
    for (const [field, value] of Object.entries(body)) {
      if (field === 'description') {
        if (typeof value !== 'string') throw new ApiError(400, 'description must be a string');
        patch.description = value;
      } else if (field === 'routes') {
        patch.routes = stringList(value, field);
        const entries = new Set(Object.values(options.graph().nodes).map((node) => node.entry));
        const unknown = patch.routes.filter((route) => !entries.has(route));
        if (unknown.length) throw new ApiError(400, `No handler serves ${unknown.join(', ')}`);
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

function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new ApiError(400, `${field} must be a list of strings`);
  }
  return value as string[];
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

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeKey(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new ApiError(400, 'The key is not valid URL encoding');
  }
}

function safeUrl(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ApiError(413, 'The body is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'The body is not valid JSON');
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
