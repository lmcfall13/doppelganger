import type { DataSide } from '../dataFlow';
import { ScreenError, type ScreenService } from '../screens';
import { ApiError, match, readObject, send, text, type Routes } from './common';

// What moves between the Build tab's screens (vault/Decisions/0037): data items, what each
// screen needs and provides, and the wires between them. These are records only, and the
// page and the agent (through Build's tools, doppelganger_util/mcp-build) make them with the
// same routes, so anything a person draws, the agent can draw too. Every write answers with
// the record made, or with the whole Build map after a delete; the map also streams to the page.
//
// POST   /api/data                        record a data item, { name, kind, description?, area?, condition? }
//                                         (kind: link, passed when a screen opens; app, kept app-wide; server, loaded from it)
//                                         (area: gate or scope, an area on the map round the screens that need it, 0038)
// PATCH  /api/data/:name                  { name?, kind?, description?, area?, condition? }; a new name carries its uses
//                                         and wires; area '' or 'none' marks no area
// DELETE /api/data/:name                  take back an item, with its uses and wires
// POST   /api/uses                        { node, item, side }: a screen needs or provides an item
// DELETE /api/uses/:node/:side/:item      take that back, with the wires to or from it
// POST   /api/wires                       { item, from, to }: from provides item to to, which is given the need if missing
// DELETE /api/wires/:item/:from/:to       remove a wire

const PREFIXES = ['/api/data', '/api/uses', '/api/wires'];

export function dataRoutes(options: { screens: ScreenService }): Routes {
  const { screens } = options;
  return async (context) => {
    if (!PREFIXES.some((prefix) => context.pathname === prefix || context.pathname.startsWith(`${prefix}/`))) return false;
    try {
      return await respond(context);
    } catch (error) {
      if (error instanceof ScreenError) throw new ApiError(error.status, error.message);
      throw error;
    }
  };

  async function respond({ req, res, method, pathname, checkWrite, checkOrigin }: Parameters<Routes>[0]): Promise<boolean> {
    let p: Record<string, string> | null;

    if (pathname === '/api/data' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, screens.proposeItem({ name: text(body, 'name', true), kind: text(body, 'kind', true), description: text(body, 'description'), area: areaText(body), condition: text(body, 'condition') }));
      return true;
    }
    if ((p = match('/api/data/:name', pathname))) {
      if (method === 'PATCH') {
        checkWrite();
        const body = await readObject(req);
        send(res, 200, screens.updateItem(p.name, { name: text(body, 'name'), kind: text(body, 'kind'), description: text(body, 'description'), area: areaText(body), condition: text(body, 'condition') }));
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        screens.removeItem(p.name);
        send(res, 200, screens.view());
        return true;
      }
    }

    if (pathname === '/api/uses' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, screens.addUse(text(body, 'node', true), text(body, 'item', true), side(text(body, 'side', true))));
      return true;
    }
    if ((p = match('/api/uses/:node/:side/:item', pathname)) && method === 'DELETE') {
      checkOrigin();
      screens.removeUse(p.node, p.item, side(p.side));
      send(res, 200, screens.view());
      return true;
    }

    if (pathname === '/api/wires' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, screens.wire(text(body, 'item', true), text(body, 'from', true), text(body, 'to', true)));
      return true;
    }
    if ((p = match('/api/wires/:item/:from/:to', pathname)) && method === 'DELETE') {
      checkOrigin();
      screens.unwire(p.item, p.from, p.to);
      send(res, 200, screens.view());
      return true;
    }

    return false;
  }
}

/** An area, where null (as an agent may send) means none. */
function areaText(body: Record<string, unknown>): string | undefined {
  return body.area === null ? '' : text(body, 'area');
}

function side(value: string): DataSide {
  if (value !== 'needs' && value !== 'provides') throw new ApiError(400, 'side must be needs or provides');
  return value;
}
