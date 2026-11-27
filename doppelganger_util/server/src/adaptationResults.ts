import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { TestRunResult } from '@doppelganger/adapters';
import { OWN_DIR } from './importProject';

// The project's own tests, run before the agent changes anything and again after
// (vault/Specs/Import Spec.md). Numbering the tests and adding headers must not change what they do,
// so the two runs must show the same tests with the same results.

export interface RunCounts {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
}

export interface RunSummary extends RunCounts {
  at: string;
  /** Each test, by file and name without its number, and how it went: the same name twice is two entries. */
  tests: { file: string; name: string; status: string }[];
}

/** A test's name as it was before it was numbered: `Card T007 renders` and `Card renders` are the same test. */
export const unnumbered = (name: string): string => name.replace(/\bT\d{3}\s+/g, '').replace(/ > /g, ' ').replace(/\s+/g, ' ').trim();

export function summarizeRun(results: TestRunResult[], now: () => Date = () => new Date()): RunSummary {
  const count = (status: string) => results.filter((result) => result.status === status).length;
  return {
    at: now().toISOString(),
    total: results.length,
    passed: count('passed'),
    failed: count('failed'),
    skipped: count('skipped'),
    tests: results.map((result) => ({ file: result.file, name: unnumbered(result.name), status: result.status })).sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name) || a.status.localeCompare(b.status)),
  };
}

export interface Difference {
  file: string;
  name: string;
  before: string | null;
  after: string | null;
}

export interface RunComparison {
  /** True when the same tests are there, with the same results. */
  same: boolean;
  before: RunCounts;
  after: RunCounts;
  differences: Difference[];
}

const counts = ({ total, passed, failed, skipped }: RunSummary): RunCounts => ({ total, passed, failed, skipped });

/** Pairs the tests of two runs by file and name (the same name twice, in order) and lists what is different. */
export function compareRuns(before: RunSummary, after: RunSummary): RunComparison {
  const queue = new Map<string, string[]>();
  const key = (test: { file: string; name: string }) => `${test.file}\0${test.name}`;
  for (const test of after.tests) queue.set(key(test), [...(queue.get(key(test)) ?? []), test.status]);
  const differences: Difference[] = [];
  for (const test of before.tests) {
    const found = queue.get(key(test))?.shift() ?? null;
    if (found !== test.status) differences.push({ file: test.file, name: test.name, before: test.status, after: found });
  }
  for (const test of after.tests) {
    const left = queue.get(key(test));
    if (left?.length) {
      for (const status of left) differences.push({ file: test.file, name: test.name, before: null, after: status });
      queue.set(key(test), []);
    }
  }
  return { same: differences.length === 0, before: counts(before), after: counts(after), differences };
}

export type Moment = 'before' | 'after';
const file = (projectDir: string, moment: Moment) => path.join(projectDir, OWN_DIR, `tests-${moment}.json`);

export function saveRun(projectDir: string, moment: Moment, summary: RunSummary) {
  mkdirSync(path.join(projectDir, OWN_DIR), { recursive: true });
  writeFileSync(file(projectDir, moment), JSON.stringify(summary, null, 2) + '\n');
}

export function readRun(projectDir: string, moment: Moment): RunSummary | null {
  if (!existsSync(file(projectDir, moment))) return null;
  try {
    return JSON.parse(readFileSync(file(projectDir, moment), 'utf8')) as RunSummary;
  } catch {
    return null;
  }
}
