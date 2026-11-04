import { describe, expect, it } from 'vitest';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { featureLabel } from '../../src/workstation/labels';
import { featureStatus } from '../../src/workstation/types';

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

describe("a feature's dot", () => {
  it('is empty until every test has a result', () => {
    expect(featureStatus(feature(), {})).toBe('');
    expect(featureStatus(feature(), { T001: 'passed' })).toBe('');
  });

  it('passes only when all its tests pass', () => {
    expect(featureStatus(feature(), { T001: 'passed', T002: 'passed' })).toBe('pass');
  });

  it('fails when any test fails, and shows a run in progress first', () => {
    expect(featureStatus(feature(), { T001: 'passed', T002: 'failed' })).toBe('fail');
    expect(featureStatus(feature(), { T001: 'running', T002: 'failed' })).toBe('run');
  });

  it('stays empty for a feature with no tests', () => {
    expect(featureStatus(feature({ tests: [] }), { T001: 'passed' })).toBe('');
  });
});

describe("a feature's label", () => {
  it('prefers the description, then the name in the code, then the key', () => {
    expect(featureLabel(feature({ description: 'Log in' }))).toBe('Log in');
    expect(featureLabel(feature())).toBe('Go');
    expect(featureLabel(feature({ triggers: [] }))).toBe('m/A.tsx#A/Button[Go]/onPress');
  });
});
