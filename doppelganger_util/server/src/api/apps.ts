import type { AppRunner } from '../appRunner';
import { AppError, type BuiltApps } from '../builtApps';
import { PortTaken } from '../miniApp';
import { ApiError, match, readObject, send, stringList, type Routes } from './common';

// Apps built in Doppelganger, in the apps folder outside the repo (appsDir in extractor/src/config.ts).
// The to-do app is listed too, so it can be reopened.
//
// GET   /api/apps                      every app, which one is open, and whether the phone can load it
// POST  /api/apps                      make one from { name, description?, screens? } and open it
// POST  /api/apps/:slug/open           stop the open app and start this one
// GET   /api/apps/:slug/screens        its screens and their links, read from its code
// POST  /api/apps/:slug/screens        add a screen, { title }
// POST  /api/apps/:slug/links          add a button on one screen that opens another, { from, to }
// POST  /api/apps/:slug/screens/:name/list   add a screen file the registry doesn't list yet (`unlisted`
//                                            in the screens), so the app can open it
// PATCH /api/apps/:slug/screens/:name        rename it, { title }, or set what it is for, { description }:
//                                            a description sent here is the person's, and the truth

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
      send(res, 200, { active: apps.runner.active()?.slug ?? null, ready: await apps.runner.ready(), apps: apps.built.list() });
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

    const action = match('/api/apps/:slug/screens/:name/:action', pathname);
    if (action && method === 'POST') {
      const { slug, name } = action;
      if (action.action === 'list') {
        checkOrigin();
        send(res, 201, apps.built.addUnlisted(slug, name));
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
