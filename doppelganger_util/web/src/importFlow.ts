// What the Import page shows and which button is next (vault/Specs/Import Spec.md). The server decides
// every rule (see server/src/api/adaptation.ts); this only reads what it says and puts it in the order
// a person goes through it, so it is plain logic, tested without a browser.

export interface PlanLine {
  summary: string;
  details: string[];
}
export interface Plan {
  status: 'open' | 'approved' | 'cancelled';
  lines: PlanLine[];
  proposedAt: string;
  decidedAt?: string;
}
export interface InstallStep {
  cwd: string;
  argv: string[];
  exitCode: number | null;
  tail: string;
  timedOut?: boolean;
}
export interface Install {
  ok: boolean;
  steps: InstallStep[];
  stopped?: string;
}
export interface Change {
  id: number;
  at: string;
  adapter: string;
  files: string[];
  reason: string;
}
export interface Check {
  ok: boolean;
  changed: string[];
  unlogged: string[];
  loggedButUnchanged: string[];
  outsideTests: string[];
}
export interface RunCounts {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
}
export interface RunSummary extends RunCounts {
  at: string;
}
export interface Difference {
  file: string;
  name: string;
  before: string | null;
  after: string | null;
}
export interface Comparison {
  same: boolean;
  /** Differences in tests that are flaky: they come and go on their own, so they are left out. */
  ignored?: Difference[];
  before: RunCounts;
  after: RunCounts;
  differences: Difference[];
}
export interface AdaptationView {
  plan: Plan | null;
  install: Install | null;
  /** How many tests its Tests adapter found: null until that adapter works, 0 for a project with none. */
  testCount?: number | null;
  changes: Change[];
  check: Check;
  tests: { before: RunSummary | null; after: RunSummary | null; comparison?: Comparison };
}
export interface AccuracyRow {
  what: 'routes' | 'tests' | 'actions' | 'tables';
  appHas: number;
  found: number | null;
  percent: number | null;
  method: string;
  adapter: { type: string; status: string; reason?: string };
}

export type StepKey = 'plan' | 'approve' | 'install' | 'before' | 'adapt' | 'after';
export type StepState = 'done' | 'next' | 'waiting';
export interface Step {
  key: StepKey;
  title: string;
  state: StepState;
  /** One line on where it stands. */
  note: string;
}

const GITHUB = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(?:\.git)?\/?$/;

/** Why this can't be imported, or null. The server checks again; this saves a round trip. */
export function importUrlError(text: string): string | null {
  const url = text.trim();
  if (url === '') return 'Paste the address of a GitHub repository';
  return GITHUB.test(url) ? null : 'Use a GitHub address like https://github.com/owner/repo';
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The steps of an import, in order, and where the person is: each is done, next, or waiting on one before it. */
export function steps(view: AdaptationView): Step[] {
  const approved = view.plan?.status === 'approved';
  const proposed = view.plan !== null && view.plan.status !== 'cancelled';
  const installed = view.install?.ok === true;
  // A project with no tests has nothing to run before or after: those two steps are skipped, not stuck.
  const noTests = view.testCount === 0;
  const before = view.tests.before !== null || noTests;
  const after = view.tests.after !== null || noTests;
  const raw: { key: StepKey; title: string; done: boolean; note: string }[] = [
    { key: 'plan', title: 'The agent proposes a plan', done: proposed, note: proposed ? plural(view.plan!.lines.length, 'line') : view.plan?.status === 'cancelled' ? 'The last plan was cancelled: the agent proposes another' : 'Ask the agent to adapt the project, in the panel' },
    { key: 'approve', title: 'You approve it, once', done: approved, note: approved ? 'Approved' : proposed ? 'Read the plan, then approve or cancel' : 'Nothing to approve yet' },
    { key: 'install', title: 'Install the project in its own folder', done: installed, note: installed ? 'Installed' : view.install ? `Stopped: ${view.install.stopped ?? 'it failed'}` : approved ? 'Runs the project\'s own install scripts on this machine' : 'After you approve' },
    { key: 'before', title: 'Run its tests, before any change', done: before, note: noTests ? 'Skipped: the project has no tests' : before ? `${view.tests.before!.passed} of ${view.tests.before!.total} pass` : 'Before the agent changes a test' },
    { key: 'adapt', title: 'The agent writes the adapters', done: view.changes.length > 0 && view.check.ok && before, note: view.changes.length ? plural(view.changes.length, 'change') + ' logged' : 'The agent logs every change' },
    { key: 'after', title: 'Run the tests again, and compare', done: after, note: noTests ? 'Skipped: the project has no tests' : after ? (view.tests.comparison?.same ? 'The same tests, the same results' : 'Different: see below') : 'To check the changes did not change the tests' },
  ];
  const firstOpen = raw.findIndex((step) => !step.done);
  return raw.map((step, index) => ({ key: step.key, title: step.title, note: step.note, state: step.done ? 'done' : index === firstOpen ? 'next' : 'waiting' }));
}

/** Which buttons the person can press now. The server refuses the rest, and says why. */
export function actions(view: AdaptationView): { approve: boolean; cancel: boolean; install: boolean; baseline: boolean; verify: boolean } {
  const approved = view.plan?.status === 'approved';
  return {
    approve: view.plan?.status === 'open',
    cancel: view.plan?.status === 'open',
    install: approved && view.install?.ok !== true,
    // The "before" is only the before while nothing of the project has changed.
    baseline: approved && view.testCount !== 0 && view.tests.before === null && view.check.changed.length === 0,
    verify: approved && view.testCount !== 0 && view.tests.before !== null,
  };
}

/** The check of the log against the files, as plain lines. Empty when nothing is wrong. */
export function problemLines(check: Check): string[] {
  const lines: string[] = [];
  if (check.outsideTests.length) lines.push(`${plural(check.outsideTests.length, 'file')} of the app itself changed, and only test files may: ${check.outsideTests.slice(0, 3).join(', ')}${check.outsideTests.length > 3 ? ', …' : ''}`);
  if (check.unlogged.length) lines.push(`${plural(check.unlogged.length, 'changed file')} not in the log: ${check.unlogged.slice(0, 3).join(', ')}${check.unlogged.length > 3 ? ', …' : ''}`);
  if (check.loggedButUnchanged.length) lines.push(`${plural(check.loggedButUnchanged.length, 'logged file')} that did not change: ${check.loggedButUnchanged.slice(0, 3).join(', ')}${check.loggedButUnchanged.length > 3 ? ', …' : ''}`);
  return lines;
}

/** One row of the accuracy table, in words: what was found against what the app has, or the adapter's reason. */
export function accuracyText(row: AccuracyRow): string {
  if (row.found === null) return row.adapter.status === 'ok' ? 'not run yet' : `${row.adapter.status}${row.adapter.reason ? `: ${row.adapter.reason}` : ''}`;
  return `${row.found} of ${row.appHas}${row.percent === null ? '' : ` (${row.percent}%)`}`;
}

/** A line about flaky tests that were left out, or null. */
export function ignoredLine(comparison: Comparison): string | null {
  const n = comparison.ignored?.length ?? 0;
  return n === 0 ? null : `${n === 1 ? '1 test' : `${n} tests`} that pass and fail on their own ${n === 1 ? 'was' : 'were'} left out of the comparison: ${comparison.ignored!.slice(0, 2).map((each) => each.name).join('; ')}${n > 2 ? '; …' : ''}`;
}

/** How the "before" and "after" differ, as plain lines (at most the first few). */
export function differenceLines(comparison: Comparison, limit = 5): string[] {
  const lines = comparison.differences.slice(0, limit).map((each) => `${each.name}: ${each.before ?? 'not there'} before, ${each.after ?? 'not there'} after`);
  if (comparison.differences.length > limit) lines.push(`and ${comparison.differences.length - limit} more`);
  return lines;
}

// The calls. Every one goes to the server in server/src/api/adaptation.ts.
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `${res.status} from ${path}`);
  return data as T;
}

export const importApi = {
  import: (url: string) => call<{ project: { slug: string; name: string }; source: string; commit: string }>('/api/import', 'POST', { url: url.trim() }),
  /** `{ imported: false }` when the open project was not imported. */
  view: () => call<AdaptationView | { imported: false }>('/api/adaptation'),
  accuracy: () => call<{ rows: AccuracyRow[] } | { imported: false }>('/api/adaptation/accuracy'),
  approve: () => call<Plan>('/api/adaptation/plan/approve', 'POST', {}),
  cancel: () => call<Plan>('/api/adaptation/plan/cancel', 'POST', {}),
  install: () => call<Install>('/api/adaptation/install', 'POST', {}),
  baseline: () => call<RunSummary>('/api/adaptation/baseline', 'POST', {}),
  verify: () => call<Comparison>('/api/adaptation/verify', 'POST', {}),
};
