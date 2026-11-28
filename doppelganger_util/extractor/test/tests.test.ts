import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repoRoot, todoFixture } from '../src/config';
import { findNumberedTests } from '../src/tests';

const fixtures = path.dirname(fileURLToPath(new URL('./fixtures/numbered/', import.meta.url)));

describe('the real mini-app', () => {
  const list = findNumberedTests({ repoRoot, root: todoFixture.root, packages: todoFixture.testPackages });

  it('has T001 to T006, all numbered, none repeated, and all with headers', () => {
    expect(list.tests.map((test) => test.id)).toEqual(['T001', 'T002', 'T003', 'T004', 'T005', 'T006']);
    expect(list.unnumbered).toEqual([]);
    expect(list.duplicates).toEqual([]);
    expect(list.unstructured).toEqual([]);
  });

  it("reads each test's header: who is given, each request, and what should come back", () => {
    const [injection, emptyTitle] = list.tests;
    expect(injection).toMatchObject({ kind: 'integration', name: 'Login is safe from SQL injection', problems: [] });
    expect(injection.spec).toMatchObject({ kind: 'integration', given: { users: ['alice'] }, hasCheck: true });
    expect(injection.spec?.kind === 'integration' && injection.spec.steps[2]).toEqual({
      request: { method: 'POST', path: '/auth/login', body: { username: 'alice', password: 'password123' } },
      expect: { status: 200, body: { token: '{tokens.alice}' } },
    });
    expect(emptyTitle.spec).toEqual({
      kind: 'integration',
      given: { users: ['luke'] },
      steps: [{ as: 'luke', request: { method: 'POST', path: '/todos', body: { title: '  ' } }, expect: { status: 400, body: { error: 'title is required' } } }],
      hasCheck: false,
    });
  });

  it.runIf(process.platform === 'win32')('finds them however the path to the repo is capitalized', () => {
    const lower = findNumberedTests({ repoRoot: repoRoot.toLowerCase(), root: todoFixture.root, packages: todoFixture.testPackages });
    expect(lower.tests).toEqual(list.tests);
  });

  it('knows which package and file each test lives in', () => {
    expect(list.tests[0]).toMatchObject({ id: 'T001', package: 'server', file: 'server/test/auth.test.ts' });
    expect(list.tests.map((test) => test.kind)).toEqual(['integration', 'integration', 'integration', 'unit', 'integration', 'integration']);
    expect(list.tests[1]).toMatchObject({
      id: 'T002',
      name: 'Rejects a todo with an empty title',
      package: 'server',
      file: 'server/test/todos.test.ts',
    });
    expect(list.tests[2]).toMatchObject({ id: 'T003', name: 'Login needs the right password', file: 'server/test/auth.test.ts' });
    expect(list.tests[3]).toMatchObject({ id: 'T004', package: 'server', file: 'server/test/migration.test.ts' });
    expect(list.tests[4]).toMatchObject({ id: 'T005', name: 'Adding a todo is safe from SQL injection', file: 'server/test/todos.test.ts' });
    expect(list.tests[5]).toMatchObject({ id: 'T006', name: 'Changing a todo is safe from SQL injection', file: 'server/test/todos.test.ts' });
  });
});

describe('the rules', () => {
  const list = findNumberedTests({ repoRoot: fixtures, root: 'numbered', packages: ['pkg'] });

  it('sorts numbered tests by number', () => {
    expect(list.tests.map((test) => test.id)).toEqual(['T001', 'T002', 'T003', 'T003', 'T004']);
  });

  it('reports tests with no readable number', () => {
    expect(list.unnumbered.map((test) => test.name)).toEqual(['has no number', 'T02 has a number in the wrong form', 'computedName()']);
  });

  it('reports a number used twice', () => {
    expect(list.duplicates).toEqual(['T003']);
  });
});

describe('headers', () => {
  const root = path.dirname(fileURLToPath(new URL('./fixtures/structured/', import.meta.url)));
  const list = findNumberedTests({ repoRoot: root, root: 'structured', packages: ['pkg'] });
  const byId = (id: string) => list.tests.find((test) => test.id === id)!;

  it('reads a multi-step integration test, with values filled in from earlier steps', () => {
    expect(byId('T010')).toMatchObject({ kind: 'integration', name: 'Adds and then deletes a todo', problems: [] });
    expect(byId('T010').spec).toEqual({
      kind: 'integration',
      given: { users: ['ana'], todos: { ana: ['first'] } },
      steps: [
        { as: 'ana', request: { method: 'POST', path: '/todos', body: { title: 'second' } }, expect: { status: 201, body: { title: 'second', done: false } } },
        { as: 'ana', request: { method: 'DELETE', path: '/todos/{steps.0.body.id}' }, expect: { status: 204 } },
      ],
      hasCheck: true,
    });
  });

  it('reads a unit test: the function, its input and what it returns', () => {
    expect(byId('T011').spec).toEqual({ kind: 'unit', call: 'computeStats', input: [[]], expect: { total: 0, done: 0, percentDone: -0 }, hasCheck: false });
  });

  it('keeps a computed value as its code and says so', () => {
    const computed = byId('T012');
    expect(computed.problems).toEqual(['steps[0].request.body.title is computed (someTitle): write it as plain data so it can be shown.']);
    expect(computed.spec?.kind === 'integration' && computed.spec.steps[0].request.body).toEqual({ title: { $code: 'someTitle' } });
  });

  it('lists a test without a header as unstructured, and one without a proper number as unnumbered', () => {
    expect(byId('T013')).toMatchObject({ kind: 'unstructured', spec: null });
    expect(list.unstructured).toEqual(['T013']);
    expect(list.unnumbered.map((test) => test.name)).toEqual(['Has no proper number']);
  });
});
