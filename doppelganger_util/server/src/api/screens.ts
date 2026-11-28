import { linkHandoff, navigationHandoff, screenHandoff } from '../handoff';
import { addLink, addUnlisted, CodeError, createScreen, screenName, typecheck } from '../screenCode';
import { ScreenError, type ScreenService } from '../screens';
import { ApiError, match, readObject, send, text, type Routes } from './common';

// The Build tab's screens and links in the open project (vault/Decisions/0033). Drawing
// proposes; only the routes marked "code" write code, and only the agent calls them, through
// Build's tools, after a person has approved the change.
//
// GET    /api/screens                     every screen (proposed, built or gone) and every recorded link
// POST   /api/screens                     propose one, { title, description?, designNotes?, from? }
// PATCH  /api/screens/:name               { title } renames a proposed one; { description, from? } says what it is for;
//                                         { designNotes } says how it should look, for the Design agent
//                                         (from 'person' by default, the truth; 'generated' never replaces a person's)
// DELETE /api/screens/:name               take back a proposed screen, or let go of a gone one
// POST   /api/screens/:name/build         the message that hands a proposed screen to the agent
// POST   /api/screens/:name/create        code: write the screen from the template and register it, { title?, beside? }
// POST   /api/screens/:name/list          code: register a screen file the navigator doesn't use yet
// POST   /api/screens/:name/navigation/build  the message asking the Design agent where and how the screen is reached
// POST   /api/links                       record a link, { from, to, how? }; with by: agent, the Design agent suggests it
//                                         (how: the control on `from` that opens `to`, "a See details row on each habit")
// PATCH  /api/links/:from/:to             { how?, accept? }: change how it opens, or accept a suggested link (the person only)
// DELETE /api/links/:from/:to             remove a link's record, or dismiss a suggested one
// POST   /api/links/:from/:to/build       the message that hands a link to the agent
// POST   /api/links/write                 code: add the button on `from` that opens `to`, { from, to }
// POST   /api/typecheck                   type errors in the phone app

export function screenRoutes(options: { screens: ScreenService; projectDir: () => string; projectName: () => string; repoRoot: string }): Routes {
  const { screens } = options;
  return async (context) => {
    const { pathname } = context;
    if (!pathname.startsWith('/api/screens') && !pathname.startsWith('/api/links') && pathname !== '/api/typecheck') return false;
    try {
      return await respond(context);
    } catch (error) {
      if (error instanceof ScreenError || error instanceof CodeError) throw new ApiError(error.status, error.message);
      throw error;
    }
  };

  /** Code changed: read it again, then answer with the screens as they are now. */
  const reread = () => {
    screens.reconcile();
    return screens.view();
  };

  async function respond({ req, res, method, pathname, checkWrite, checkOrigin }: Parameters<Routes>[0]): Promise<boolean> {
    let p: Record<string, string> | null;

    if (pathname === '/api/screens' && method === 'GET') {
      send(res, 200, screens.view());
      return true;
    }
    if (pathname === '/api/screens' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, screens.propose({ title: text(body, 'title', true), description: text(body, 'description'), designNotes: text(body, 'designNotes'), from: text(body, 'from') }));
      return true;
    }
    if (pathname === '/api/links' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      const from = text(body, 'from', true);
      const to = text(body, 'to', true);
      const how = text(body, 'how');
      if (text(body, 'by') === 'agent') send(res, 201, screens.suggestLink(from, to, how ?? ''));
      else send(res, 201, screens.proposeLink(from, to, how));
      return true;
    }
    if (pathname === '/api/links/write' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      addLink(options.projectDir(), text(body, 'from', true), text(body, 'to', true));
      send(res, 200, reread());
      return true;
    }
    if (pathname === '/api/typecheck' && method === 'POST') {
      checkOrigin();
      const errors = await typecheck(options.repoRoot, options.projectDir());
      send(res, 200, { ok: errors.length === 0, errors });
      return true;
    }

    if ((p = match('/api/screens/:name', pathname))) {
      if (method === 'PATCH') {
        checkWrite();
        const body = await readObject(req);
        const title = text(body, 'title');
        const description = text(body, 'description');
        const designNotes = text(body, 'designNotes');
        if (title === undefined && description === undefined && designNotes === undefined) throw new ApiError(400, 'Send a title, a description or design notes');
        let result = undefined as unknown;
        if (title !== undefined) result = screens.rename(p.name, title);
        if (designNotes !== undefined) result = screens.setDesignNotes(p.name, designNotes);
        if (description !== undefined) {
          const from = text(body, 'from') ?? 'person';
          if (from !== 'person' && from !== 'generated') throw new ApiError(400, "from is 'person' or 'generated'");
          result = screens.describe(p.name, description, from);
        }
        send(res, 200, result);
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        if (screens.screen(p.name)?.status === 'gone') screens.forget(p.name);
        else screens.cancel(p.name);
        send(res, 200, screens.view());
        return true;
      }
    }

    if ((p = match('/api/screens/:name/navigation/build', pathname)) && method === 'POST') {
      checkOrigin();
      const screen = screens.screen(p.name);
      if (!screen || screen.status === 'gone') throw new ApiError(404, `No screen called ${p.name}`);
      send(res, 200, { message: navigationHandoff(options.projectName(), screens.view(), screen) });
      return true;
    }
    if ((p = match('/api/screens/:name/:action', pathname)) && method === 'POST') {
      const { name, action } = p;
      if (action === 'build') {
        checkOrigin();
        const screen = screens.screen(name);
        if (!screen) throw new ApiError(404, `No screen called ${name}`);
        if (screen.status !== 'proposed') throw new ApiError(409, `${screen.title} is ${screen.status}, not proposed`);
        send(res, 200, { message: screenHandoff(options.projectName(), screens.view(), screen) });
        return true;
      }
      if (action === 'create') {
        checkWrite();
        const body = await readObject(req);
        const proposed = screens.screen(name);
        const title = text(body, 'title') ?? proposed?.title;
        if (!title) throw new ApiError(400, `${name} isn't proposed, so give it a title`);
        if (screenName(title) !== name && !proposed) throw new ApiError(400, `The title ${title} doesn't make the route name ${name}`);
        createScreen(options.projectDir(), { name, title, beside: text(body, 'beside') });
        send(res, 201, reread());
        return true;
      }
      if (action === 'list') {
        checkOrigin();
        addUnlisted(options.projectDir(), name);
        send(res, 201, reread());
        return true;
      }
      return false;
    }

    if ((p = match('/api/links/:from/:to', pathname)) && method === 'PATCH') {
      checkWrite();
      const body = await readObject(req);
      const how = text(body, 'how');
      const byAgent = text(body, 'by') === 'agent';
      const link = screens.view().links.find((each) => each.from === p!.from && each.to === p!.to);
      if (!link) throw new ApiError(404, `No link from ${p.from} to ${p.to}`);
      if (byAgent && (!link.suggested || body.accept)) throw new ApiError(403, 'Only the person accepts a link, or changes one they recorded: suggest a change in your reply instead');
      if (body.accept === true) send(res, 200, screens.acceptLink(p.from, p.to, how));
      else if (how !== undefined) send(res, 200, screens.describeLink(p.from, p.to, how));
      else throw new ApiError(400, 'Send how, or accept: true');
      return true;
    }
    if ((p = match('/api/links/:from/:to', pathname)) && method === 'DELETE') {
      checkOrigin();
      screens.cancelLink(p.from, p.to);
      send(res, 200, screens.view());
      return true;
    }
    if ((p = match('/api/links/:from/:to/build', pathname)) && method === 'POST') {
      checkOrigin();
      const map = screens.view();
      const link = map.links.find((each) => each.from === p!.from && each.to === p!.to);
      if (!link) throw new ApiError(404, `No link from ${p.from} to ${p.to}`);
      if (link.suggested) throw new ApiError(409, 'This link is only suggested: accept it first');
      const from = screens.screen(p.from)!;
      const to = screens.screen(p.to)!;
      // A link to or from a screen that isn't built goes with that screen.
      const proposed = [from, to].find((screen) => screen.status === 'proposed');
      const message = proposed ? screenHandoff(options.projectName(), map, proposed) : linkHandoff(options.projectName(), map, from, to);
      send(res, 200, { message });
      return true;
    }
    return false;
  }
}
