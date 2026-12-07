import { ADAPTER_TYPES, isAdapterType, type AdapterResult, type AdapterType } from '@doppelganger/adapters';
import { summarize } from '../adapterSummary';
import type { AdapterStatus } from '../projectAdapters';
import { ApiError, match, readObject, send, stringList, type Routes } from './common';

// The open project's adapters (vault/Specs/Adapters.md), for the agent that writes them and the page.
//
// GET  /api/adapters             each adapter the project lists, and whether it is working
// POST /api/adapters/:type/run   run one now, with { args?, full? }; the answer is its status, counts
//                                to check against the code, and the whole output only if full is true

export interface AdapterService {
  list(): AdapterStatus[];
  run(type: AdapterType, args: string[]): Promise<AdapterResult>;
  /** Reads the project again through its adapters, as after a change to its code. */
  reload(): Promise<void>;
}

const MAX_ARGS = 20;
const MAX_ARG_LENGTH = 500;

export function adapterRoutes(adapters: AdapterService): Routes {
  return async ({ req, res, method, pathname, checkWrite }) => {
    if (pathname === '/api/adapters' && method === 'GET') {
      send(res, 200, { adapters: adapters.list() });
      return true;
    }

    const one = match('/api/adapters/:type/run', pathname);
    if (one && method === 'POST') {
      checkWrite();
      if (!isAdapterType(one.type)) throw new ApiError(404, `There is no adapter type ${one.type}. The types are ${ADAPTER_TYPES.join(', ')}`);
      const body = await readObject(req);
      const args = body.args === undefined ? [] : stringList(body.args, 'args');
      if (args.length > MAX_ARGS || args.some((arg) => arg.length > MAX_ARG_LENGTH)) throw new ApiError(400, `args can have at most ${MAX_ARGS} items of ${MAX_ARG_LENGTH} characters`);
      if (body.full !== undefined && typeof body.full !== 'boolean') throw new ApiError(400, 'full must be true or false');
      const result = await adapters.run(one.type, args);
      // The adapter, or its manifest entry, may have just been written: read the project again through it.
      await adapters.reload();
      send(res, 200, summarize(result, body.full === true));
      return true;
    }
    return false;
  };
}
