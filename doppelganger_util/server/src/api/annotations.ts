import { notesHandoff } from '../handoff';
import { ScreenError, type ScreenService } from '../screens';
import { ApiError, match, readObject, send, text, type Routes } from './common';

// Annotations on Build's screens: boxes, comments and sketches drawn on the phone, each with
// what should change there (doppelganger_util/server/src/annotations.ts). The page and the
// agent (Build's tools, doppelganger_util/mcp-build) use the same routes. The agent says so
// with from: agent, and may only mark one addressed, reply, and remove its own.
//
// POST   /api/annotations                 { screen, kind, x, y, w?, h?, points?, text?, from? }
//                                         (kind: box, comment or sketch; positions are fractions of the screen)
// PATCH  /api/annotations/:id             { text?, status?, reply?, from? } (status: open, addressed, resolved)
// DELETE /api/annotations/:id             ?from=agent when the agent removes its own
// POST   /api/screens/:name/notes/build   the message that hands a screen's open annotations to the agent

export function annotationRoutes(options: { screens: ScreenService; projectName: () => string }): Routes {
  const { screens } = options;
  return async (context) => {
    const { pathname } = context;
    if (!(pathname === '/api/annotations' || pathname.startsWith('/api/annotations/') || /^\/api\/screens\/[^/]+\/notes\/build$/.test(pathname))) return false;
    try {
      return await respond(context);
    } catch (error) {
      if (error instanceof ScreenError) throw new ApiError(error.status, error.message);
      throw error;
    }
  };

  async function respond({ req, res, method, pathname, checkWrite, checkOrigin }: Parameters<Routes>[0]): Promise<boolean> {
    let p: Record<string, string> | null;

    if (pathname === '/api/annotations' && method === 'GET') {
      send(res, 200, screens.view().annotations);
      return true;
    }
    if (pathname === '/api/annotations' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(
        res,
        201,
        screens.annotate({
          screen: text(body, 'screen', true),
          kind: text(body, 'kind', true),
          x: body.x as number | undefined,
          y: body.y as number | undefined,
          w: body.w as number | undefined,
          h: body.h as number | undefined,
          points: body.points,
          text: text(body, 'text'),
          from: text(body, 'from'),
        }),
      );
      return true;
    }
    if ((p = match('/api/annotations/:id', pathname))) {
      if (method === 'PATCH') {
        checkWrite();
        const body = await readObject(req);
        send(res, 200, screens.updateAnnotation(p.id, { text: text(body, 'text'), status: text(body, 'status'), reply: text(body, 'reply'), from: text(body, 'from') }));
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        const from = new URL(req.url ?? '', 'http://localhost').searchParams.get('from') ?? undefined;
        screens.removeAnnotation(p.id, from);
        send(res, 200, screens.view());
        return true;
      }
    }
    if ((p = match('/api/screens/:name/notes/build', pathname)) && method === 'POST') {
      checkOrigin();
      const screen = screens.screen(p.name);
      if (!screen) throw new ApiError(404, `No screen called ${p.name}`);
      const map = screens.view();
      if (!map.annotations.some((note) => note.screen === screen.name && note.status === 'open')) throw new ApiError(409, `${screen.title} has no open annotations`);
      send(res, 200, { message: notesHandoff(options.projectName(), map, screen) });
      return true;
    }
    return false;
  }
}
