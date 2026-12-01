import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from '@doppelganger/extractor';
import { checkOutput, createAdapterHub, findConfig, findReplaced, joinResults, normalizeName, parseRunnerSettings } from '../src';
import type { Recorded, ReportedTest } from '../src/kit/runnerTests';
import { linkTo, remove, withKit, writeFiles as write } from './helpers';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) remove(cleanup.pop()!);
});
const temp = (prefix: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  cleanup.push(dir);
  return dir;
};

describe('the settings', () => {
  it('names the runner and the folder the tests run in', () => {
    expect(parseRunnerSettings({ runner: 'jest', cwd: 'client' })).toEqual({ runner: 'jest', cwds: ['client'], record: 'always' });
    expect(parseRunnerSettings({ runner: 'vitest', cwd: 'server', timeoutMs: 60000 })).toEqual({ runner: 'vitest', cwds: ['server'], record: 'always', timeoutMs: 60000 });
  });

  it('or a list of folders, for a project whose tests are in several packages, without repeats', () => {
    expect(parseRunnerSettings({ runner: 'vitest', cwds: ['packages/a', 'packages/b', 'packages/a'] })).toEqual({ runner: 'vitest', cwds: ['packages/a', 'packages/b'], record: 'always' });
  });

  it('says when to record which functions ran: always, never, or only for a few tests at once', () => {
    expect(parseRunnerSettings({ runner: 'vitest', cwd: 'server', record: 'never' }).record).toBe('never');
    expect(parseRunnerSettings({ runner: 'vitest', cwd: 'server', record: 6 }).record).toBe(6);
    for (const record of [0, 1.5, 'sometimes', true]) expect(() => parseRunnerSettings({ runner: 'vitest', cwd: 'server', record })).toThrow();
  });
  it.each([{}, { runner: 'mocha', cwd: 'a' }, { runner: 'jest' }, { runner: 'jest', cwd: '' }, { runner: 'jest', cwd: 'a', timeoutMs: 5 }, { runner: 'jest', cwd: 'a', timeoutMs: '9' }, { runner: 'jest', cwds: [] }, { runner: 'jest', cwds: 'a' }, { runner: 'jest', cwds: ['a', ''] }, { runner: 'jest', cwds: Array.from({ length: 21 }, (_, i) => `p${i}`) }])('refuses %j', (settings) => {
    expect(() => parseRunnerSettings(settings as Record<string, unknown>)).toThrow();
  });
});

describe('finding the project\'s own config', () => {
  it('jest: the "jest" key of package.json, or a config file, or nothing', () => {
    const keyed = temp('dg-cfg-');
    write(keyed, { 'package.json': '{"jest":{"preset":"x"}}', 'jest.config.js': 'module.exports = {}' });
    expect(findConfig(keyed, 'jest')).toEqual({ file: null });
    const filed = temp('dg-cfg-');
    write(filed, { 'package.json': '{}', 'jest.config.js': 'module.exports = {}' });
    expect(findConfig(filed, 'jest')).toEqual({ file: path.join(filed, 'jest.config.js') });
    const none = temp('dg-cfg-');
    write(none, { 'package.json': '{}' });
    expect(findConfig(none, 'jest')).toEqual({ file: null });
  });

  it.each(['jest.config.ts', 'jest.config.mjs', 'jest.config.mts'])('jest: %s can not be extended, and says so instead of ignoring it', (name) => {
    const dir = temp('dg-cfg-');
    write(dir, { 'package.json': '{}', [name]: 'export default {}' });
    expect(findConfig(dir, 'jest')).toMatchObject({ unavailable: expect.stringContaining(name) });
  });

  it('vitest: vitest.config before vite.config', () => {
    const dir = temp('dg-cfg-');
    write(dir, { 'vite.config.ts': '', 'vitest.config.ts': '' });
    expect(findConfig(dir, 'vitest')).toEqual({ file: path.join(dir, 'vitest.config.ts') });
    rmSync(path.join(dir, 'vitest.config.ts'));
    expect(findConfig(dir, 'vitest')).toEqual({ file: path.join(dir, 'vite.config.ts') });
    rmSync(path.join(dir, 'vite.config.ts'));
    expect(findConfig(dir, 'vitest')).toEqual({ file: null });
  });
});

describe('putting the runner\'s report beside the recorder\'s', () => {
  const test = (over: Partial<ReportedTest>): ReportedTest => ({ file: 'a.test.ts', fullName: 'Card renders', title: 'renders', status: 'passed', durationMs: 4, ...over });
  const record = (over: Partial<Recorded>): Recorded => ({ testPath: 'a.test.ts', name: 'Card renders', ran: [{ file: 'src/card.ts', line: 3, name: 'Card', count: 1 }], unmapped: 0, ...over });
  const none = () => [];

  it('matches a test by its file and whole name, whether names are joined with a space or with " > "', () => {
    expect(normalizeName('Card > renders  well')).toBe('Card renders well');
    const [result] = joinResults([test({ fullName: 'Card renders well' })], [record({ name: 'Card > renders well' })], none);
    expect(result).toMatchObject({ name: 'Card renders well', status: 'passed', testsApp: true, ran: [{ name: 'Card' }] });
  });

  it('reads the number from the title, and null when there is none', () => {
    const found = joinResults([test({ title: 'T007 renders', fullName: 'Card T007 renders' }), test({ title: 'renders' })], [], none);
    expect(found.map((result) => result.id)).toEqual(['T007', null]);
  });

  it('a test the recorder has nothing for is unavailable, never filled in, and says so', () => {
    const [result] = joinResults([test({})], [], none);
    expect(result).toMatchObject({ ran: 'unavailable', testsApp: null, ranNote: 'the recorder wrote nothing for this test' });
  });

  it('a test with functions it could not place keeps what it placed, and says the list may be incomplete', () => {
    const [result] = joinResults([test({})], [record({ unmapped: 2, problems: ['a.ts:3 maps to a.ts:9, which does not start a function', 'b.ts:1 has no source map', 'c.ts:1 x'] })], none);
    expect(result).toMatchObject({ ran: [{ name: 'Card' }], testsApp: true });
    expect(result.ranNote).toBe('2 functions could not be placed exactly, so the list may be incomplete: a.ts:3 maps to a.ts:9, which does not start a function; b.ts:1 has no source map');
  });

  it('when nothing was placed but something could not be, it is not known whether the test tests the app', () => {
    const [result] = joinResults([test({})], [record({ ran: [], unmapped: 1, problems: ['a.ts:3 x'] })], none);
    expect(result).toMatchObject({ ran: [], testsApp: null });
    expect(result.ranNote).toContain('1 function could not be placed exactly');
  });

  it('a test that ran none of the app\'s functions is not testing the app', () => {
    const [result] = joinResults([test({})], [record({ ran: [] })], none);
    expect(result).toMatchObject({ ran: [], testsApp: false });
  });

  it('two tests with the same name in one file are matched in the order they ran', () => {
    const found = joinResults([test({}), test({})], [record({ ran: [] }), record({})], none);
    expect(found.map((result) => result.testsApp)).toEqual([false, true]);
  });

  it('the same name in another file is another test', () => {
    const found = joinResults([test({ file: 'b.test.ts' })], [record({})], none);
    expect(found[0].ran).toBe('unavailable');
  });

  it('maps pending and todo to skipped, keeps the message, and lists what the file replaces', () => {
    const found = joinResults([test({ status: 'pending' }), test({ status: 'failed', message: 'expected 1' })], [], (file) => [`${file}-mock`]);
    expect(found.map((result) => result.status)).toEqual(['skipped', 'failed']);
    expect(found[1].message).toBe('expected 1');
    expect(found[0].replaced).toEqual(['a.test.ts-mock']);
  });
});

describe('what a test file replaces with stand-ins', () => {
  it('reads the literal relative paths of jest.mock and vi.mock, and finds the file they mean', () => {
    const dir = temp('dg-mock-');
    write(dir, {
      'src/service.ts': '', 'src/store/index.ts': '', 'src/util.js': '', 'node_modules/pkg/index.js': '',
      'src/__tests__/a.test.ts': `
        jest.mock('../service');
        vi.mock("../store", () => ({}));
        jest.doMock('../util');
        jest.mock('react-native');
        jest.mock('../missing');
        jest.mock(someVariable);
        jest.mock('../../node_modules/pkg/index.js');
      `,
    });
    expect(findReplaced(dir, 'src/__tests__/a.test.ts')).toEqual(['src/service.ts', 'src/store/index.ts', 'src/util.js']);
  });

  it('is empty for a file that mocks nothing, or that is not there', () => {
    const dir = temp('dg-mock-');
    write(dir, { 'a.test.ts': "it('x', () => {})" });
    expect(findReplaced(dir, 'a.test.ts')).toEqual([]);
    expect(findReplaced(dir, 'none.test.ts')).toEqual([]);
  });
});

describe('running a project\'s own Vitest tests', () => {
  const sha = (dir: string): string => {
    const hash = createHash('sha256');
    const walk = (folder: string, rel: string) => {
      for (const name of readdirSync(folder).sort()) {
        const abs = path.join(folder, name);
        if (name === 'node_modules') continue;
        if (statSync(abs).isDirectory()) walk(abs, `${rel}/${name}`);
        else hash.update(`${rel}/${name}\0${readFileSync(abs)}`);
      }
    };
    walk(dir, '');
    return hash.digest('hex');
  };

  /** Gives a project the repo's packages as if it had installed them, so the repo's Vitest is the project's own. */
  function install(dir: string) {
    const real = path.join(repoRoot, 'node_modules');
    mkdirSync(path.join(dir, 'node_modules'));
    for (const name of readdirSync(real)) if (statSync(path.join(real, name)).isDirectory()) linkTo(path.join(real, name), path.join(dir, 'node_modules', name));
  }

  /** A project with a package called pkg. */
  function project() {
    const dir = temp('dg-vt-');
    install(dir);
    write(dir, {
      'pkg/package.json': '{"type":"module"}',
      'pkg/vitest.config.ts': "export default { test: { include: ['test/**/*.test.ts'] } };\n",
      'pkg/src/lib.ts': 'export function go() {\n  return helper() + 1;\n}\nexport function helper() {\n  return 41;\n}\nexport function unused() {\n  return 0;\n}\n',
      'pkg/test/a.test.ts': `import { describe, expect, it } from 'vitest';
import { go } from '../src/lib';
describe('lib', () => {
  it('T001 goes', () => { expect(go()).toBe(42); });
  it('T002 fails on purpose', () => { expect(go()).toBe(0); });
  it.skip('T003 is skipped', () => {});
  it('has no number', () => { expect(go()).toBe(42); });
});
`,
      'pkg/test/standin.test.ts': `import { expect, it, vi } from 'vitest';
vi.mock('../src/lib', () => ({ go: () => 42 }));
import { go } from '../src/lib';
it('T004 only talks to a stand-in', () => { expect(go()).toBe(42); });
`,
    });
    return dir;
  }
  const hub = (dir: string) => createAdapterHub({ projectDir: dir });
  /** The project's own Test results adapter: a script that hands its settings to the kit's runner. */
  const adapt = (dir: string, settings: Record<string, unknown> = { runner: 'vitest', cwd: 'pkg' }) => {
    write(dir, {
      '.doppelganger/adapters/test-results.mjs': withKit('kit.runTests(kit.settings)'),
      '.doppelganger/adapters.json': JSON.stringify({ adapters: [{ type: 'test-results', entry: 'adapters/test-results.mjs', settings, contract: 'test-results@1', status: 'exact' }] }),
    });
    return hub(dir);
  };

  it('runs every test, says which of the app\'s functions each ran, and which are not testing the app', async () => {
    const dir = project();
    const adapters = adapt(dir);
    const before = sha(dir);
    const result = await adapters.run('test-results', ['--all']);
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(checkOutput('test-results', result.output)).toEqual({ ok: true });
    const by = (id: string | null, name?: string) => result.output.results.find((each) => each.id === id && (!name || each.name.includes(name)))!;

    expect(by('T001')).toMatchObject({ status: 'passed', file: 'pkg/test/a.test.ts', testsApp: true });
    // go() and helper() ran, once each, and unused() did not: the app's functions, by line.
    expect((by('T001').ran as { name: string; line: number; file: string }[]).map((fn) => `${fn.file}:${fn.line}`).sort()).toEqual(['pkg/src/lib.ts:1', 'pkg/src/lib.ts:4']);
    expect(by('T002')).toMatchObject({ status: 'failed', testsApp: true });
    expect(by('T002').message).toContain('expected 42 to be +0');
    expect(by('T003').status).toBe('skipped');
    expect(by(null, 'has no number')).toMatchObject({ status: 'passed', id: null, testsApp: true });

    // The test that only talks to a stand-in ran none of the app's functions, and says what it replaced.
    expect(by('T004')).toMatchObject({ status: 'passed', ran: [], testsApp: false, replaced: ['pkg/src/lib.ts'] });
    // Nothing about the project was changed, and Doppelgänger's working folder is gone.
    expect(sha(dir)).toBe(before);
    expect(existsSync(path.join(dir, 'pkg', '.doppelganger'))).toBe(false);
  }, 120_000);

  it('runs only the numbers asked for, and says so for a number it has no test for', async () => {
    const dir = project();
    const result = await adapt(dir).run('test-results', ['--tests', 'T001,T004,T099']);
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(result.output.results.map((each) => [each.id, each.status])).toEqual([['T001', 'passed'], ['T004', 'passed'], ['T099', 'skipped']]);
  }, 120_000);

  it('does not change a single file of the project', async () => {
    const dir = project();
    adapt(dir);
    const before = sha(dir);
    await hub(dir).run('test-results', ['--all']);
    expect(sha(dir)).toBe(before);
  }, 120_000);

  it('is unavailable, with why, when the runner is not installed', async () => {
    const dir = temp('dg-vt-');
    write(dir, { 'pkg/package.json': '{}' });
    const result = await adapt(dir, { runner: 'jest', cwd: 'pkg' }).run('test-results', ['--all']);
    expect(result).toMatchObject({ status: 'unavailable', reason: 'jest is not installed for pkg: install the project first' });
  }, 30_000);

  it('is unavailable when the folder is outside the project, or the config is a kind it can not extend', async () => {
    const dir = temp('dg-vt-');
    write(dir, { 'pkg/package.json': '{}', 'ts/package.json': '{}', 'ts/jest.config.ts': 'export default {}' });
    expect(await adapt(dir, { runner: 'vitest', cwd: '../elsewhere' }).run('test-results', ['--all'])).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('not a folder inside the project') });
    const out = temp('dg-vt-');
    linkTo(out, path.join(dir, 'link'));
    expect(await adapt(dir, { runner: 'vitest', cwd: 'link' }).run('test-results', ['--all'])).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('not a folder inside the project') });
  }, 30_000);

  it('refuses settings that name no runner or no folder', async () => {
    const dir = temp('dg-vt-');
    write(dir, { 'pkg/package.json': '{}' });
    expect(await adapt(dir, { runner: 'mocha', cwd: 'pkg' }).run('test-results', ['--all'])).toMatchObject({ status: 'failed', message: expect.stringContaining('settings.runner must be "jest" or "vitest"') });
    expect(await adapt(dir, { runner: 'vitest' }).run('test-results', ['--all'])).toMatchObject({ status: 'failed', message: expect.stringContaining('settings.cwd must be the folder the tests run in') });
  }, 30_000);

  it('runs the tests of several packages and names every file from the project', async () => {
    const dir = temp('dg-vt-');
    install(dir);
    for (const pkg of ['a', 'b']) {
      write(dir, {
        [`packages/${pkg}/package.json`]: '{"type":"module"}',
        [`packages/${pkg}/src/lib.ts`]: `export function ${pkg}Go() {\n  return 1;\n}\n`,
        [`packages/${pkg}/test/${pkg}.test.ts`]: `import { expect, it } from 'vitest';\nimport { ${pkg}Go } from '../src/lib';\nit('${pkg === 'a' ? 'T001' : 'T002'} ${pkg} goes', () => { expect(${pkg}Go()).toBe(1); });\n`,
      });
    }
    const adapters = adapt(dir, { runner: 'vitest', cwds: ['packages/a', 'packages/b'] });

    const all = await adapters.run('test-results', ['--all']);
    if (all.status !== 'ok') throw new Error(JSON.stringify(all));
    expect(all.output.results.map((each) => [each.id, each.file, each.status])).toEqual([['T001', 'packages/a/test/a.test.ts', 'passed'], ['T002', 'packages/b/test/b.test.ts', 'passed']]);
    expect((all.output.results[1].ran as { file: string }[]).map((fn) => fn.file)).toEqual(['packages/b/src/lib.ts']);

    const one = await adapters.run('test-results', ['--tests', 'T002']);
    if (one.status !== 'ok') throw new Error(JSON.stringify(one));
    expect(one.output.results.map((each) => each.id)).toEqual(['T002']);
    expect(existsSync(path.join(dir, 'packages', 'a', '.doppelganger'))).toBe(false);
    expect(existsSync(path.join(dir, 'packages', 'b', '.doppelganger'))).toBe(false);
  }, 180_000);

  it('is unavailable when any one of the folders can not be run, and says which', async () => {
    const dir = temp('dg-vt-');
    write(dir, { 'a/package.json': '{}', 'b/package.json': '{}' });
    expect(await adapt(dir, { runner: 'vitest', cwds: ['a', 'b'] }).run('test-results', ['--all'])).toMatchObject({ status: 'unavailable', reason: 'a: vitest is not installed for a: install the project first' });
  }, 30_000);

  it('refuses arguments that are not --all or test numbers', async () => {
    const dir = project();
    const result = await adapt(dir).run('test-results', ['-t', 'T001; touch pwned']);
    expect(result).toMatchObject({ status: 'failed', message: expect.stringContaining('Give --all, or --tests T001,T002') });
    expect(existsSync(path.join(dir, 'pwned'))).toBe(false);
  }, 30_000);
});
