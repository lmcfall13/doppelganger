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
export interface Finished {
  at: string;
  summary: string;
}
export interface AdapterStatus {
  type: string;
  status: string;
  reason?: string;
}
/** A key the app needs: whether it has been given, never its value. */
export interface KeyStatus {
  name: string;
  why: string;
  /** The app starts and works without it. */
  fallback: boolean;
  set: boolean;
}
export interface AdaptationView {
  plan: Plan | null;
  install: Install | null;
  /** Set when the agent says it is done, with what it did. */
  finished?: Finished | null;
  /** Each adapter the project lists, and whether it works. */
  adapters?: AdapterStatus[];
  /** The keys the app needs (a database address, a login secret), and which the person has given. */
  keys?: KeyStatus[];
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

export type StepKey = 'import' | 'read' | 'approve' | 'install' | 'adapt';
export type StepState = 'done' | 'active' | 'todo';
export interface Step {
  key: StepKey;
  title: string;
  state: StepState;
  /** What is happening, or what happened, in a line or two. Empty for a step not reached. */
  detail: string[];
}

const GITHUB = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(?:\.git)?\/?$/;

/** Why this can't be imported, or null. The server checks again; this saves a round trip. */
export function importUrlError(text: string): string | null {
  const url = text.trim();
  if (url === '') return 'Paste the address of a GitHub repository';
  return GITHUB.test(url) ? null : 'Use a GitHub address like https://github.com/owner/repo';
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The steps of an import, as the person sees them: only the second is theirs. The first not-done step is the one under way.
 * Everything after Approve is the agent's, and the page just reports it.
 */
export function steps(view: AdaptationView): Step[] {
  const finished = view.finished != null;
  const plan = view.plan;
  const proposed = plan !== null && plan.status !== 'cancelled';
  const approved = plan?.status === 'approved';
  const installed = view.install?.ok === true;
  const flags: { key: StepKey; title: string; done: boolean }[] = [
    // There is a view, so the project is in.
    { key: 'import', title: 'The project is brought in from GitHub', done: true },
    { key: 'read', title: 'The agent reads the project and writes a plan', done: proposed || finished },
    { key: 'approve', title: 'You approve the plan', done: approved || finished },
    { key: 'install', title: 'The project is installed in its own folder', done: installed || finished },
    { key: 'adapt', title: 'The agent writes the adapters and checks the tests', done: finished },
  ];
  const active = flags.findIndex((step) => !step.done);
  return flags.map((step, index): Step => {
    const state: StepState = step.done ? 'done' : index === active ? 'active' : 'todo';
    return { key: step.key, title: step.title, state, detail: state === 'todo' ? [] : detailOf(step.key, state, view) };
  });
}

function detailOf(key: StepKey, state: StepState, view: AdaptationView): string[] {
  switch (key) {
    case 'import':
      return ['Kept out of git'];
    case 'read':
      if (state === 'done') return [plural(view.plan?.lines.length ?? 0, 'line') + ' in the plan'];
      return [view.plan?.status === 'cancelled' ? 'You cancelled the last plan. The agent is writing another.' : 'This takes a minute or two. If nothing happens, ask the agent in the panel.'];
    case 'approve':
      return state === 'done' ? ['Approved'] : ['Read the plan below. Approving is the only thing you need to do.'];
    case 'install':
      if (state === 'done') return ['Installed'];
      return [view.install && !view.install.ok ? `Stopped: ${view.install.stopped ?? 'it failed'}. The agent will try to fix it.` : "Runs the project's own install scripts, which takes a minute or two."];
    case 'adapt':
      return state === 'done' ? ['Done'] : adaptLines(view);
  }
}

/** What the agent has done so far, in a few lines. */
export function adaptLines(view: AdaptationView): string[] {
  const lines: string[] = [];
  const listed = view.adapters ?? [];
  if (listed.length) lines.push(`${listed.filter((adapter) => adapter.status === 'ok').length} of ${plural(listed.length, 'adapter')} working`);
  if (view.testCount === 0) lines.push('No tests to check');
  else if (view.tests.comparison) lines.push(view.tests.comparison.same ? `Tests: the same ${view.tests.comparison.after.total}, with the same results, before and after` : 'Tests: not the same before and after (see below)');
  else if (view.tests.before) lines.push(`Tests: ${view.tests.before.passed} of ${view.tests.before.total} pass before any change; to be run again after`);
  if (view.changes.length) lines.push(`${plural(view.changes.length, 'change')} logged`);
  return lines.length ? lines : ['Starting'];
}

/** Which buttons the person has. Approve is theirs; everything after it the agent does. */
export function actions(view: AdaptationView): { approve: boolean; cancel: boolean } {
  const open = view.plan?.status === 'open' && view.finished == null;
  return { approve: open, cancel: open };
}

/** The keys the app cannot do without, which the person has not given. The ones with a fallback are left out: it works without them. */
export function missingKeys(view: AdaptationView): KeyStatus[] {
  return (view.keys ?? []).filter((key) => !key.fallback && !key.set);
}

/** The keys to show: those the app cannot do without, given or not. */
export function neededKeys(view: AdaptationView): KeyStatus[] {
  return (view.keys ?? []).filter((key) => !key.fallback);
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
  // The count of the code found none, so there is nothing to set the adapter's number against: say so, not "5 of 0".
  if (row.appHas === 0 && row.found > 0) return `${row.found} (the code count can't see this kind)`;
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
  /** `handoff` is the message that starts the agent: the page sends it, so the person types nothing. */
  import: (url: string) => call<{ project: { slug: string; name: string }; source: string; commit: string; handoff: string }>('/api/import', 'POST', { url: url.trim() }),
  /** `{ imported: false }` when the open project was not imported. */
  view: () => call<AdaptationView | { imported: false }>('/api/adaptation'),
  accuracy: () => call<{ rows: AccuracyRow[] } | { imported: false }>('/api/adaptation/accuracy'),
  /** `handoff` is the message that sends the agent on with the plan. */
  approve: () => call<Plan & { handoff?: string }>('/api/adaptation/plan/approve', 'POST', {}),
  cancel: () => call<Plan>('/api/adaptation/plan/cancel', 'POST', {}),
  /** Gives the app one key. The answer says which keys are given, and never a value. */
  saveKey: (name: string, value: string) => call<{ keys: KeyStatus[] }>('/api/adaptation/env', 'POST', { name, value }),
};

/** Straight after the button is pressed, before the project is there to ask about: the first step under way, the rest waiting. */
export function startingSteps(): Step[] {
  const rest = steps({ plan: null, install: null, changes: [], check: { ok: true, changed: [], unlogged: [], loggedButUnchanged: [], outsideTests: [] }, tests: { before: null, after: null } }).slice(1);
  return [
    { key: 'import', title: 'The project is brought in from GitHub', state: 'active', detail: ['Downloading it. This takes a few seconds.'] },
    ...rest.map((step): Step => ({ ...step, state: 'todo', detail: [] })),
  ];
}

/** The repository's name, from its address, for showing before the server has named the project. */
export function repoName(address: string): string {
  const match = /github\.com\/[^/\s]+\/([^/\s]+?)(?:\.git)?\/?\s*$/.exec(address.trim());
  return match ? match[1] : 'the project';
}

// What the agent is doing, as it happens. The chat store streams everything it says and every tool it uses; this reads the
// part since the last message the page sent it, so the Import page can show it without the person opening the panel.

export interface ToolStep {
  /** What it is doing, in words: "Reading", "Installing". */
  label: string;
  /** What it is doing it to, such as a file. */
  on: string;
}
export interface Activity {
  /** The agent is in the middle of a turn. */
  working: boolean;
  /** The last few things it did, oldest first. */
  tools: ToolStep[];
  /** What it has said since, including the words still arriving. */
  text: string;
}

const TOOL_WORDS: Record<string, string> = {
  Read: 'Reading',
  Glob: 'Looking for files',
  Grep: 'Searching',
  Edit: 'Writing',
  Write: 'Writing',
  Skill: 'Reading the skill',
  propose_adaptation: 'Writing the plan',
  install_project: 'Installing',
  check_tests: 'Checking the tests',
  run_adapter: 'Running an adapter',
  list_adapters: 'Looking at its adapters',
  log_change: 'Logging a change',
  adaptation_status: 'Checking its own work',
  finish_adaptation: 'Finishing',
};

/** "mcp__doppelganger__run_adapter" and "run_adapter" are the same tool: say it in words. */
export function friendlyTool(name: string): string {
  const bare = name.replace(/^mcp__[a-z_]+?__/, '');
  return TOOL_WORDS[bare] ?? bare.replace(/_/g, ' ');
}

const SHOWN_TOOLS = 6;
const SHOWN_TEXT = 900;

/** The agent's work since the last message sent to it: null when there has been none (it has not been asked anything yet). */
export function activityOf(turns: { role: 'user' | 'assistant'; parts: ({ kind: 'text'; text: string } | { kind: 'tool'; name: string; summary: string })[] }[], live: string, running: boolean): Activity | null {
  let from = -1;
  turns.forEach((turn, index) => {
    if (turn.role === 'user') from = index;
  });
  if (from === -1 && !running) return null;
  const parts = turns.slice(from + 1).flatMap((turn) => (turn.role === 'assistant' ? turn.parts : []));
  const tools = parts.flatMap((part) => (part.kind === 'tool' ? [{ label: friendlyTool(part.name), on: part.summary }] : [])).slice(-SHOWN_TOOLS);
  const said = [...parts].reverse().find((part) => part.kind === 'text');
  const text = (live.trim() ? live : said?.kind === 'text' ? said.text : '').trim();
  return { working: running, tools, text: text.length > SHOWN_TEXT ? `…${text.slice(-SHOWN_TEXT)}` : text };
}
