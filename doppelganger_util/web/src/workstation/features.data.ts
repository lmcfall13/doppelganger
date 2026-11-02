/**
 * Tests, constraints and display copy for the todo app's features. These are
 * data attached to node IDs in the code graph; they are never graph nodes.
 * Anything pointing at an ID the current graph lacks is simply not shown.
 */

export interface TestCase {
  id: string;
  /** The handler node the request enters through. */
  node: string;
  name: string;
  request: {
    /** Send the demo user's token. Omitted means the route needs no auth. */
    auth?: boolean;
    body?: Record<string, unknown>;
    params?: Record<string, string>;
  };
  expect: number;
  /** Node to mark red when the test fails. Falls back to where the request stopped. */
  failAt?: string;
}

export interface Constraint {
  id: string;
  node: string;
  text: string;
  by: 'you' | 'agent';
  test?: string | null;
}

/** A user action that never reaches the server, so it has no node. */
export interface DeviceAction {
  id: string;
  name: string;
  description: string;
}

const LOGIN = "server/src/routes/authRoutes.ts#authRoutes.post('/login')";
const LIST = "server/src/routes/todoRoutes.ts#todoRoutes.get('/')";
const ADD = "server/src/routes/todoRoutes.ts#todoRoutes.post('/')";
const TOGGLE = "server/src/routes/todoRoutes.ts#todoRoutes.patch('/:id')";
const REMOVE = "server/src/routes/todoRoutes.ts#todoRoutes.delete('/:id')";

/** Friendly names for handler nodes. Handlers without one show their route. */
export const FEATURE_COPY: Record<string, { name: string; description: string }> = {
  [LOGIN]: { name: 'Log in', description: 'Trade a username and password for a session token.' },
  [LIST]: { name: 'Load to-dos', description: "Fetch the signed-in user's list." },
  [ADD]: { name: 'Add a to-do', description: 'Save a new item for the signed-in user.' },
  [TOGGLE]: { name: 'Mark done', description: 'Check or uncheck one of your items.' },
  [REMOVE]: { name: 'Delete a to-do', description: 'Remove one of your items for good.' },
};

export const DEVICE_ACTIONS: DeviceAction[] = [
  { id: 'device:logout', name: 'Log out', description: 'Forgets the token on this device. Nothing is sent to the server.' },
];

export const TESTS: TestCase[] = [
  { id: 'login_ok', node: LOGIN, name: 'Valid credentials sign in', request: { body: { username: 'urja', password: 'urja04' } }, expect: 200 },
  { id: 'login_bad', node: LOGIN, name: 'Wrong password gets a generic 401', request: { body: { username: 'urja', password: 'hunter2' } }, expect: 401 },
  { id: 'login_inject', node: LOGIN, name: 'SQL injection in the username', request: { body: { username: "' OR 1=1 --", password: 'x' } }, expect: 401 },
  { id: 'list_ok', node: LIST, name: 'Returns only my to-dos', request: { auth: true }, expect: 200 },
  { id: 'list_noauth', node: LIST, name: 'Missing token is refused', request: { auth: false }, expect: 401 },
  { id: 'add_ok', node: ADD, name: 'Normal title is saved', request: { auth: true, body: { title: 'Book a CS 329M room' } }, expect: 201 },
  { id: 'add_inject', node: ADD, name: 'SQL in the title is stored as plain text', request: { auth: true, body: { title: "'); DROP TABLE todos;--" } }, expect: 201 },
  {
    id: 'add_empty',
    node: ADD,
    name: 'Whitespace-only title is rejected',
    request: { auth: true, body: { title: '   ' } },
    expect: 400,
    failAt: 'server/src/services/todoService.ts#createTodo',
  },
  { id: 'add_noauth', node: ADD, name: 'Missing token is refused', request: { auth: false, body: { title: 'Sneaky' } }, expect: 401 },
  { id: 'toggle_ok', node: TOGGLE, name: 'Mark my own to-do done', request: { auth: true, params: { id: 't_2' }, body: { done: true } }, expect: 200 },
  {
    id: 'toggle_other',
    node: TOGGLE,
    name: "Someone else's to-do reads as not found",
    request: { auth: true, params: { id: 't_99' }, body: { done: true } },
    expect: 404,
  },
  { id: 'del_ok', node: REMOVE, name: 'Delete my own to-do', request: { auth: true, params: { id: 't_3' } }, expect: 204 },
  { id: 'del_other', node: REMOVE, name: "Someone else's to-do reads as not found", request: { auth: true, params: { id: 't_99' } }, expect: 404 },
];

export const CONSTRAINTS: Constraint[] = [
  { id: 'c1', node: 'server/src/services/todoService.ts#createTodo', text: 'Reject empty or whitespace-only titles', by: 'you', test: 'add_empty' },
  { id: 'c2', node: 'server/src/store/sqliteStore.ts#createSqliteStore.insertTodo', text: 'Use bound parameters, never string-built SQL', by: 'agent', test: 'add_inject' },
  { id: 'c3', node: LOGIN, text: 'Never reveal whether the username or the password was wrong', by: 'you', test: 'login_bad' },
  { id: 'c4', node: 'server/src/store/sqliteStore.ts#createSqliteStore.findUserByUsername', text: 'Look users up with a bound parameter', by: 'agent', test: 'login_inject' },
  { id: 'c5', node: 'server/src/services/todoService.ts#findOwnedTodo', text: 'Only the owner can change or delete a to-do', by: 'you', test: 'toggle_other' },
  { id: 'c6', node: 'server/src/middleware/requireAuth.ts#requireAuth›fn', text: 'Every to-do route needs a valid token', by: 'agent', test: 'list_noauth' },
  { id: 'c7', node: 'server/src/services/authService.ts#createUser', text: 'Usernames are unique', by: 'you', test: null },
];
