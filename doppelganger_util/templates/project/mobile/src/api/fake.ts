import type { Health } from '@__SLUG__/shared';

// The fake server for build mode (../buildMode.ts): what each route answers on Doppelgänger's
// Build tab instead of the real server. Keep a fake for every route in client.ts, and fake records
// that look like real ones. Changes made here stay until the page reloads.

type Handler = (input: { params: Record<string, string>; body: unknown; token?: string }) => unknown;

/**
 * One fake per route, keyed like the server's: 'GET /todos', 'PATCH /todos/:id'. Keep fake
 * records in a variable here, so a change on one screen shows on the others.
 */
const routes: Record<string, Handler> = {
  'GET /health': (): Health => ({ ok: true }),
};

/** Answers a request from the fakes, or fails naming the route that has none. */
export async function fakeRequest<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  for (const [key, handler] of Object.entries(routes)) {
    const [routeMethod, pattern] = key.split(' ');
    const params = routeMethod === method ? match(pattern, path) : null;
    if (params) return handler({ params, body, token }) as T;
  }
  throw new Error(`Build mode has no fake for ${method} ${path}: add one to mobile/src/api/fake.ts`);
}

function match(pattern: string, path: string): Record<string, string> | null {
  const want = pattern.split('/');
  const got = path.split('?')[0].split('/');
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = decodeURIComponent(got[i]);
    else if (want[i] !== got[i]) return null;
  }
  return params;
}
