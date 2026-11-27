import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { TestRunResult } from '@doppelganger/adapters';
import { compareRuns, flakyTests, readRun, saveRun, summarizeRun, unnumbered } from '../src/adaptationResults';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

const result = (name: string, status: TestRunResult['status'] = 'passed', file = 'server/a.test.ts'): TestRunResult => ({ id: null, name, file, status, durationMs: 1, ran: [], testsApp: true });
const at = () => new Date('2026-11-27T12:00:00Z');

describe('a test\'s name before it was numbered', () => {
  it.each([
    ['Card T007 renders', 'Card renders'],
    ['Card renders', 'Card renders'],
    ['T001 adds a todo', 'adds a todo'],
    ['Todo API > T002 adds', 'Todo API adds'],
    ['  spaced   out  ', 'spaced out'],
    ['mentions T1234 inside', 'mentions T1234 inside'],
  ])('%s is %s', (name, plain) => expect(unnumbered(name)).toBe(plain));
});

describe('summarizing a run', () => {
  it('counts what happened and lists each test by file and plain name', () => {
    const summary = summarizeRun([result('b T002 two', 'failed'), result('a one'), result('c three', 'skipped')], at);
    expect(summary).toMatchObject({ at: '2026-11-27T12:00:00.000Z', total: 3, passed: 1, failed: 1, skipped: 1 });
    expect(summary.tests.map((test) => test.name)).toEqual(['a one', 'b two', 'c three']);
  });
});

describe('comparing before and after', () => {
  const run = (...results: TestRunResult[]) => summarizeRun(results, at);

  it('is the same when numbering changed only the names', () => {
    const before = run(result('adds a todo'), result('removes a todo', 'failed'));
    const after = run(result('T001 adds a todo'), result('T002 removes a todo', 'failed'));
    expect(compareRuns(before, after)).toMatchObject({ same: true, differences: [], before: { total: 2, passed: 1, failed: 1 }, after: { total: 2, passed: 1, failed: 1 } });
  });

  it('says which test changed its result', () => {
    const found = compareRuns(run(result('adds')), run(result('T001 adds', 'failed')));
    expect(found.same).toBe(false);
    expect(found.differences).toEqual([{ file: 'server/a.test.ts', name: 'adds', before: 'passed', after: 'failed' }]);
  });

  it('says which test went missing, and which appeared', () => {
    const found = compareRuns(run(result('gone'), result('kept')), run(result('kept'), result('new')));
    expect(found.differences).toEqual([
      { file: 'server/a.test.ts', name: 'gone', before: 'passed', after: null },
      { file: 'server/a.test.ts', name: 'new', before: null, after: 'passed' },
    ]);
  });

  it('a test of the same name in another file is another test', () => {
    const found = compareRuns(run(result('x', 'passed', 'a.test.ts')), run(result('x', 'passed', 'b.test.ts')));
    expect(found.differences.map((difference) => [difference.file, difference.before, difference.after])).toEqual([['a.test.ts', 'passed', null], ['b.test.ts', null, 'passed']]);
  });

  it('the same name twice in one file is two tests, matched in order, and an extra copy is a difference', () => {
    expect(compareRuns(run(result('x'), result('x')), run(result('x'), result('x'))).same).toBe(true);
    const found = compareRuns(run(result('x')), run(result('x'), result('x')));
    expect(found.differences).toEqual([{ file: 'server/a.test.ts', name: 'x', before: null, after: 'passed' }]);
  });

  it('two empty runs are the same, which is a thing to be told about elsewhere', () => {
    expect(compareRuns(run(), run())).toMatchObject({ same: true, before: { total: 0 } });
  });
});

describe('tests that come and go on their own', () => {
  const run = (...results: TestRunResult[]) => summarizeRun(results, at);

  it('finds the tests that did not do the same thing when the same run was repeated', () => {
    const first = run(result('steady'), result('flaky', 'failed'), result('also steady', 'failed'));
    const second = run(result('steady'), result('flaky', 'passed'), result('also steady', 'failed'));
    expect(flakyTests(first, second)).toEqual([{ file: 'server/a.test.ts', name: 'flaky' }]);
    expect(flakyTests(first, first)).toEqual([]);
  });

  it('names a test once, however it differs', () => {
    expect(flakyTests(run(result('x'), result('x')), run(result('x', 'failed'), result('x', 'failed')))).toEqual([{ file: 'server/a.test.ts', name: 'x' }]);
  });

  it('leaves a flaky test out of the comparison, and says it did', () => {
    const before = { ...run(result('a'), result('flaky', 'failed')), flaky: [{ file: 'server/a.test.ts', name: 'flaky' }] };
    const after = run(result('T001 a'), result('T002 flaky', 'passed'));
    const found = compareRuns(before, after);
    expect(found.same).toBe(true);
    expect(found.differences).toEqual([]);
    expect(found.ignored).toEqual([{ file: 'server/a.test.ts', name: 'flaky', before: 'failed', after: 'passed' }]);
  });

  it('a flaky mark on the after counts too, and a real difference is still a difference', () => {
    const before = run(result('a'), result('b'), result('flaky'));
    const after = { ...run(result('a', 'failed'), result('b'), result('flaky', 'failed')), flaky: [{ file: 'server/a.test.ts', name: 'flaky' }] };
    const found = compareRuns(before, after);
    expect(found.same).toBe(false);
    expect(found.differences).toEqual([{ file: 'server/a.test.ts', name: 'a', before: 'passed', after: 'failed' }]);
    expect(found.ignored.map((each) => each.name)).toEqual(['flaky']);
  });
});

describe('keeping the two runs', () => {
  it('saves each under .doppelganger/ and reads it back, and says null when there is none', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-runs-'));
    cleanup.push(dir);
    expect(readRun(dir, 'before')).toBeNull();
    const summary = summarizeRun([result('a')], at);
    saveRun(dir, 'before', summary);
    expect(readRun(dir, 'before')).toEqual(summary);
    expect(readRun(dir, 'after')).toBeNull();
  });
});
