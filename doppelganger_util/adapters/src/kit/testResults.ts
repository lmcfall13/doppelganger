import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findNumberedTests } from '@doppelganger/extractor';
import type { TestList } from '@doppelganger/extractor/schema';
import type { RanFunction, TestResultsOutput, TestRunResult, TestStepResult } from '../contracts';
import type { Helper } from './context';
import { where } from './where';

// Runs a project's Vitest tests and says what happened to each, for a project laid out like the
// to-do app. The tests are written through the helper that records each request's response and,
// with the recorder loaded, which of the app's functions ran during it (vault/Decisions/0021).

/** Records which functions ran in each step. Node loads it into every test process, before the app's code. */
const RECORDER = fileURLToPath(new URL('./stepRecorder.ts', import.meta.url));

export const TEST_TIMEOUT_MS = 120_000;
const MAX_MESSAGE = 2_000;
const NUMBER = /^T\d{3}\b/;

export interface RunOptions {
  /** Absolute path of the app. Each test's package is a folder under it. */
  appRoot: string;
  /** Absolute path of vitest's command-line entry. */
  vitest: string;
  /** The packages to run when everything is asked for. */
  packages: string[];
  list: TestList;
  /** Numbers to run, or `all`. */
  ids: string[] | 'all';
  timeoutMs?: number;
}

/** Runs the numbered tests asked for (or every test), one package at a time. Nothing is written but a temporary report. */
export async function runVitestTests(options: RunOptions): Promise<TestRunResult[]> {
  const results: TestRunResult[] = [];
  if (options.ids === 'all') {
    for (const pkg of options.packages) results.push(...(await runPackage(options, pkg, null)));
  } else {
    const known = new Map(options.list.tests.map((test) => [test.id, test]));
    const byPackage = new Map<string, string[]>();
    for (const id of new Set(options.ids)) {
      const test = known.get(id);
      if (!test) throw new Error(`No test numbered ${id}`);
      byPackage.set(test.package, [...(byPackage.get(test.package) ?? []), id]);
    }
    for (const [pkg, ids] of byPackage) results.push(...(await runPackage(options, pkg, ids)));
  }
  return results.sort((a, b) => (a.id ?? '~') .localeCompare(b.id ?? '~') || a.name.localeCompare(b.name));
}

// No shell, and the filter is built only from numbers checked against the list, so nothing a
// caller sends can become part of a command. The report goes to a temporary folder, because by
// default it lands in the project's own folder.
async function runPackage(options: RunOptions, pkg: string, ids: string[] | null): Promise<TestRunResult[]> {
  const reportDir = mkdtempSync(path.join(tmpdir(), 'dg-tests-'));
  try {
    const reportFile = path.join(reportDir, 'report.json');
    const output = await runVitest(options, path.join(options.appRoot, pkg), ids, reportFile);
    return readResults(reportFile, options.appRoot, pkg, ids, output);
  } finally {
    rmSync(reportDir, { recursive: true, force: true });
  }
}

function runVitest(options: RunOptions, cwd: string, ids: string[] | null, reportFile: string) {
  return new Promise<{ timedOut: boolean; error?: string }>((resolve) => {
    const filter = ids ? ['-t', ids.join('|')] : [];
    const child = spawn(process.execPath, [options.vitest, 'run', ...filter, '--reporter=json', `--outputFile=${reportFile}`], {
      cwd,
      env: { ...process.env, NO_COLOR: '1', NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${pathToFileURL(RECORDER).href}`.trim() },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs ?? TEST_TIMEOUT_MS);
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ timedOut, error: error.message });
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ timedOut, error: stderr.trim() || undefined });
    });
  });
}

interface VitestReport {
  testResults?: {
    name?: string;
    assertionResults?: { title?: string; status?: string; duration?: number | null; failureMessages?: string[]; meta?: Record<string, unknown> }[];
  }[];
}

function parseReport(file: string): VitestReport | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as VitestReport;
  } catch {
    return null;
  }
}

function readResults(reportFile: string, appRoot: string, pkg: string, ids: string[] | null, output: { timedOut: boolean; error?: string }): TestRunResult[] {
  const report = parseReport(reportFile);
  if (!report) {
    const message = (output.timedOut ? 'The run timed out' : output.error ?? 'The test command gave no report').slice(0, MAX_MESSAGE);
    // Each number asked for failed; when everything was asked for, there is nothing to name.
    return (ids ?? []).map((id) => ({ id, name: id, file: pkg, status: 'failed', durationMs: 0, message, ran: 'unavailable', testsApp: null }));
  }

  const found = new Map<string, TestRunResult>();
  const unnumbered: TestRunResult[] = [];
  for (const file of report.testResults ?? []) {
    const rel = file.name ? path.relative(appRoot, file.name).split(path.sep).join('/') : pkg;
    for (const assertion of file.assertionResults ?? []) {
      const title = assertion.title ?? '';
      const id = NUMBER.exec(title)?.[0] ?? null;
      if (ids && (!id || !ids.includes(id))) continue;
      const result = toResult(appRoot, id, title, rel, assertion);
      if (id) found.set(id, result);
      else unnumbered.push(result);
    }
  }
  if (!ids) return [...found.values(), ...unnumbered];
  // A number asked for that the report does not mention was not run.
  return ids.map((id) => found.get(id) ?? { id, name: id, file: pkg, status: 'skipped', durationMs: 0, ran: 'unavailable', testsApp: null });
}

function toResult(appRoot: string, id: string | null, name: string, file: string, assertion: NonNullable<NonNullable<VitestReport['testResults']>[number]['assertionResults']>[number]): TestRunResult {
  const result: TestRunResult = {
    id,
    name,
    file,
    status: assertion.status === 'passed' ? 'passed' : assertion.status === 'failed' ? 'failed' : 'skipped',
    durationMs: Math.round(assertion.duration ?? 0),
    ran: 'unavailable',
    testsApp: null,
    ...(assertion.failureMessages?.length ? { message: assertion.failureMessages.join('\n').slice(0, MAX_MESSAGE) } : {}),
  };
  if (assertion.meta && 'actual' in assertion.meta) {
    const actual = assertion.meta.actual;
    if (Array.isArray(actual) && actual.every((step) => typeof step === 'object' && step !== null && typeof (step as { status?: unknown }).status === 'number')) {
      const steps = actual as TestStepResult[];
      // The recorder names files by their full path; the contract names them from the project.
      const root = realpathOf(appRoot);
      const relative = (fn: RanFunction): RanFunction => ({ ...fn, file: path.relative(root, realpathOf(fn.file)).split(path.sep).join('/') });
      result.steps = steps.map((step) => ({ status: step.status, body: step.body, ...(Array.isArray(step.ran) ? { ran: step.ran.map(relative) } : {}) }));
      // Only steps that had a recorder say what ran; if none did, nothing is known.
      const recorded = result.steps.filter((step) => step.ran !== undefined);
      if (recorded.length > 0) {
        result.ran = recorded.flatMap((step) => step.ran as RanFunction[]);
        result.testsApp = result.ran.length > 0;
      }
    } else {
      result.value = actual;
    }
  }
  return result;
}

function realpathOf(file: string): string {
  try {
    return realpathSync.native(file);
  } catch {
    return file;
  }
}

/** The project's own Vitest, as the folder `dir` would find it, or null when it is not installed. */
export function vitestFor(dir: string): string | null {
  try {
    return path.join(path.dirname(createRequire(path.join(dir, 'package.json')).resolve('vitest/package.json')), 'vitest.mjs');
  } catch {
    return null;
  }
}

/** `--all`, or `--tests T001,T002`. Anything else is refused, never guessed at. */
export function parseTestArgs(args: string[]): string[] | 'all' {
  if (args.length === 1 && args[0] === '--all') return 'all';
  if (args.length === 2 && args[0] === '--tests' && /^T\d{3}(,T\d{3})*$/.test(args[1])) return args[1].split(',');
  throw new Error('Give --all, or --tests T001,T002 with test numbers');
}

export const testResults: Helper = async (context): Promise<TestResultsOutput | { unavailable: string }> => {
  const { repoRoot, root, layout } = where(context);
  const ids = parseTestArgs(context.args);
  const list = findNumberedTests({ repoRoot, root, packages: layout.testPackages });
  // The project's own Vitest: each project has its own install.
  const vitest = vitestFor(path.join(context.projectDir, layout.testPackages[0]));
  if (!vitest) return { unavailable: 'Vitest is not installed for this project: install the project first' };
  return { results: await runVitestTests({ appRoot: context.projectDir, vitest, packages: layout.testPackages, list, ids }) };
};
