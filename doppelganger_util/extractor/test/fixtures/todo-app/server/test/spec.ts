import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createSqliteStore } from '../src/store/sqliteStore';

// Every test in this app is written through one of the two functions below. Each
// starts with a header that states its data: what is set up, what goes in, and
// what should come out. The header is what runs, so it can't say one thing while
// the test does another, and tools can read it straight from the code.
//
//   integrationTest  requests sent to the server's API, in order
//   unitTest         one function called with fixed input
//
// Every test runs on its own in-memory database, never todo.sqlite.

/** Every given user is created with this password. Tests write it out as 'password123'. */
export const GIVEN_PASSWORD = 'password123';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface Step {
  /** Send this given user's token. */
  as?: string;
  request: { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; body?: Json };
  /** The status, and the parts of the body that must match. Fields not listed are ignored. */
  expect: { status: number; body?: Json };
}

export interface Response {
  status: number;
  body: Json;
  /** Which functions ran during this step, when a recorder is loaded. */
  ran?: unknown[];
}

// A tool that records which functions ran (Doppelganger does, when it runs these
// tests) can load this. Without it, steps simply run.
type Recorder = <T>(run: () => Promise<T>) => Promise<{ value: T; ran: unknown[] }>;
const recorder = () => (globalThis as { __doppelgangerRecordStep?: Recorder }).__doppelgangerRecordStep;

export interface IntegrationTest {
  id: string;
  name: string;
  /** Created first, through the API: users, and each user's todos by title. */
  given?: { users?: string[]; todos?: Record<string, string[]> };
  /**
   * Requests in order. In a path or body, `{tokens.alice}` is a given user's token
   * and `{steps.0.body.id}` is a value from an earlier step's response.
   */
  steps: Step[];
  /** Anything the header can't say as data. */
  check?: (context: { tokens: Record<string, string>; responses: Response[] }) => void | Promise<void>;
}

export interface UnitTest<Args extends unknown[]> {
  id: string;
  name: string;
  call: (...args: Args) => unknown;
  input: Args;
  /** What it returns. For an object, only the fields listed must match. */
  expect: Json;
  check?: (actual: unknown) => void | Promise<void>;
}

export function integrationTest(test: IntegrationTest): void {
  it(`${test.id} ${test.name}`, async ({ task }) => {
    const app = createApp(createSqliteStore(':memory:'));
    const tokens: Record<string, string> = {};
    const responses: Response[] = [];
    // What actually came back, for tools that show the run next to the header.
    (task.meta as Record<string, unknown>).actual = responses;

    for (const username of test.given?.users ?? []) {
      const res = await request(app).post('/auth/login').send({ username, password: GIVEN_PASSWORD });
      tokens[username] = res.body.token;
    }
    for (const [username, titles] of Object.entries(test.given?.todos ?? {})) {
      for (const title of titles) {
        await request(app).post('/todos').set('Authorization', `Bearer ${tokenOf(tokens, username)}`).send({ title });
      }
    }

    for (const [index, step] of test.steps.entries()) {
      const scope = { tokens, steps: responses };
      const path = fill(step.request.path, scope);
      const body = fill(step.request.body, scope);
      let call = send(request(app), step.request.method, path);
      if (step.as) call = call.set('Authorization', `Bearer ${tokenOf(tokens, step.as)}`);
      const sent = () => Promise.resolve(body === undefined ? call : call.send(body as object));
      const record = recorder();
      const { value: res, ran } = record ? await record(sent) : { value: await sent(), ran: undefined };
      responses.push({ status: res.status, body: res.body as Json, ...(ran ? { ran } : {}) });

      const where = `step ${index + 1}, ${step.request.method} ${path}`;
      expect(res.status, where).toBe(step.expect.status);
      if (step.expect.body !== undefined) matches(res.body, fill(step.expect.body, scope), where);
    }

    await test.check?.({ tokens, responses });
  });
}

export function unitTest<Args extends unknown[]>(test: UnitTest<Args>): void {
  it(`${test.id} ${test.name}`, async ({ task }) => {
    const actual = await test.call(...test.input);
    (task.meta as Record<string, unknown>).actual = actual;
    matches(actual, test.expect, test.call.name || 'the call');
    await test.check?.(actual);
  });
}

function send(agent: ReturnType<typeof request>, method: Step['request']['method'], path: string) {
  switch (method) {
    case 'GET':
      return agent.get(path);
    case 'POST':
      return agent.post(path);
    case 'PUT':
      return agent.put(path);
    case 'PATCH':
      return agent.patch(path);
    case 'DELETE':
      return agent.delete(path);
  }
}

function matches(actual: unknown, expected: Json, where: string) {
  if (expected !== null && typeof expected === 'object') expect(actual, where).toMatchObject(expected);
  else expect(actual, where).toEqual(expected);
}

function tokenOf(tokens: Record<string, string>, username: string): string {
  const token = tokens[username];
  if (!token) throw new Error(`${username} is not one of the given users`);
  return token;
}

const PLACEHOLDER = /\{((?:tokens|steps)\.[^{}]+)\}/g;

function fill<T extends Json | undefined>(value: T, scope: { tokens: Record<string, string>; steps: Response[] }): T {
  if (typeof value === 'string') {
    const whole = /^\{((?:tokens|steps)\.[^{}]+)\}$/.exec(value);
    if (whole) return lookup(whole[1], scope) as T;
    return value.replace(PLACEHOLDER, (_, path: string) => String(lookup(path, scope))) as T;
  }
  if (Array.isArray(value)) return value.map((item) => fill(item, scope)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, scope)])) as T;
  }
  return value;
}

function lookup(path: string, scope: { tokens: Record<string, string>; steps: Response[] }): Json {
  const [head, ...rest] = path.split('.');
  let current: unknown = head === 'tokens' ? scope.tokens : scope.steps;
  for (const part of rest) current = (current as Record<string, unknown> | undefined)?.[part];
  if (current === undefined) throw new Error(`{${path}} has no value yet`);
  return current as Json;
}
