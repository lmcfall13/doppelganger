import type { FeatureView, TestId, TestResult } from '@doppelganger/extractor/schema';

export type DockTab = 'tests' | 'database';

/** A test's state on screen. `running` and results exist only for this page load. */
export type TestState = TestResult['status'] | 'running';

export type FeatureStatus = 'pass' | 'fail' | 'run' | '';

/** The dot on a feature's chip, from this page load's test runs. */
export function featureStatus(feature: FeatureView, states: Record<TestId, TestState | undefined>): FeatureStatus {
  const seen = feature.tests.map((id) => states[id]);
  if (seen.includes('running')) return 'run';
  if (seen.includes('failed')) return 'fail';
  return seen.length > 0 && seen.every((state) => state === 'passed') ? 'pass' : '';
}
