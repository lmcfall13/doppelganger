import type { AppRunner } from '../appRunner';
import { PortTaken } from '../miniApp';
import { ProjectError, type Projects } from '../projects';
import { ScreenError } from '../screens';
import type { Open } from '../workspace';
import { ApiError, match, readObject, send, stringList, text, type Routes } from './common';

// The projects in projects/ (vault/Decisions/0031). One is open at a time.
//
// GET   /api/projects              every project, which one is open, and whether the phone can load it
// POST  /api/projects              make one from { name, description?, screens? } and open it; the
//                                  screens after the template's Home are proposed on Build
// POST  /api/projects/:slug/open   stop the open project and start this one
// PATCH /api/projects/:slug        set what it is for, { description }

export function projectRoutes(options: { projects: Projects; runner: AppRunner; open: Open }): Routes {
  const { projects, runner } = options;
  return async (context) => {
    if (context.pathname !== '/api/projects' && !context.pathname.startsWith('/api/projects/')) return false;
    try {
      return await respond(context);
    } catch (error) {
      if (error instanceof ProjectError || error instanceof ScreenError) throw new ApiError(error.status, error.message);
      if (error instanceof PortTaken) throw new ApiError(409, error.message);
      throw error;
    }
  };

  async function respond({ req, res, method, pathname, checkWrite, checkOrigin }: Parameters<Routes>[0]): Promise<boolean> {
    if (pathname === '/api/projects' && method === 'GET') {
      send(res, 200, { active: options.open.project().slug, ready: await runner.ready(), projects: projects.list() });
      return true;
    }
    if (pathname === '/api/projects' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      const name = text(body, 'name', true);
      const screens = body.screens === undefined ? [] : stringList(body.screens, 'screens');
      const project = await projects.create({ name, description: text(body, 'description') });
      await open(project.slug);
      // The template has a Home screen. The others a person listed are drawn, not written.
      const built = new Set(options.open.screens.view().screens.map((screen) => screen.title.toLowerCase()));
      for (const title of screens.map((each) => each.trim()).filter(Boolean)) {
        if (built.has(title.toLowerCase())) continue;
        try {
          options.open.screens.propose({ title });
          built.add(title.toLowerCase());
        } catch (error) {
          if (!(error instanceof ScreenError)) throw error;
        }
      }
      send(res, 201, { project: projects.get(project.slug) });
      return true;
    }

    const one = match('/api/projects/:slug', pathname);
    if (one && method === 'PATCH') {
      checkWrite();
      const description = text(await readObject(req), 'description');
      if (description === undefined) throw new ApiError(400, 'Send a description');
      send(res, 200, projects.setDescription(one.slug, description));
      return true;
    }

    const opening = match('/api/projects/:slug/open', pathname);
    if (opening && method === 'POST') {
      checkOrigin();
      await open(opening.slug);
      send(res, 200, { active: opening.slug });
      return true;
    }
    return false;
  }

  async function open(slug: string) {
    const project = projects.get(slug);
    await runner.open(project);
    projects.opened(slug);
    options.open.screens.reconcile();
  }
}
