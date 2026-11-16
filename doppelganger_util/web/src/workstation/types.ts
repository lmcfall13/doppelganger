import type { TestInfo, TestKind, TestResult } from '@doppelganger/extractor/schema';

export type DockTab = 'tests' | 'database' | 'glossary';

/** A test's state on screen. `running` and results exist only for this page load. */
export type TestState = TestResult['status'] | 'running';

export const KIND_TITLES: Record<TestKind, string> = {
  integration: 'Integration tests',
  unit: 'Unit tests',
  unstructured: 'Without a header',
};

/** Tests by kind, integration first, keeping their order inside each kind. */
export function groupTests(tests: TestInfo[]): { kind: TestKind; tests: TestInfo[] }[] {
  return (Object.keys(KIND_TITLES) as TestKind[])
    .map((kind) => ({ kind, tests: tests.filter((test) => test.kind === kind) }))
    .filter((group) => group.tests.length > 0);
}

/** What one step of an integration test's run returned, if it got that far, and which functions ran. */
export function stepActual(
  result: TestResult | undefined,
  index: number,
): { status: number; body: unknown; ran?: Record<string, number> } | undefined {
  const steps = result?.actual;
  if (!Array.isArray(steps)) return undefined;
  const step = steps[index] as { status?: unknown; body?: unknown; ran?: unknown } | undefined;
  if (!step || typeof step.status !== 'number') return undefined;
  const ran = step.ran && typeof step.ran === 'object' && !Array.isArray(step.ran) ? (step.ran as Record<string, number>) : undefined;
  return { status: step.status, body: step.body, ...(ran ? { ran } : {}) };
}
