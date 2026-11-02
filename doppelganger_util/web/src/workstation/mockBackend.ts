import type { Graph } from '@doppelganger/extractor/schema';
import { findEntryNode, matchEntry } from '@doppelganger/extractor/queries';
import { nodeLabel } from './labels';
import { buildTrace, type TraceBranch } from './trace';
import type { ApiRequest, Backend, TraceReply, TraceResult } from './types';

/**
 * Stand-in for the todo-app server so the Workstation runs without a backend.
 * Routes are keyed by the same "METHOD /path" strings as `GraphNode.entry`, so
 * this can be swapped for examples/todo-app/server. Each route says how the
 * request ended (a label, where it stopped, which calls it skipped); the path
 * itself is always walked from the graph by `buildTrace`.
 */

interface User {
  id: string;
  username: string;
  password: string;
}

interface Todo {
  id: string;
  owner: string;
  text: string;
  done: boolean;
}

interface Db {
  users: User[];
  todos: Todo[];
  tokens: Record<string, string>;
  next: number;
}

export const DEMO_TOKEN = 'tk_9f3a2c21';

const seed = (): Db => ({
  users: [
    { id: 'u_urja', username: 'urja', password: 'urja04' },
    { id: 'u_luke', username: 'luke', password: 'cs329m' },
    { id: 'u_mo', username: 'mo', password: 'pa55' },
  ],
  todos: [
    { id: 't_1', owner: 'u_urja', text: 'Buy milk', done: false },
    { id: 't_2', owner: 'u_urja', text: 'Read the SWE-bench paper', done: true },
    { id: 't_3', owner: 'u_urja', text: 'Send code-graph examples', done: false },
    { id: 't_99', owner: 'u_mo', text: 'Water the plants', done: false },
  ],
  tokens: { [DEMO_TOKEN]: 'u_urja' },
  next: 4,
});

const publicTodo = (t: Todo) => ({ id: t.id, text: t.text, done: t.done });
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export interface MockOutcome extends TraceBranch {
  reply: TraceReply;
  label: string;
}

type Route = (req: ApiRequest & { params: Record<string, string> }) => MockOutcome;

const reply = (code: number, text: string, body: unknown = null): TraceReply => ({ code, text, body });

export interface MockServer {
  /** A valid token for the demo user, for tests that need to be signed in. */
  demoToken: string;
  handle(method: string, path: string, req: ApiRequest): MockOutcome | null;
}

export function createMockServer(): MockServer {
  const db = seed();

  const issueToken = (userId: string) => {
    const token = userId === 'u_urja' ? DEMO_TOKEN : `tk_${userId.slice(2, 10).padEnd(8, '0')}`;
    db.tokens[token] = userId;
    return token;
  };

  /** What requireAuth does before handing on: a user, or a 401 that ends the request. */
  const auth = (token: string | null | undefined): { user: User } | { denied: MockOutcome } => {
    if (!token) {
      return {
        denied: { reply: reply(401, 'Unauthorized', { error: 'Log in first' }), label: '401 no token', halt: { at: 'requireAuth', early: true } },
      };
    }
    const user = db.users.find(u => u.id === db.tokens[token]);
    if (!user) {
      return { denied: { reply: reply(401, 'Unauthorized', { error: 'Log in first' }), label: '401 unknown token', halt: { at: 'requireAuth' } } };
    }
    return { user };
  };

  const routes: Record<string, Route> = {
    'POST /auth/login'({ body = {} }) {
      const username = str(body.username);
      const user = db.users.find(u => u.username === username);
      const skip = ['createUser'];
      if (!user || user.password !== body.password) {
        return {
          reply: reply(401, 'Unauthorized', { error: 'Invalid username or password' }),
          label: '401 wrong username or password',
          halt: { at: 'login' },
          skip,
        };
      }
      const token = issueToken(user.id);
      return { reply: reply(200, 'OK', { token, user: { id: user.id, username } }), label: '200 signed in', skip };
    },

    'POST /auth/register'({ body = {} }) {
      const username = str(body.username).trim();
      if (db.users.some(u => u.username === username)) {
        return { reply: reply(409, 'Conflict', { error: 'Username taken' }), label: '409 username taken' };
      }
      const id = 'u_' + username.toLowerCase().replace(/[^a-z0-9]/g, '');
      db.users.push({ id, username, password: str(body.password) });
      return { reply: reply(201, 'Created', { token: issueToken(id), user: { id, username } }), label: '201 account created' };
    },

    'GET /todos'({ token }) {
      const a = auth(token);
      if ('denied' in a) return a.denied;
      const mine = db.todos.filter(t => t.owner === a.user.id);
      return { reply: reply(200, 'OK', { todos: mine.map(publicTodo) }), label: `200 ${mine.length} to-dos` };
    },

    'POST /todos'({ token, body = {} }) {
      const a = auth(token);
      if ('denied' in a) return a.denied;
      const todo: Todo = { id: `t_${db.next++}`, owner: a.user.id, text: str(body.title), done: false };
      db.todos.push(todo);
      return { reply: reply(201, 'Created', publicTodo(todo)), label: '201 created' };
    },

    'PATCH /todos/:id'({ token, params, body = {} }) {
      const a = auth(token);
      if ('denied' in a) return a.denied;
      const todo = db.todos.find(t => t.id === params.id);
      if (!todo || todo.owner !== a.user.id) {
        return { reply: reply(404, 'Not Found', { error: 'No such to-do' }), label: '404 missing or not yours', halt: { at: 'findOwnedTodo' } };
      }
      todo.done = !!body.done;
      return { reply: reply(200, 'OK', publicTodo(todo)), label: '200 updated' };
    },

    'DELETE /todos/:id'({ token, params }) {
      const a = auth(token);
      if ('denied' in a) return a.denied;
      const todo = db.todos.find(t => t.id === params.id);
      if (!todo || todo.owner !== a.user.id) {
        return { reply: reply(404, 'Not Found', { error: 'No such to-do' }), label: '404 missing or not yours', halt: { at: 'findOwnedTodo' } };
      }
      db.todos = db.todos.filter(t => t !== todo);
      return { reply: reply(204, 'No Content'), label: '204 deleted' };
    },
  };

  return {
    demoToken: DEMO_TOKEN,
    handle(method, path, req) {
      for (const [entry, route] of Object.entries(routes)) {
        const params = matchEntry(entry, method, path);
        if (params) return route({ ...req, params });
      }
      return null;
    },
  };
}

/** Runs requests against a mock server and walks each one's trace through the current graph. */
export function createMockBackend(getGraph: () => Graph, server: MockServer = createMockServer()): Backend & { demoToken: string } {
  return {
    demoToken: server.demoToken,
    request(method, path, req): TraceResult {
      const graph = getGraph();
      const out = server.handle(method, path, req);
      if (!out) return { trace: { steps: [], label: '404 no route' }, reply: reply(404, 'Not Found', { error: `No route for ${method} ${path}` }) };
      const entry = findEntryNode(graph, method, path);
      if (!entry) return { trace: { steps: [], label: out.label }, reply: out.reply };
      const trace = buildTrace(graph, entry.id, out.label, out);
      const stopAt = out.halt ? trace.steps.find(id => id === out.halt!.at || nodeLabel(id, graph.nodes[id]) === out.halt!.at) : undefined;
      return { trace, reply: out.reply, stopAt };
    },
  };
}
