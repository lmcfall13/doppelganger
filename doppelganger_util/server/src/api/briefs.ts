import { briefHandoff, testHandoff } from '../handoff';
import { ScreenError, type ScreenService } from '../screens';
import { ApiError, match, readObject, send, text, type Routes } from './common';

// Design briefs (doppelganger_util/server/src/briefs.ts, vault/Decisions/0040): the Design
// agent's hand-off to the Build agent. The Design agent drafts one with Build's tools
// (doppelganger_util/mcp-build); the person hands it off from the Design tab; the Build and Test
// agents move it on with set_brief_status. Handing it to an agent (/build, /test) is the page's
// own action, so it has no tool.
//
// GET    /api/briefs                      every brief, and the fake routes no server route answers yet
// POST   /api/briefs                      draft a brief, { title, summary?, screens?, routes?, limits? }
//                                         (routes: [{ route: 'GET /todos', takes?, returns?, why? }])
// PATCH  /api/briefs/:id                  { title?, summary?, screens?, routes?, limits? }, while a draft or sent back
// DELETE /api/briefs/:id                  take back a draft
// POST   /api/briefs/:id/status           { status, note? } (building, needs_design, testing or done)
// POST   /api/briefs/:id/build            hand it to the Build agent: freezes its contract, and answers { message }
// POST   /api/briefs/:id/test             hand it to the Test agent: answers { message }

export function briefRoutes(options: { screens: ScreenService; projectName: () => string }): Routes {
  const { screens } = options;
  return async (context) => {
    if (!(context.pathname === '/api/briefs' || context.pathname.startsWith('/api/briefs/'))) return false;
    try {
      return await respond(context);
    } catch (error) {
      if (error instanceof ScreenError) throw new ApiError(error.status, error.message);
      throw error;
    }
  };

  async function respond({ req, res, method, pathname, checkWrite, checkOrigin }: Parameters<Routes>[0]): Promise<boolean> {
    let p: Record<string, string> | null;

    if (pathname === '/api/briefs' && method === 'GET') {
      const map = screens.view();
      send(res, 200, { briefs: map.briefs, openRoutes: map.openRoutes });
      return true;
    }
    if (pathname === '/api/briefs' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, screens.draftBrief({ title: text(body, 'title', true), summary: text(body, 'summary'), screens: body.screens, routes: body.routes, limits: text(body, 'limits') }));
      return true;
    }
    if ((p = match('/api/briefs/:id', pathname))) {
      if (method === 'PATCH') {
        checkWrite();
        const body = await readObject(req);
        send(res, 200, screens.updateBrief(p.id, { title: text(body, 'title'), summary: text(body, 'summary'), screens: body.screens, routes: body.routes, limits: text(body, 'limits') }));
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        screens.removeBrief(p.id);
        send(res, 200, screens.view());
        return true;
      }
    }
    if ((p = match('/api/briefs/:id/status', pathname)) && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 200, screens.setBriefStatus(p.id, text(body, 'status', true), text(body, 'note')));
      return true;
    }
    if ((p = match('/api/briefs/:id/build', pathname)) && method === 'POST') {
      checkOrigin();
      const brief = screens.handOffBrief(p.id);
      send(res, 200, { brief, message: briefHandoff(options.projectName(), screens.view(), brief) });
      return true;
    }
    if ((p = match('/api/briefs/:id/test', pathname)) && method === 'POST') {
      checkOrigin();
      const brief = screens.brief(p.id);
      if (brief.status !== 'testing' && brief.status !== 'done') throw new ApiError(409, `Brief ${brief.id} is ${brief.status.replace('_', ' ')}: the Build agent sets it to testing when it's built`);
      send(res, 200, { brief, message: testHandoff(options.projectName(), brief) });
      return true;
    }
    return false;
  }
}
