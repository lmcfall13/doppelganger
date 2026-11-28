import { describe, expect, it } from 'vitest';
import { accuracyText, actions, differenceLines, ignoredLine, importUrlError, problemLines, steps, type AdaptationView, type Check } from '../src/importFlow';

const clean: Check = { ok: true, changed: [], unlogged: [], loggedButUnchanged: [], outsideTests: [] };
const view = (over: Partial<AdaptationView> = {}): AdaptationView => ({ plan: null, install: null, changes: [], check: clean, tests: { before: null, after: null }, ...over });
const plan = (status: 'open' | 'approved' | 'cancelled') => ({ status, lines: [{ summary: 'Number the tests', details: [] }, { summary: 'Write a Run adapter', details: [] }], proposedAt: 't' });
const counts = { at: 't', total: 43, passed: 43, failed: 0, skipped: 0 };
const states = (v: AdaptationView) => steps(v).map((step) => `${step.key}:${step.state}`).join(' ');

describe('the address', () => {
  it.each(['https://github.com/warteamx/lab1-todoApp', 'https://github.com/a/b.git', ' https://github.com/a/b/ '])('accepts %j', (text) => expect(importUrlError(text)).toBeNull());
  it.each([
    ['', 'Paste the address'],
    ['   ', 'Paste the address'],
    ['github.com/a/b', 'Use a GitHub address'],
    ['http://github.com/a/b', 'Use a GitHub address'],
    ['https://gitlab.com/a/b', 'Use a GitHub address'],
    ['https://github.com/a', 'Use a GitHub address'],
    ['https://github.com/a/b/tree/main', 'Use a GitHub address'],
    ['https://github.com.evil.example/a/b', 'Use a GitHub address'],
  ])('refuses %j', (text, why) => expect(importUrlError(text)).toContain(why));
});

describe('where a person is in an import', () => {
  it('begins with the plan, and everything after it waits', () => {
    expect(states(view())).toBe('plan:next approve:waiting install:waiting before:waiting adapt:waiting after:waiting');
  });

  it('then the person approves', () => {
    expect(states(view({ plan: plan('open') }))).toBe('plan:done approve:next install:waiting before:waiting adapt:waiting after:waiting');
  });

  it('a cancelled plan sends the person back to the agent', () => {
    const found = steps(view({ plan: plan('cancelled') }));
    expect(found[0]).toMatchObject({ state: 'next', note: expect.stringContaining('cancelled') });
  });

  it('then install, then the before, then the agent\'s work, then the after, in that order', () => {
    expect(states(view({ plan: plan('approved') }))).toBe('plan:done approve:done install:next before:waiting adapt:waiting after:waiting');
    const installed = view({ plan: plan('approved'), install: { ok: true, steps: [] } });
    expect(states(installed)).toBe('plan:done approve:done install:done before:next adapt:waiting after:waiting');
    const before = { ...installed, tests: { before: counts, after: null } };
    expect(states(before)).toBe('plan:done approve:done install:done before:done adapt:next after:waiting');
    const adapted = { ...before, changes: [{ id: 1, at: 't', adapter: 'tests', files: ['a'], reason: 'x' }] };
    expect(states(adapted)).toBe('plan:done approve:done install:done before:done adapt:done after:next');
    expect(states({ ...adapted, tests: { before: counts, after: counts } })).toBe('plan:done approve:done install:done before:done adapt:done after:done');
  });

  it('does not call the agent\'s work done while its log does not match the files', () => {
    const bad = view({ plan: plan('approved'), install: { ok: true, steps: [] }, tests: { before: counts, after: null }, changes: [{ id: 1, at: 't', adapter: 'tests', files: ['a'], reason: 'x' }], check: { ...clean, ok: false, unlogged: ['b'] } });
    expect(steps(bad).find((step) => step.key === 'adapt')?.state).toBe('next');
  });

  it('skips the tests before and after for a project that has none, so the steps are not stuck', () => {
    const noTests = view({ plan: plan('approved'), install: { ok: true, steps: [] }, testCount: 0, changes: [{ id: 1, at: 't', adapter: 'run', files: ['a'], reason: 'x' }] });
    expect(states(noTests)).toBe('plan:done approve:done install:done before:done adapt:done after:done');
    expect(steps(noTests).find((step) => step.key === 'before')?.note).toBe('Skipped: the project has no tests');
    expect(steps(noTests).find((step) => step.key === 'after')?.note).toBe('Skipped: the project has no tests');
    expect(actions(noTests)).toMatchObject({ baseline: false, verify: false });
  });

  it('does not skip them while it is not yet known whether there are tests, nor when there are some', () => {
    expect(steps(view({ plan: plan('approved'), install: { ok: true, steps: [] }, testCount: null })).find((step) => step.key === 'before')?.state).toBe('next');
    expect(actions(view({ plan: plan('approved'), testCount: 43 })).baseline).toBe(true);
  });

  it('says why an install stopped', () => {
    const stopped = view({ plan: plan('approved'), install: { ok: false, steps: [], stopped: 'npm ci exited with code 1' } });
    expect(steps(stopped).find((step) => step.key === 'install')).toMatchObject({ state: 'next', note: 'Stopped: npm ci exited with code 1' });
  });

  it('says whether the after is the same as the before', () => {
    const same = view({ tests: { before: counts, after: counts, comparison: { same: true, before: counts, after: counts, differences: [] } } });
    expect(steps(same).find((step) => step.key === 'after')?.note).toBe('The same tests, the same results');
    const different = view({ tests: { before: counts, after: counts, comparison: { same: false, before: counts, after: counts, differences: [] } } });
    expect(steps(different).find((step) => step.key === 'after')?.note).toContain('Different');
  });
});

describe('which buttons can be pressed', () => {
  it('only Approve and Cancel while a plan is open', () => {
    expect(actions(view({ plan: plan('open') }))).toEqual({ approve: true, cancel: true, install: false, baseline: false, verify: false });
  });
  it('nothing before there is a plan, and nothing for a cancelled one', () => {
    expect(Object.values(actions(view())).some(Boolean)).toBe(false);
    expect(Object.values(actions(view({ plan: plan('cancelled') }))).some(Boolean)).toBe(false);
  });
  it('after Approve: install, and the before', () => {
    expect(actions(view({ plan: plan('approved') }))).toEqual({ approve: false, cancel: false, install: true, baseline: true, verify: false });
  });
  it('once installed there is no install button; once there is a before, there is a verify, and no second before', () => {
    const found = actions(view({ plan: plan('approved'), install: { ok: true, steps: [] }, tests: { before: counts, after: null } }));
    expect(found).toEqual({ approve: false, cancel: false, install: false, baseline: false, verify: true });
  });
  it('the before is no longer the before once the project has changed', () => {
    expect(actions(view({ plan: plan('approved'), check: { ...clean, changed: ['server/test/a.test.ts'] } })).baseline).toBe(false);
  });
  it('a failed install can be tried again', () => {
    expect(actions(view({ plan: plan('approved'), install: { ok: false, steps: [] } })).install).toBe(true);
  });
});

describe('what is wrong with the changes, in words', () => {
  it('is empty when nothing is', () => expect(problemLines(clean)).toEqual([]));
  it('says each kind, with the first few files', () => {
    const lines = problemLines({ ok: false, changed: [], outsideTests: ['a', 'b', 'c', 'd'], unlogged: ['x'], loggedButUnchanged: ['y', 'z'] });
    expect(lines).toEqual([
      '4 files of the app itself changed, and only test files may: a, b, c, …',
      '1 changed file not in the log: x',
      '2 logged files that did not change: y, z',
    ]);
  });
});

describe('the accuracy table, in words', () => {
  const row = (over: object) => ({ what: 'routes' as const, appHas: 12, found: 12, percent: 100, method: 'm', adapter: { type: 'routes', status: 'ok' }, ...over });
  it('what was found against what the app has', () => expect(accuracyText(row({ found: 11, percent: 92 }))).toBe('11 of 12 (92%)'));
  it('without a percent when there is none', () => expect(accuracyText(row({ appHas: 0, found: 0, percent: null }))).toBe('0 of 0'));
  it('the adapter\'s own word when it is not working', () => {
    expect(accuracyText(row({ found: null, percent: null, adapter: { type: 'routes', status: 'unavailable', reason: 'routes are built from a variable' } }))).toBe('unavailable: routes are built from a variable');
    expect(accuracyText(row({ found: null, percent: null, adapter: { type: 'routes', status: 'missing' } }))).toBe('missing');
    expect(accuracyText(row({ found: null, percent: null }))).toBe('not run yet');
  });
});

describe('how before and after differ, in words', () => {
  const diff = (n: number) => Array.from({ length: n }, (_, i) => ({ file: 'f', name: `t${i}`, before: i % 2 ? null : 'passed', after: i % 2 ? 'passed' : 'failed' }));
  it('names each, up to a few, and counts the rest', () => {
    const lines = differenceLines({ same: false, before: { total: 1, passed: 1, failed: 0, skipped: 0 }, after: { total: 1, passed: 0, failed: 1, skipped: 0 }, differences: diff(7) });
    expect(lines).toHaveLength(6);
    expect(lines[0]).toBe('t0: passed before, failed after');
    expect(lines[1]).toBe('t1: not there before, passed after');
    expect(lines[5]).toBe('and 2 more');
  });
});

describe('flaky tests that were left out, in words', () => {
  const counts = { total: 1, passed: 1, failed: 0, skipped: 0 };
  const base = { same: true, before: counts, after: counts, differences: [] };
  const left = (n: number) => Array.from({ length: n }, (_, i) => ({ file: 'f', name: `t${i}`, before: 'failed', after: 'passed' }));
  it('says nothing when there are none', () => {
    expect(ignoredLine(base)).toBeNull();
    expect(ignoredLine({ ...base, ignored: [] })).toBeNull();
  });
  it('says one in the singular', () => expect(ignoredLine({ ...base, ignored: left(1) })).toBe('1 test that pass and fail on their own was left out of the comparison: t0'));
  it('names two and counts the rest', () => expect(ignoredLine({ ...base, ignored: left(4) })).toBe('4 tests that pass and fail on their own were left out of the comparison: t0; t1; …'));
});
