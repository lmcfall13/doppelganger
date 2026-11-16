import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseDump, Feature, LogicDraft, LogicNode } from '@doppelganger/extractor/schema';
import type { AppRunner } from './appRunner';
import { AppError, type BuiltApps } from './builtApps';
import type { FeatureService } from './featureView';
import { PortTaken } from './miniApp';
import { TestRunBusy, UnknownTests, type TestRunner } from './miniAppTests';

// The one surface for reading and changing Doppelganger's data. The page uses it
// now, and the agent's tools will wrap it later.
//
// GET   /api/features        every feature, merged with what the source says today
// PATCH /api/features/:key   change a feature's description, tests or layout
// GET   /api/tests           the mini-app's numbered tests
// POST  /api/tests/run       run some by number; the results are returned, not stored
// GET   /api/database        the mini-app's database, read-only
//
// Apps built in Doppelganger (apps/<slug>/). The to-do app is listed too, so it can be reopened.
// GET   /api/apps                      every app, which one is open, and whether the phone can load it
// POST  /api/apps                      make one from { name, description?, screens? } and open it
// POST  /api/apps/:slug/open           stop the open app and start this one
// GET   /api/apps/:slug/screens        its screens and their links, read from its code
// POST  /api/apps/:slug/screens        add a screen, { title }
// POST  /api/apps/:slug/links          add a button on one screen that opens another, { from, to }
// POST  /api/apps/:slug/screens/:name/write  the agent rewrites one screen from { instruction }
// POST  /api/apps/:slug/screens/:name/undo   put that screen back as it was before the agent's last run,
//                                            and remove any screen it made
// POST  /api/apps/:slug/screens/:name/list   add a screen file the registry doesn't list yet (`unlisted`
//                                            in the screens), so the app can open it
// PATCH /api/apps/:slug/screens/:name        rename it, { title }, or set what it is for, { description }:
//                                            a description sent here is the person's, and the truth
// POST  /api/apps/:slug/screens/:name/describe  have the agent write its description, { force? } to
//                                            replace one a person wrote
// GET   /api/apps/:slug/screens/:name/draft  the screen's logic graph, as drawn
// PUT   /api/apps/:slug/screens/:name/draft  save it, { nodes, wires }
// POST  /api/apps/:slug/screens/:name/build  write the draft into the screen's code; the agent fills in scaffolds

export interface ApiOptions {
  features: FeatureService;
  tests: TestRunner;
  database: () => DatabaseDump;
  apps?: { built: BuiltApps; runner: AppRunner };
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
      const status = error instanceof ApiError || error instanceof AppError ? error.status : error instanceof PortTaken ? 409 : 500;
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

    if (options.apps && (pathname === '/api/apps' || pathname.startsWith('/api/apps/'))) {
      await respondApps(options.apps, req, res, pathname, method);
      return;
    }

    throw new ApiError(404, `Nothing at ${method} ${pathname}`);
  }

  async function respondApps(apps: NonNullable<ApiOptions['apps']>, req: IncomingMessage, res: ServerResponse, pathname: string, method: string) {
    if (pathname === '/api/apps' && method === 'GET') {
      send(res, 200, { active: apps.runner.active()?.slug ?? null, ready: await apps.runner.ready(), agent: apps.built.agentName(), apps: apps.built.list() });
      return;
    }
    if (pathname === '/api/apps' && method === 'POST') {
      checkWrite(req);
      const body = objectBody(await readJson(req));
      const app = apps.built.create({
        name: text(body.name, 'name'),
        description: typeof body.description === 'string' ? body.description : undefined,
        screens: body.screens === undefined ? undefined : stringList(body.screens, 'screens'),
      });
      await apps.runner.open(app);
      send(res, 201, { app, screens: apps.built.screens(app.slug) });
      return;
    }

    const screenOnly = /^\/api\/apps\/([^/]+)\/screens\/([^/]+)$/.exec(pathname);
    if (screenOnly && method === 'PATCH') {
      checkWrite(req);
      const slug = decodeKey(screenOnly[1]);
      const name = decodeKey(screenOnly[2]);
      const body = objectBody(await readJson(req));
      if (body.title === undefined && body.description === undefined) throw new ApiError(400, 'Send a title or a description');
      let result = undefined as ReturnType<typeof apps.built.screens> | undefined;
      if (body.title !== undefined) result = apps.built.rename(slug, name, text(body.title, 'title'));
      if (body.description !== undefined) {
        if (typeof body.description !== 'string') throw new ApiError(400, 'description must be a string');
        result = apps.built.setDescription(slug, name, body.description);
      }
      send(res, 200, result);
      return;
    }

    const screenMatch = /^\/api\/apps\/([^/]+)\/screens\/([^/]+)\/(write|undo|draft|build|describe|list)$/.exec(pathname);
    if (screenMatch && screenMatch[3] === 'draft') {
      const slug = decodeKey(screenMatch[1]);
      const name = decodeKey(screenMatch[2]);
      if (method === 'GET') {
        send(res, 200, apps.built.getDraft(slug, name));
      } else if (method === 'PUT') {
        checkWrite(req);
        send(res, 200, apps.built.saveDraft(slug, name, validateDraft(await readJson(req))));
      } else throw new ApiError(404, `Nothing at ${method} ${pathname}`);
      return;
    }
    if (screenMatch && method === 'POST') {
      const slug = decodeKey(screenMatch[1]);
      if (screenMatch[3] === 'describe') {
        checkOrigin(req);
        const body = req.headers['content-type'] ? objectBody(await readJson(req)) : {};
        send(res, 202, apps.built.describe(slug, decodeKey(screenMatch[2]), body.force === true));
      } else if (screenMatch[3] === 'build') {
        checkOrigin(req);
        send(res, 200, await apps.built.buildScreen(slug, decodeKey(screenMatch[2])));
      } else if (screenMatch[3] === 'list') {
        checkOrigin(req);
        send(res, 201, apps.built.addUnlisted(slug, decodeKey(screenMatch[2])));
      } else if (screenMatch[3] === 'undo') {
        checkOrigin(req);
        send(res, 200, apps.built.undo(slug));
      } else {
        checkWrite(req);
        const instruction = text(objectBody(await readJson(req)).instruction, 'instruction');
        send(res, 200, await apps.built.writeScreen(slug, decodeKey(screenMatch[2]), instruction));
      }
      return;
    }

    const match = /^\/api\/apps\/([^/]+)\/(open|screens|links)$/.exec(pathname);
    if (!match) throw new ApiError(404, `Nothing at ${method} ${pathname}`);
    const slug = decodeKey(match[1]);
    const action = match[2];

    if (action === 'open' && method === 'POST') {
      checkOrigin(req);
      await apps.runner.open(apps.built.get(slug));
      send(res, 200, { active: slug });
    } else if (action === 'screens' && method === 'GET') {
      send(res, 200, apps.built.screens(slug));
    } else if (action === 'screens' && method === 'POST') {
      checkWrite(req);
      send(res, 201, apps.built.addScreen(slug, text(objectBody(await readJson(req)).title, 'title')));
    } else if (action === 'links' && method === 'POST') {
      checkWrite(req);
      const body = objectBody(await readJson(req));
      send(res, 201, apps.built.addLink(slug, text(body.from, 'from'), text(body.to, 'to')));
    } else {
      throw new ApiError(404, `Nothing at ${method} ${pathname}`);
    }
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

const LOGIC_KINDS = new Set(['button', 'setState', 'show', 'navigate', 'scaffold']);
const CHANGES = new Set(['add 1', 'subtract 1', 'toggle', 'set to']);

function validateDraft(body: unknown): LogicDraft {
  const draft = objectBody(body);
  if (!Array.isArray(draft.nodes) || !Array.isArray(draft.wires)) throw new ApiError(400, 'A draft needs nodes and wires lists');
  const nodes = draft.nodes.map((node: unknown) => {
    if (!isObject(node) || typeof node.id !== 'string' || !LOGIC_KINDS.has(node.kind as string)) throw new ApiError(400, 'Each node needs an id and a known kind');
    if (!isObject(node.position) || typeof node.position.x !== 'number' || typeof node.position.y !== 'number') throw new ApiError(400, `Node ${node.id} needs a position`);
    if (node.change !== undefined && !CHANGES.has(node.change as string)) throw new ApiError(400, `Node ${node.id} has an unknown change`);
    if (node.existing !== undefined && typeof node.existing !== 'boolean') throw new ApiError(400, `Node ${node.id}: existing must be true or false`);
    for (const field of ['text', 'state', 'value', 'screen']) {
      if (node[field] !== undefined && typeof node[field] !== 'string') throw new ApiError(400, `Node ${node.id}: ${field} must be a string`);
    }
    return node as unknown as LogicNode;
  });
  const wires = draft.wires.map((wire: unknown) => {
    if (!isObject(wire) || typeof wire.from !== 'string' || typeof wire.to !== 'string') throw new ApiError(400, 'Each wire needs from and to');
    return { from: wire.from, to: wire.to };
  });
  return { nodes, wires };
}

function objectBody(body: unknown): Record<string, unknown> {
  if (!isObject(body)) throw new ApiError(400, 'Send an object');
  return body;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  return value;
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
