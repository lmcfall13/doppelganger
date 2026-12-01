import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findNumberedTests, repoRoot } from '@doppelganger/extractor';
import { checkOutput, createAdapterHub, parseTestArgs, vitestFor } from '../src';
import { entryFor, makeProject, withKit, writeManifest } from './helpers';

// The to-do app's Test results adapter is its own script, .doppelganger/adapters/test-results.mjs,
// which calls the kit's reader for numbered Vitest tests. It runs them with the project's own Vitest.
const projectDir = path.join(repoRoot, 'projects', 'todo-app');
const hub = createAdapterHub({ projectDir });
const tests = findNumberedTests({ repoRoot, root: 'projects/todo-app', packages: ['server', 'shared'] });

async function results(args: string[]) {
  const result = await hub.run('test-results', args);
  if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return result.output.results;
}

describe('the arguments', () => {
  it.each([
    [['--all'], 'all'],
    [['--tests', 'T001'], ['T001']],
    [['--tests', 'T001,T005,T042'], ['T001', 'T005', 'T042']],
  ])('reads %j', (args, ids) => {
    expect(parseTestArgs(args)).toEqual(ids);
  });

  it.each([
    [[]],
    [['--tests']],
    [['--tests', '']],
    [['--tests', 'T001,']],
    [['--tests', 'T1']],
    [['--tests', 'T001|.*']],
    [['--tests', 'T001; touch pwned']],
    [['--tests', 'T001', '--all']],
    [['-t', 'T001']],
    [['--reporter=verbose']],
  ])('refuses %j, so nothing a caller sends becomes part of a command', (args) => {
    expect(() => parseTestArgs(args)).toThrow(/--all, or --tests/);
  });
});

describe('the project\'s own Vitest', () => {
  it('is the one installed in the project, not Doppelgänger\'s', () => {
    const found = vitestFor(path.join(projectDir, 'server'));
    expect(found).not.toBeNull();
    expect(realpathSync(found!)).toBe(realpathSync(path.join(projectDir, 'node_modules', 'vitest', 'vitest.mjs')));
    expect(existsSync(found!)).toBe(true);
  });

  it('is null for a folder with no install', () => {
    expect(vitestFor(makeProject({ 'server/package.json': '{}' }))).toBeNull();
  });

  it('a project that has not been installed is unavailable, and says to install it', async () => {
    const dir = makeProject({
      'server/package.json': '{}',
      'server/test/a.test.ts': "import { it } from 'vitest';\nit('T001 works', () => {});\n",
      '.doppelganger/adapters/test-results.mjs': withKit(`kit.extractor.testResults({ testPackages: ['server'] })`),
    });
    writeManifest(dir, [entryFor('test-results', 'adapters/test-results.mjs')]);
    expect(await createAdapterHub({ projectDir: dir }).run('test-results', ['--all'])).toEqual({ status: 'unavailable', type: 'test-results', reason: 'Vitest is not installed for this project: install the project first' });
  }, 30_000);
});

describe('on the to-do app', () => {
  it('runs one numbered test, and says what each request got back and which functions ran', async () => {
    const wanted = tests.tests.find((test) => test.kind === 'integration')!;
    const [result] = await results(['--tests', wanted.id]);
    expect(result).toMatchObject({ id: wanted.id, status: 'passed', testsApp: true });
    expect(result.name).toContain(wanted.id);
    expect(result.steps!.length).toBeGreaterThan(0);
    for (const step of result.steps!) {
      expect(step.status).toBeTypeOf('number');
      expect(step.ran!.length).toBeGreaterThan(0);
    }
    expect(Array.isArray(result.ran) && result.ran.length).toBeGreaterThan(0);
    // The app's own functions, by file in the project, and nothing of the recorder's or the tests'.
    for (const fn of result.ran as { file: string }[]) expect(fn.file).not.toMatch(/stepRecorder|\/test\//);
  }, 60_000);

  it('runs only the numbers asked for', async () => {
    const [first, second] = tests.tests;
    const found = await results(['--tests', `${first.id},${second.id}`]);
    expect(found.map((result) => result.id)).toEqual([first.id, second.id].sort());
  }, 60_000);

  it('runs every test when asked for all, each with its number', async () => {
    const found = await results(['--all']);
    expect(found.map((result) => result.id).sort()).toEqual(tests.tests.map((test) => test.id).sort());
    expect(found.every((result) => result.status === 'passed')).toBe(true);
    const output = { contract: 'test-results@1', results: found };
    expect(checkOutput('test-results', output)).toEqual({ ok: true });
  }, 120_000);

  it('a test that calls one function reports its value, and says it does not know what ran', async () => {
    const unit = tests.tests.find((test) => test.kind === 'unit');
    if (!unit) return;
    const [result] = await results(['--tests', unit.id]);
    expect(result.status).toBe('passed');
    expect(result.steps).toBeUndefined();
    expect(result.value).not.toBeUndefined();
    expect(result.ran).toBe('unavailable');
    expect(result.testsApp).toBeNull();
  }, 60_000);

  it('refuses a number the project does not have', async () => {
    const result = await hub.run('test-results', ['--tests', 'T999']);
    expect(result).toMatchObject({ status: 'failed' });
    expect((result as { message: string }).message).toContain('No test numbered T999');
  }, 30_000);

  it('is never remembered: each run goes to the tests', async () => {
    const wanted = tests.tests[0].id;
    const a = await hub.run('test-results', ['--tests', wanted]);
    const b = await hub.run('test-results', ['--tests', wanted]);
    expect(a.status === 'ok' && b.status === 'ok' && a.ranAt !== b.ranAt).toBe(true);
  }, 60_000);
});
