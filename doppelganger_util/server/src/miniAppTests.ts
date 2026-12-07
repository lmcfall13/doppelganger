import { realpathSync } from 'node:fs';
import path from 'node:path';
import type { RanFunction, TestRunResult } from '@doppelganger/adapters';
import type { Graph, TestId, TestList, TestResult } from '@doppelganger/extractor/schema';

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
/** The project's Test results adapter can't say how tests run: it is missing, unavailable or failing. */
export class TestsUnavailable extends Error {}

export function createTestRunner(options: {
  /** Absolute path of the app. Each test's package is a folder under it. */
  appRoot: string;
  /** Runs the tests with these numbers and says what happened to each: the project's Test results adapter. */
  results: (ids: TestId[]) => Promise<TestRunResult[]>;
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

      running = true;
      try {
        const graph = options.graph?.();
        const results = (await options.results([...new Set(ids)])).filter((result): result is TestRunResult & { id: TestId } => result.id !== null);
        return results.map((result) => toTestResult(result, options.appRoot, graph)).sort((a, b) => (a.id < b.id ? -1 : 1));
      } finally {
        running = false;
      }
    },
  };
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
    // Relative to the project, as the contract says; a full path is made relative to it.
    const file = path.isAbsolute(fn.file) ? path.relative(root, realpath(fn.file)).split(path.sep).join('/') : fn.file;
    const node = (nodesByFile.get(file) ?? [])
      .filter((candidate) => candidate.from <= fn.line && fn.line <= candidate.to)
      .sort((a, b) => a.to - a.from - (b.to - b.from))[0];
    if (node) counts[node.id] = (counts[node.id] ?? 0) + fn.count;
  }
  return counts;
}

/**
 * The page's shape for one result: what came back from each step with the graph's nodes that
 * ran (never the raw lines), or the value a one-function test returned.
 */
function toTestResult(result: TestRunResult & { id: TestId }, appRoot: string, graph: Graph | undefined): TestResult {
  const actual = result.steps
    ? result.steps.map((step) => {
        const { ran, ...rest } = step;
        return ran === undefined ? rest : { ...rest, ran: graph ? ranToNodes(ran, graph, appRoot) : {} };
      })
    : result.value;
  return {
    id: result.id,
    status: result.status,
    durationMs: result.durationMs,
    ...(result.message ? { failure: result.message } : {}),
    ...(actual !== undefined ? { actual } : {}),
  };
}

function realpath(file: string): string {
  try {
    return realpathSync.native(file);
  } catch {
    return file;
  }
}
