import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Graph, TestId, TestList, TestResult } from '@doppelganger/extractor/schema';
import type { RanFunction } from './stepRecorder';

/** Records which functions ran in each step. Node loads it into every test process, before the app's code. */
const RECORDER = fileURLToPath(new URL('./stepRecorder.ts', import.meta.url));

// Runs the mini-app's own tests on demand and hands back what happened.
// Results are never written anywhere. The list of numbered tests is also a live stream, like
// the graph and the features: `refresh` reads the test files again after a change, and the
// page hears about it only when the list is different.

export interface TestRunner {
  /** The numbered tests, read from the files now. */
  list(): TestList;
  /** The list as `refresh` last read it, as JSON: what the page's `tests` stream holds. */
  current(): string;
  /** Called with the list each time `refresh` finds it changed. */
  subscribe(listener: (json: string) => void): () => void;
  /** Reads the test files again, and tells listeners if the list changed. */
  refresh(): void;
  /** Rejects with TestRunBusy during another run and UnknownTests for a number that doesn't exist. */
  run(ids: TestId[]): Promise<TestResult[]>;
}

export class TestRunBusy extends Error {}
export class UnknownTests extends Error {}

const TIMEOUT_MS = 120_000;
const MAX_FAILURE = 2_000;

export function createTestRunner(options: {
  /** Absolute path of the app. Each test's package is a folder under it. */
  appRoot: string;
  /** Absolute path of vitest's command-line entry. */
  vitest: string;
  list: () => TestList;
  /** The graph, to say which of its functions each step ran. Without it, steps report no functions. */
  graph?: () => Graph;
}): TestRunner {
  let running = false;
  let text = JSON.stringify(options.list());
  const listeners = new Set<(json: string) => void>();

  return {
    list: options.list,
    current: () => text,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      const next = JSON.stringify(options.list());
      if (next === text) return;
      text = next;
      for (const listener of listeners) listener(text);
    },
    async run(ids) {
      if (running) throw new TestRunBusy('Tests are already running');
      const known = new Map(options.list().tests.map((test) => [test.id, test]));
      const unknown = ids.filter((id) => !known.has(id));
      if (unknown.length) throw new UnknownTests(`No test numbered ${unknown.join(', ')}`);

      const byPackage = new Map<string, TestId[]>();
      for (const id of new Set(ids)) {
        const pkg = known.get(id)!.package;
        byPackage.set(pkg, [...(byPackage.get(pkg) ?? []), id]);
      }

      running = true;
      try {
        const results: TestResult[] = [];
        for (const [pkg, inPackage] of byPackage) {
          const found = await runPackage(options.vitest, path.join(options.appRoot, pkg), inPackage);
          results.push(...found.map((result) => withNodes(result, options.appRoot, options.graph?.())));
        }
        return results.sort((a, b) => (a.id < b.id ? -1 : 1));
      } finally {
        running = false;
      }
    },
  };
}

// No shell, and the filter is built only from numbers checked against the list,
// so nothing a caller sends can become part of a command. The report goes to a
// temporary folder, because by default it lands in the mini-app's own folder.
async function runPackage(vitest: string, cwd: string, ids: TestId[]): Promise<TestResult[]> {
  const reportDir = mkdtempSync(path.join(tmpdir(), 'dg-tests-'));
  try {
    const reportFile = path.join(reportDir, 'report.json');
    const output = await runVitest(vitest, cwd, ids, reportFile);
    return readResults(reportFile, ids, output);
  } finally {
    rmSync(reportDir, { recursive: true, force: true });
  }
}

function runVitest(vitest: string, cwd: string, ids: TestId[], reportFile: string) {
  return new Promise<{ timedOut: boolean; error?: string }>((resolve) => {
    const child = spawn(process.execPath, [vitest, 'run', '-t', ids.join('|'), '--reporter=json', `--outputFile=${reportFile}`], {
      cwd,
      env: { ...process.env, NO_COLOR: '1', NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${pathToFileURL(RECORDER).href}`.trim() },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, TIMEOUT_MS);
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

function readResults(reportFile: string, ids: TestId[], output: { timedOut: boolean; error?: string }): TestResult[] {
  const report = parseReport(reportFile);
  if (!report) {
    const failure = output.timedOut ? 'The run timed out' : output.error ?? 'The test command gave no report';
    return ids.map((id) => ({ id, status: 'failed', durationMs: 0, failure: failure.slice(0, MAX_FAILURE) }));
  }

  const found = new Map<TestId, TestResult>();
  for (const file of report.testResults ?? []) {
    for (const assertion of file.assertionResults ?? []) {
      const id = /^T\d{3}\b/.exec(assertion.title ?? '')?.[0];
      if (!id || !ids.includes(id)) continue;
      found.set(id, {
        id,
        status: assertion.status === 'passed' ? 'passed' : assertion.status === 'failed' ? 'failed' : 'skipped',
        durationMs: Math.round(assertion.duration ?? 0),
        ...(assertion.failureMessages?.length ? { failure: assertion.failureMessages.join('\n').slice(0, MAX_FAILURE) } : {}),
        ...(assertion.meta && 'actual' in assertion.meta ? { actual: assertion.meta.actual } : {}),
      });
    }
  }
  return ids.map((id) => found.get(id) ?? { id, status: 'skipped', durationMs: 0 });
}

interface VitestReport {
  testResults?: {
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

/**
 * Turns each step's functions that ran (file and line) into the graph's nodes
 * and how many times each ran. A function inside a node counts for that node, so
 * a callback inside a handler counts for the handler.
 */
export function ranToNodes(ran: RanFunction[], graph: Graph, appRoot: string): Record<string, number> {
  const root = realpath(appRoot);
  const nodesByFile = new Map<string, { id: string; from: number; to: number }[]>();
  for (const [id, node] of Object.entries(graph.nodes)) {
    nodesByFile.set(node.file, [...(nodesByFile.get(node.file) ?? []), { id, from: node.lines[0], to: node.lines[1] }]);
  }
  const counts: Record<string, number> = {};
  for (const fn of ran) {
    const file = path.relative(root, realpath(fn.file)).split(path.sep).join('/');
    const node = (nodesByFile.get(file) ?? [])
      .filter((candidate) => candidate.from <= fn.line && fn.line <= candidate.to)
      .sort((a, b) => a.to - a.from - (b.to - b.from))[0];
    if (node) counts[node.id] = (counts[node.id] ?? 0) + fn.count;
  }
  return counts;
}

function withNodes(result: TestResult, appRoot: string, graph: Graph | undefined): TestResult {
  if (!Array.isArray(result.actual)) return result;
  return {
    ...result,
    actual: result.actual.map((step: unknown) => {
      if (!step || typeof step !== 'object' || !Array.isArray((step as { ran?: unknown }).ran)) return step;
      const { ran, ...rest } = step as { ran: RanFunction[] };
      return { ...rest, ran: graph ? ranToNodes(ran, graph, appRoot) : {} };
    }),
  };
}

function realpath(file: string): string {
  try {
    return realpathSync.native(file);
  } catch {
    return file;
  }
}
