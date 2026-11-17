import { describe, expect, it } from 'vitest';
import type { FeatureView } from '@doppelganger/extractor/schema';
import type { TestInfo } from '@doppelganger/extractor/schema';
import { featureFacts, featureLabel } from '../../src/workstation/labels';
import { groupTests, stepActual } from '../../src/workstation/types';

const feature = (patch: Partial<FeatureView> = {}): FeatureView => ({
  key: 'm/A.tsx#A/Button[Go]/onPress',
  status: 'current',
  handler: null,
  triggers: [{ key: 'k', file: 'm/A.tsx', line: 1, component: 'A', element: 'Button', name: 'Go', nameFrom: 'label', event: 'onPress', data: [] }],
  description: '',
  routes: [],
  unresolved: [],
  tables: [],
  tests: ['T001', 'T002'],
  layout: {},
  ...patch,
});

describe("a feature's label", () => {
  it('prefers the description, then the name in the code, then the key', () => {
    expect(featureLabel(feature({ description: 'Log in' }))).toBe('Log in');
    expect(featureLabel(feature())).toBe('Go');
    expect(featureLabel(feature({ triggers: [] }))).toBe('m/A.tsx#A/Button[Go]/onPress');
  });
});

describe('the card under the phone', () => {
  it("lists what a feature is and what it reaches", () => {
    const facts = featureFacts(
      feature({
        description: 'Delete a to-do',
        triggers: [{ key: 'k', file: 'm/TodoItem.tsx', line: 1, component: 'TodoItem', element: 'Pressable', name: 'Delete', nameFrom: 'label', event: 'onPress', data: ['todo.title'] }],
        routes: ['DELETE /todos/:id'],
        tables: ['todos', 'users'],
        tests: ['T003', 'T005'],
      }),
    );
    expect(facts).toMatchObject({
      title: 'Delete a to-do',
      described: true,
      key: 'm/A.tsx#A/Button[Go]/onPress',
      runsOn: ['Delete · press'],
      routes: ['DELETE /todos/:id'],
      tables: ['todos', 'users'],
      tests: 2,
      notes: [],
    });
  });

  it('says when a feature has no description, is not saved, or has requests it could not read', () => {
    const facts = featureFacts(
      feature({ status: 'new', tests: [], unresolved: [{ file: 'a.ts', line: 3, code: 'fetch(x)', why: 'A direct request the route finder cannot read yet' }] }),
    );
    expect(facts.title).toBe('No description yet');
    expect(facts.described).toBe(false);
    expect(facts.notes).toEqual([
      'Not saved yet: no description or tests have been written for it.',
      '1 request could not be read: A direct request the route finder cannot read yet.',
    ]);
  });

  it("shows a feature that doesn't reach the server with no routes or tables", () => {
    const facts = featureFacts(feature({ description: 'Open stats', routes: [], tables: [], tests: ['T008', 'T009'] }));
    expect(facts).toMatchObject({ routes: [], tables: [], tests: 2, noServer: "Doesn't reach the server" });
  });

  it("says the requests couldn't be read when some were unresolved", () => {
    const unresolved = [{ line: 3, code: 'fetch(url)', why: 'dynamic path' }] as unknown as FeatureView['unresolved'];
    expect(featureFacts(feature({ unresolved })).noServer).toBe("Its requests couldn't be read");
  });
});

describe('tests by kind', () => {
  const test = (id: string, kind: TestInfo['kind']): TestInfo => ({ id, name: id, package: 'server', file: 'f', line: 1, kind, spec: null, problems: [] });

  it('puts integration tests first, then unit tests, then any without a header', () => {
    const groups = groupTests([test('T003', 'unstructured'), test('T001', 'unit'), test('T002', 'integration'), test('T004', 'integration')]);
    expect(groups.map((group) => [group.kind, group.tests.map((item) => item.id)])).toEqual([
      ['integration', ['T002', 'T004']],
      ['unit', ['T001']],
      ['unstructured', ['T003']],
    ]);
  });

  it("reads what a run's step returned, and nothing for a step it never reached", () => {
    const result = { id: 'T001', status: 'failed' as const, durationMs: 1, actual: [{ status: 200, body: { ok: true } }] };
    expect(stepActual(result, 0)).toEqual({ status: 200, body: { ok: true } });
    expect(stepActual(result, 1)).toBeUndefined();
    expect(stepActual(undefined, 0)).toBeUndefined();
  });
});
