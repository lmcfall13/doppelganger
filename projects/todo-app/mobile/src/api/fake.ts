import type { AddFriendInput, CreateTodoInput, FriendProgress, LoginRequest, LoginResponse, MyProfile, Todo, UpdateMyProfileInput, UpdateTodoInput, UserProfile } from '@todo/shared';

// The fake server for build mode (../buildMode.ts): what each route answers on Doppelgänger's
// Build tab instead of the real server. Keep a fake for every route in client.ts. Changes made
// while designing stay until the page reloads, and never reach the real database.

/** The fake user Build's phone starts signed in as. */
export const FAKE_SESSION: LoginResponse = { token: 'fake-token', user: { id: 'user-sam', username: 'sam' } };

let next = 4;
const day = (n: number) => new Date(Date.UTC(2026, 10, 20 + n)).toISOString();
let todos: Todo[] = [
  { id: 'todo-1', ownerId: 'user-sam', title: 'Water the plants', done: true, createdAt: day(0), completedAt: day(1) },
  { id: 'todo-2', ownerId: 'user-sam', title: 'Plan the weekend trip', done: false, createdAt: day(1), completedAt: null },
  { id: 'todo-3', ownerId: 'user-sam', title: 'Return the library books', done: false, createdAt: day(2), completedAt: null },
];

let friends: FriendProgress[] = [
  // No picture links, so Build's phone never reaches outside for an image: each shows its initial.
  { id: 'user-ana', username: 'ana', avatarUrl: null, doneToday: 4, streak: 12 },
  { id: 'user-kofi', username: 'kofi', avatarUrl: null, doneToday: 2, streak: 5 },
  { id: 'user-mei', username: 'mei', avatarUrl: null, doneToday: 0, streak: 0 },
];

// Profiles. Times count back from now, so the history always has a Today and a Yesterday.
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
const done = (id: string, title: string, hours: number) => ({ id, title, completedAt: ago(hours) });

const profiles: Record<string, Omit<UserProfile, 'isFriend'>> = {
  'user-ana': {
    id: 'user-ana', username: 'ana', avatarUrl: null, streak: 12, doneToday: 4,
    history: [
      done('ana-1', 'Finish the slide deck', 1),
      done('ana-2', 'Call the dentist', 3),
      done('ana-3', 'Pick up the dry cleaning', 4),
      done('ana-4', 'Book train tickets', 5),
      done('ana-5', 'Water the plants', 26),
      done('ana-6', 'Send rent', 29),
      done('ana-7', 'Run 5k', 50),
      done('ana-8', 'Read two chapters', 75),
    ],
  },
  'user-kofi': {
    id: 'user-kofi', username: 'kofi', avatarUrl: null, streak: 5, doneToday: 2,
    history: [
      done('kofi-1', 'Fix the bike chain', 2),
      done('kofi-2', 'Reply to the landlord', 6),
      done('kofi-3', 'Make soup for the week', 27),
      done('kofi-4', 'Practise guitar', 52),
    ],
  },
  // A friend with nothing finished yet: the empty history.
  'user-mei': { id: 'user-mei', username: 'mei', avatarUrl: null, streak: 0, doneToday: 0, history: [] },
  // Not a friend yet: Build's phone opens Profile on jules, to show Add friend.
  'user-jules': {
    id: 'user-jules', username: 'jules', avatarUrl: null, streak: 3, doneToday: 1,
    history: [
      done('jules-1', 'Clean out the fridge', 2),
      done('jules-2', 'Write a thank-you card', 25),
      done('jules-3', 'Repot the fern', 49),
    ],
  },
};

/** Whose profile Build's phone shows when Profile opens with no one chosen. */
export const FAKE_PROFILE_ID = 'user-jules';

/** The signed-in fake user's own profile. */
let me: MyProfile = { id: FAKE_SESSION.user.id, username: FAKE_SESSION.user.username, avatarUrl: null };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Handler = (input: { params: Record<string, string>; body: unknown; token?: string }) => unknown;

/** One fake per route, keyed like the server's. */
const routes: Record<string, Handler> = {
  'POST /auth/login': ({ body }): LoginResponse => ({ ...FAKE_SESSION, user: { ...FAKE_SESSION.user, username: (body as LoginRequest).username } }),
  'GET /todos': (): Todo[] => [...todos],
  'POST /todos': ({ body }): Todo => {
    const todo: Todo = { id: `todo-${next++}`, ownerId: FAKE_SESSION.user.id, title: (body as CreateTodoInput).title, done: false, createdAt: new Date().toISOString(), completedAt: null };
    todos = [...todos, todo];
    return todo;
  },
  'PATCH /todos/:id': ({ params, body }): Todo => {
    const found = todos.find((todo) => todo.id === params.id);
    if (!found) throw new Error('Todo not found');
    const done = (body as UpdateTodoInput).done;
    const updated = { ...found, done, completedAt: done ? (found.completedAt ?? new Date().toISOString()) : null };
    todos = todos.map((todo) => (todo.id === updated.id ? updated : todo));
    return updated;
  },
  'DELETE /todos/:id': ({ params }) => {
    todos = todos.filter((todo) => todo.id !== params.id);
    return undefined;
  },
  'GET /friends': (): FriendProgress[] => [...friends],
  // A short wait, so the loading state shows. An unknown id fails, to show the error state.
  'GET /users/:id/profile': async ({ params }): Promise<UserProfile> => {
    await wait(500);
    const profile = profiles[params.id];
    if (!profile) throw new Error('No one has that profile');
    return { ...profile, isFriend: friends.some((friend) => friend.id === params.id) };
  },
  'GET /me/profile': async (): Promise<MyProfile> => {
    await wait(400);
    return { ...me };
  },
  // A name someone else has (ana, kofi, mei, jules) fails, to show the save error.
  'PATCH /me/profile': async ({ body }): Promise<MyProfile> => {
    await wait(500);
    const username = (body as UpdateMyProfileInput).username.trim();
    if (username.length < 1 || username.length > 30) throw new Error('A name is 1 to 30 characters');
    const taken = Object.values(profiles).some((p) => p.username.toLowerCase() === username.toLowerCase());
    if (taken) throw new Error(`Someone already goes by ${username}`);
    me = { ...me, username };
    return { ...me };
  },
  'POST /friends': async ({ body }): Promise<FriendProgress> => {
    await wait(400);
    const profile = profiles[(body as AddFriendInput).userId];
    if (!profile) throw new Error('No one has that profile');
    const existing = friends.find((friend) => friend.id === profile.id);
    if (existing) return existing;
    const row: FriendProgress = { id: profile.id, username: profile.username, avatarUrl: profile.avatarUrl, doneToday: profile.doneToday, streak: profile.streak };
    friends = [...friends, row];
    return row;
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
