import type { CreateTodoInput, LoginRequest, LoginResponse, Todo, UpdateTodoInput } from '@todo/shared';

// The fake server for build mode (../buildMode.ts): what each route answers on Doppelgänger's
// Build tab instead of the real server. Keep a fake for every route in client.ts. Changes made
// while designing stay until the page reloads, and never reach the real database.

/** The fake user Build's phone starts signed in as. */
export const FAKE_SESSION: LoginResponse = { token: 'fake-token', user: { id: 'user-sam', username: 'sam' } };

let next = 4;
const day = (n: number) => new Date(Date.UTC(2026, 10, 20 + n)).toISOString();
let todos: Todo[] = [
  { id: 'todo-1', ownerId: 'user-sam', title: 'Water the plants', done: true, createdAt: day(0) },
  { id: 'todo-2', ownerId: 'user-sam', title: 'Plan the weekend trip', done: false, createdAt: day(1) },
  { id: 'todo-3', ownerId: 'user-sam', title: 'Return the library books', done: false, createdAt: day(2) },
];

type Handler = (input: { params: Record<string, string>; body: unknown; token?: string }) => unknown;

/** One fake per route, keyed like the server's. */
const routes: Record<string, Handler> = {
  'POST /auth/login': ({ body }): LoginResponse => ({ ...FAKE_SESSION, user: { ...FAKE_SESSION.user, username: (body as LoginRequest).username } }),
  'GET /todos': (): Todo[] => [...todos],
  'POST /todos': ({ body }): Todo => {
    const todo: Todo = { id: `todo-${next++}`, ownerId: FAKE_SESSION.user.id, title: (body as CreateTodoInput).title, done: false, createdAt: new Date().toISOString() };
    todos = [...todos, todo];
    return todo;
  },
  'PATCH /todos/:id': ({ params, body }): Todo => {
    const found = todos.find((todo) => todo.id === params.id);
    if (!found) throw new Error('Todo not found');
    const updated = { ...found, done: (body as UpdateTodoInput).done };
    todos = todos.map((todo) => (todo.id === updated.id ? updated : todo));
    return updated;
  },
  'DELETE /todos/:id': ({ params }) => {
    todos = todos.filter((todo) => todo.id !== params.id);
    return undefined;
  },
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
