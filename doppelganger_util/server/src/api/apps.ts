import type { LogicDraft, LogicNode } from '@doppelganger/extractor/schema';
import type { AppRunner } from '../appRunner';
import { AppError, type BuiltApps } from '../builtApps';
import { PortTaken } from '../miniApp';
import { ApiError, isObject, match, readJson, readObject, send, stringList, type Routes } from './common';

// Apps built in Doppelganger, in the apps folder outside the repo (appsDir in extractor/src/config.ts).
// The to-do app is listed too, so it can be reopened.
//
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

export function appRoutes(apps: { built: BuiltApps; runner: AppRunner }): Routes {
  return async (context) => {
    if (context.pathname !== '/api/apps' && !context.pathname.startsWith('/api/apps/')) return false;
    try {
      return await respond(context);
    } catch (error) {
      if (error instanceof AppError) throw new ApiError(error.status, error.message);
      if (error instanceof PortTaken) throw new ApiError(409, error.message);
      throw error;
    }
  };

  async function respond({ req, res, method, pathname, checkWrite, checkOrigin }: Parameters<Routes>[0]): Promise<boolean> {
    if (pathname === '/api/apps' && method === 'GET') {
      send(res, 200, { active: apps.runner.active()?.slug ?? null, ready: await apps.runner.ready(), agent: apps.built.agentName(), apps: apps.built.list() });
      return true;
    }
    if (pathname === '/api/apps' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      const app = apps.built.create({
        name: required(body, 'name'),
        description: typeof body.description === 'string' ? body.description : undefined,
        screens: body.screens === undefined ? undefined : stringList(body.screens, 'screens'),
      });
      await apps.runner.open(app);
      send(res, 201, { app, screens: apps.built.screens(app.slug) });
      return true;
    }

    const screen = match('/api/apps/:slug/screens/:name', pathname);
    if (screen && method === 'PATCH') {
      checkWrite();
      const body = await readObject(req);
      if (body.title === undefined && body.description === undefined) throw new ApiError(400, 'Send a title or a description');
      let result = undefined as ReturnType<typeof apps.built.screens> | undefined;
      if (body.title !== undefined) result = apps.built.rename(screen.slug, screen.name, required(body, 'title'));
      if (body.description !== undefined) {
        if (typeof body.description !== 'string') throw new ApiError(400, 'description must be a string');
        result = apps.built.setDescription(screen.slug, screen.name, body.description);
      }
      send(res, 200, result);
      return true;
    }

    const draft = match('/api/apps/:slug/screens/:name/draft', pathname);
    if (draft && method === 'GET') {
      send(res, 200, apps.built.getDraft(draft.slug, draft.name));
      return true;
    }
    if (draft && method === 'PUT') {
      checkWrite();
      send(res, 200, apps.built.saveDraft(draft.slug, draft.name, validateDraft(await readJson(req))));
      return true;
    }

    const action = match('/api/apps/:slug/screens/:name/:action', pathname);
    if (action && method === 'POST') {
      const { slug, name } = action;
      if (action.action === 'describe') {
        checkOrigin();
        const body = req.headers['content-type'] ? await readObject(req) : {};
        send(res, 202, apps.built.describe(slug, name, body.force === true));
      } else if (action.action === 'build') {
        checkOrigin();
        send(res, 200, await apps.built.buildScreen(slug, name));
      } else if (action.action === 'list') {
        checkOrigin();
        send(res, 201, apps.built.addUnlisted(slug, name));
      } else if (action.action === 'undo') {
        checkOrigin();
        send(res, 200, apps.built.undo(slug));
      } else if (action.action === 'write') {
        checkWrite();
        send(res, 200, await apps.built.writeScreen(slug, name, required(await readObject(req), 'instruction')));
      } else {
        return false;
      }
      return true;
    }

    const open = match('/api/apps/:slug/open', pathname);
    if (open && method === 'POST') {
      checkOrigin();
      await apps.runner.open(apps.built.get(open.slug));
      send(res, 200, { active: open.slug });
      return true;
    }
    const screens = match('/api/apps/:slug/screens', pathname);
    if (screens && method === 'GET') {
      send(res, 200, apps.built.screens(screens.slug));
      return true;
    }
    if (screens && method === 'POST') {
      checkWrite();
      send(res, 201, apps.built.addScreen(screens.slug, required(await readObject(req), 'title')));
      return true;
    }
    const links = match('/api/apps/:slug/links', pathname);
    if (links && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, apps.built.addLink(links.slug, required(body, 'from'), required(body, 'to')));
      return true;
    }
    return false;
  }
}

/** A string field that must be there and not blank. */
function required(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, `${field} must be a non-empty string`);
  return value;
}

const LOGIC_KINDS = new Set(['button', 'setState', 'show', 'navigate', 'scaffold']);
const CHANGES = new Set(['add 1', 'subtract 1', 'toggle', 'set to']);

function validateDraft(body: unknown): LogicDraft {
  if (!isObject(body)) throw new ApiError(400, 'Send an object');
  if (!Array.isArray(body.nodes) || !Array.isArray(body.wires)) throw new ApiError(400, 'A draft needs nodes and wires lists');
  const nodes = body.nodes.map((node: unknown) => {
    if (!isObject(node) || typeof node.id !== 'string' || !LOGIC_KINDS.has(node.kind as string)) throw new ApiError(400, 'Each node needs an id and a known kind');
    if (!isObject(node.position) || typeof node.position.x !== 'number' || typeof node.position.y !== 'number') throw new ApiError(400, `Node ${node.id} needs a position`);
    if (node.change !== undefined && !CHANGES.has(node.change as string)) throw new ApiError(400, `Node ${node.id} has an unknown change`);
    if (node.existing !== undefined && typeof node.existing !== 'boolean') throw new ApiError(400, `Node ${node.id}: existing must be true or false`);
    for (const field of ['text', 'state', 'value', 'screen']) {
      if (node[field] !== undefined && typeof node[field] !== 'string') throw new ApiError(400, `Node ${node.id}: ${field} must be a string`);
    }
    return node as unknown as LogicNode;
  });
  const wires = body.wires.map((wire: unknown) => {
    if (!isObject(wire) || typeof wire.from !== 'string' || typeof wire.to !== 'string') throw new ApiError(400, 'Each wire needs from and to');
    return { from: wire.from, to: wire.to };
  });
  return { nodes, wires };
}
