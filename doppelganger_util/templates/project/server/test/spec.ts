import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app';

// Every test in this app is written through one of the two functions below. Each
// starts with a header that states its data: what goes in and what should come out.
// The header is what runs, so it can't say one thing while the test does another,
// and tools such as Doppelgänger read it straight from the code.
//
//   integrationTest  requests sent to the server's API, in order
//   unitTest         one function called with fixed input
//
// Number each test T001, T002, ... in the order they are written.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface Step {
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

// A tool that records which functions ran (Doppelgänger does, when it runs these
// tests) can load this. Without it, steps simply run.
type Recorder = <T>(run: () => Promise<T>) => Promise<{ value: T; ran: unknown[] }>;
const recorder = () => (globalThis as { __doppelgangerRecordStep?: Recorder }).__doppelgangerRecordStep;

export interface IntegrationTest {
  id: string;
  name: string;
  /** Requests in order. In a path or body, `{steps.0.body.id}` is a value from an earlier step's response. */
  steps: Step[];
  /** Anything the header can't say as data. */
  check?: (context: { responses: Response[] }) => void | Promise<void>;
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
    const app = createApp();
    const responses: Response[] = [];
    // What actually came back, for tools that show the run next to the header.
    (task.meta as Record<string, unknown>).actual = responses;

    for (const [index, step] of test.steps.entries()) {
      const path = fill(step.request.path, responses);
      const body = fill(step.request.body, responses);
      const call = send(request(app), step.request.method, path);
      const sent = () => Promise.resolve(body === undefined ? call : call.send(body as object));
      const record = recorder();
      const { value: res, ran } = record ? await record(sent) : { value: await sent(), ran: undefined };
      responses.push({ status: res.status, body: res.body as Json, ...(ran ? { ran } : {}) });

      const where = `step ${index + 1}, ${step.request.method} ${path}`;
      expect(res.status, where).toBe(step.expect.status);
      if (step.expect.body !== undefined) matches(res.body, fill(step.expect.body, responses), where);
    }

    await test.check?.({ responses });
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

const PLACEHOLDER = /\{(steps\.[^{}]+)\}/g;

function fill<T extends Json | undefined>(value: T, steps: Response[]): T {
  if (typeof value === 'string') {
    const whole = /^\{(steps\.[^{}]+)\}$/.exec(value);
    if (whole) return lookup(whole[1], steps) as T;
    return value.replace(PLACEHOLDER, (_, path: string) => String(lookup(path, steps))) as T;
  }
  if (Array.isArray(value)) return value.map((item) => fill(item, steps)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, steps)])) as T;
  }
  return value;
}

function lookup(path: string, steps: Response[]): Json {
  let current: unknown = steps;
  for (const part of path.split('.').slice(1)) current = (current as Record<string, unknown> | undefined)?.[part];
  if (current === undefined) throw new Error(`{${path}} has no value yet`);
  return current as Json;
}
