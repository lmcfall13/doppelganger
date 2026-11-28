import { describe, expect, it } from 'vitest';
import { accuracyText, actions, activityOf, adaptLines, differenceLines, friendlyTool, ignoredLine, importUrlError, missingKeys, neededKeys, problemLines, repoName, startingSteps, steps, type AdaptationView, type Check } from '../src/importFlow';

const clean: Check = { ok: true, changed: [], unlogged: [], loggedButUnchanged: [], outsideTests: [] };
const view = (over: Partial<AdaptationView> = {}): AdaptationView => ({ plan: null, install: null, changes: [], check: clean, tests: { before: null, after: null }, ...over });
const plan = (status: 'open' | 'approved' | 'cancelled') => ({ status, lines: [{ summary: 'Number the tests', details: [] }, { summary: 'Write a Run adapter', details: [] }], proposedAt: 't' });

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

describe('where an import is, in the steps the person sees', () => {
  const done = { at: 't', summary: 'Read the routes and the schema.' };
  const installed = { ok: true, steps: [] };
  const words = (v: AdaptationView) => steps(v).map((step) => `${step.key}:${step.state}`).join(' ');

  it('begins with the agent reading, and only the approval is the person\'s', () => {
    expect(words(view())).toBe('import:done read:active approve:todo install:todo adapt:todo');
    expect(steps(view()).map((step) => step.title)).toEqual([
      'The project is brought in from GitHub',
      'The agent reads the project and writes a plan',
      'You approve the plan',
      'The project is installed in its own folder',
      'The agent writes the adapters and checks the tests',
    ]);
  });

  it('then waits for the approval, and tells the person that is all they need to do', () => {
    const found = steps(view({ plan: plan('open') }));
    expect(found.map((step) => step.state)).toEqual(['done', 'done', 'active', 'todo', 'todo']);
    expect(found[1].detail).toEqual(['2 lines in the plan']);
    expect(found[2].detail[0]).toContain('the only thing you need to do');
  });

  it('after Approve everything is the agent\'s: installing, then the adapters and tests', () => {
    expect(words(view({ plan: plan('approved') }))).toBe('import:done read:done approve:done install:active adapt:todo');
    expect(words(view({ plan: plan('approved'), install: installed }))).toBe('import:done read:done approve:done install:done adapt:active');
    expect(words(view({ plan: plan('approved'), install: installed, finished: done }))).toBe('import:done read:done approve:done install:done adapt:done');
  });

  it('a cancelled plan sends the agent to write another', () => {
    const found = steps(view({ plan: plan('cancelled') }));
    expect(found[1]).toMatchObject({ key: 'read', state: 'active' });
    expect(found[1].detail[0]).toContain('cancelled');
  });

  it('says why an install stopped, and that the agent will deal with it', () => {
    const stopped = view({ plan: plan('approved'), install: { ok: false, steps: [], stopped: 'npm ci exited with code 1' } });
    expect(steps(stopped)[3]).toMatchObject({ key: 'install', state: 'active', detail: ['Stopped: npm ci exited with code 1. The agent will try to fix it.'] });
  });

  it('once the agent says it is done, every step is done, whatever else was not seen', () => {
    expect(words(view({ finished: done }))).toBe('import:done read:done approve:done install:done adapt:done');
  });

  it('a step not reached has no detail', () => {
    expect(steps(view())[4].detail).toEqual([]);
  });
});

describe('what the agent has done so far, in a few lines', () => {
  const counts = { at: 't', total: 43, passed: 43, failed: 0, skipped: 0 };
  const ok = (type: string) => ({ type, status: 'ok' });
  it('starts with a word, not nothing', () => expect(adaptLines(view())).toEqual(['Starting']));
  it('counts the adapters that work out of those listed', () => {
    expect(adaptLines(view({ adapters: [ok('run'), ok('graph'), { type: 'routes', status: 'unavailable', reason: 'x' }] }))).toEqual(['2 of 3 adapters working']);
    expect(adaptLines(view({ adapters: [ok('run')] }))).toEqual(['1 of 1 adapter working']);
  });
  it('says there are no tests to check for a project with none', () => expect(adaptLines(view({ testCount: 0 }))).toEqual(['No tests to check']));
  it('says how the tests went before, then whether they are the same after', () => {
    expect(adaptLines(view({ tests: { before: counts, after: null } }))).toEqual(['Tests: 43 of 43 pass before any change; to be run again after']);
    const same = { same: true, before: counts, after: counts, differences: [] };
    expect(adaptLines(view({ tests: { before: counts, after: counts, comparison: same } }))).toEqual(['Tests: the same 43, with the same results, before and after']);
    expect(adaptLines(view({ tests: { before: counts, after: counts, comparison: { ...same, same: false } } }))).toEqual(['Tests: not the same before and after (see below)']);
  });
  it('counts the changes logged', () => {
    expect(adaptLines(view({ changes: [{ id: 1, at: 't', adapter: 'tests', files: ['a'], reason: 'x' }] }))).toEqual(['1 change logged']);
  });
});

describe('which buttons the person has', () => {
  it('Approve and Cancel while a plan is open, and nothing else is theirs', () => {
    expect(actions(view({ plan: plan('open') }))).toEqual({ approve: true, cancel: true });
  });
  it('nothing before there is a plan, after it is decided, or when the agent is done', () => {
    for (const found of [view(), view({ plan: plan('approved') }), view({ plan: plan('cancelled') }), view({ plan: plan('open'), finished: { at: 't', summary: 's' } })]) {
      expect(actions(found)).toEqual({ approve: false, cancel: false });
    }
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
  it('does not say "5 of 0" when the code count cannot see this kind of thing, but says what was found', () => {
    expect(accuracyText(row({ what: 'tables', appHas: 0, found: 5, percent: null }))).toBe("5 (the code count can't see this kind)");
  });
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

describe('the instant the button is pressed', () => {
  it('shows the first step under way and the rest waiting, before there is a project to ask about', () => {
    const found = startingSteps();
    expect(found.map((step) => `${step.key}:${step.state}`)).toEqual(['import:active', 'read:todo', 'approve:todo', 'install:todo', 'adapt:todo']);
    expect(found[0].detail).toEqual(['Downloading it. This takes a few seconds.']);
    expect(found.slice(1).every((step) => step.detail.length === 0)).toBe(true);
  });

  it.each([
    ['https://github.com/vicksidhu/TripN', 'TripN'],
    ['https://github.com/warteamx/lab1-todoApp.git', 'lab1-todoApp'],
    ['  https://github.com/a/b/  ', 'b'],
    ['', 'the project'],
    ['not an address', 'the project'],
  ])('names %j as %j', (address, name) => expect(repoName(address)).toBe(name));
});

describe('what the agent is doing, in words', () => {
  it.each([
    ['Read', 'Reading'],
    ['Glob', 'Looking for files'],
    ['Grep', 'Searching'],
    ['Write', 'Writing'],
    ['mcp__doppelganger__run_adapter', 'Running an adapter'],
    ['mcp__doppelganger__install_project', 'Installing'],
    ['propose_adaptation', 'Writing the plan'],
    ['mcp__doppelganger__some_new_tool', 'some new tool'],
  ])('%s is %s', (name, words) => expect(friendlyTool(name)).toBe(words));

  type Turn = Parameters<typeof activityOf>[0][number];
  const user = (text: string): Turn => ({ role: 'user', parts: [{ kind: 'text', text }] });
  const agent = (...parts: Turn['parts']): Turn => ({ role: 'assistant', parts });
  const tool = (name: string, summary: string): Turn['parts'][number] => ({ kind: 'tool', name, summary });

  it('is nothing until the agent has been asked something', () => {
    expect(activityOf([], '', false)).toBeNull();
    expect(activityOf([agent({ kind: 'text', text: 'hello' })], '', false)).toBeNull();
  });

  it('says it is working, with nothing yet, straight after it is asked', () => {
    expect(activityOf([user('Adapt it')], '', true)).toEqual({ working: true, tools: [], text: '' });
  });

  it('lists what it has done since the last message, oldest first, and the words as they arrive', () => {
    const found = activityOf([user('Adapt it'), agent(tool('Glob', '**/*.ts'), tool('Read', 'server/src/app.ts'), { kind: 'text', text: 'It is an Express server.' })], 'And a phone app in', true);
    expect(found).toEqual({ working: true, tools: [{ label: 'Looking for files', on: '**/*.ts' }, { label: 'Reading', on: 'server/src/app.ts' }], text: 'And a phone app in' });
  });

  it('uses the last thing it said once the words have stopped arriving', () => {
    const found = activityOf([user('Adapt it'), agent({ kind: 'text', text: 'First.' }, { kind: 'text', text: 'Second.' })], '', false);
    expect(found).toEqual({ working: false, tools: [], text: 'Second.' });
  });

  it('only counts what came after the last message the page sent, not the conversation before it', () => {
    const found = activityOf([user('Old question'), agent(tool('Read', 'old.ts')), user('Adapt it'), agent(tool('Read', 'new.ts'))], '', true);
    expect(found?.tools).toEqual([{ label: 'Reading', on: 'new.ts' }]);
  });

  it('keeps the last six tools, and the end of a very long text', () => {
    const many = Array.from({ length: 9 }, (_, i) => tool('Read', `f${i}.ts`));
    expect(activityOf([user('go'), agent(...many)], '', true)?.tools.map((each) => each.on)).toEqual(['f3.ts', 'f4.ts', 'f5.ts', 'f6.ts', 'f7.ts', 'f8.ts']);
    const long = 'x'.repeat(2000);
    const text = activityOf([user('go')], long, true)!.text;
    expect(text.length).toBe(901);
    expect(text.startsWith('…')).toBe(true);
  });
});

describe('the keys the app needs', () => {
  const key = (name: string, over: object = {}) => ({ name, why: 'because', fallback: false, set: false, ...over });
  const found = view({ keys: [key('MONGO_URI'), key('JWT_SECRET', { set: true }), key('PORT', { fallback: true })] });

  it('those the app cannot do without are the needed ones, given or not', () => {
    expect(neededKeys(found).map((each) => each.name)).toEqual(['MONGO_URI', 'JWT_SECRET']);
  });
  it('those not yet given are the missing ones, and a key with a fallback is never missing', () => {
    expect(missingKeys(found).map((each) => each.name)).toEqual(['MONGO_URI']);
  });
  it('are none for a project that lists none', () => {
    expect(neededKeys(view())).toEqual([]);
    expect(missingKeys(view())).toEqual([]);
  });
});
