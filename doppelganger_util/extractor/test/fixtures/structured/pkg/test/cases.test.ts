// Only ever read, never run: vitest.config.ts leaves test/fixtures out.
import { integrationTest, unitTest } from './spec';

declare function computeStats(todos: unknown[]): unknown;
declare const someTitle: string;

integrationTest({
  id: 'T010',
  name: 'Adds and then deletes a todo',
  given: { users: ['ana'], todos: { ana: ['first'] } },
  steps: [
    { as: 'ana', request: { method: 'POST', path: '/todos', body: { title: 'second' } }, expect: { status: 201, body: { title: 'second', done: false } } },
    { as: 'ana', request: { method: 'DELETE', path: '/todos/{steps.0.body.id}' }, expect: { status: 204 } },
  ],
  check: () => {},
});

unitTest({
  id: 'T011',
  name: 'Counts nothing in an empty list',
  call: computeStats,
  input: [[]],
  expect: { total: 0, done: 0, percentDone: -0 },
});

integrationTest({
  id: 'T012',
  name: 'Has a computed title',
  steps: [{ request: { method: 'POST', path: '/todos', body: { title: someTitle } }, expect: { status: 201 } }],
});

it('T013 is written without a header', () => {});

integrationTest({ id: 'not a number', name: 'Has no proper number', steps: [] });
