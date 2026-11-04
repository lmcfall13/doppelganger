import { describe, expect, it } from 'vitest';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { featureLabel } from '../../src/workstation/labels';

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
