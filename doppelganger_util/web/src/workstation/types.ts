import type { TestResult } from '@doppelganger/extractor/schema';

export type DockTab = 'tests' | 'database';

/** A test's state on screen. `running` and results exist only for this page load. */
export type TestState = TestResult['status'] | 'running';
