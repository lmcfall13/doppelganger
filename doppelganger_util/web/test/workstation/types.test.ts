import { describe, expect, it } from 'vitest';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { featureFacts, featureLabel } from '../../src/workstation/labels';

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
    expect(facts).toMatchObject({ routes: [], tables: [], tests: 2 });
  });
});
