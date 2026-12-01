import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AdaptationError, checkAdaptation, createImportGuard, isTestFile, logChange, readLog } from '../src/adaptation';
import { decidePlan, proposePlan } from '../src/adaptationPlan';
import { importProject } from '../src/importProject';
import { makeRepo } from './helpers/repo';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

/** An imported project, as the importer leaves it. */
async function imported() {
  const repo = makeRepo({
    'README.md': '# app',
    'client/App.tsx': 'export default 1;\n',
    'server/src/server.ts': 'export const a = 1;\n',
    'server/src/__tests__/todo.test.ts': 'it("adds", () => {});\n',
    'server/src/__tests__/health.test.ts': 'it("pings", () => {});\n',
  });
  const root = mkdtempSync(path.join(tmpdir(), 'dg-adapt-'));
  cleanup.push(root, path.dirname(repo.dir));
  const { dir } = await importProject({ url: repo.dir, projectsDir: path.join(root, 'projects'), taken: new Set(), allowLocal: true });
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  };
  return { dir, write };
}

const code = (fn: () => unknown): number | undefined => {
  try {
    fn();
  } catch (error) {
    return error instanceof AdaptationError ? error.status : -1;
  }
};

describe('isTestFile', () => {
  it.each(['server/src/__tests__/a.ts', 'server/test/a.ts', 'mobile/tests/x/y.tsx', 'a/b.test.ts', 'a/b.spec.tsx', 'x/__mocks__/m.ts'])('%s is', (file) => expect(isTestFile(file)).toBe(true));
  it.each(['server/src/server.ts', 'client/App.tsx', 'README.md', 'src/latest/a.ts', 'src/contest.ts'])('%s is not', (file) => expect(isTestFile(file)).toBe(false));
});

describe('log_change', () => {
  it('writes entries, numbered, with the files as the project sees them', async () => {
    const { dir } = await imported();
    const now = () => new Date('2026-11-27T11:00:00Z');
    const one = logChange(dir, { adapter: 'tests', files: ['server/src/__tests__/todo.test.ts', './server/src/__tests__/todo.test.ts'], reason: ' number the tests ' }, now);
    expect(one).toEqual({ id: 1, at: '2026-11-27T11:00:00.000Z', adapter: 'tests', files: ['server/src/__tests__/todo.test.ts'], reason: 'number the tests' });
    logChange(dir, { adapter: 'routes', files: ['.doppelganger/adapters/routes.mjs'], reason: 'read the routes' }, now);
    expect(readLog(dir).map((change) => change.id)).toEqual([1, 2]);
    expect(JSON.parse(readFileSync(path.join(dir, '.doppelganger/adaptation-log.json'), 'utf8')).changes).toHaveLength(2);
  });

  it.each([
    [{ adapter: 'telepathy', files: ['a'], reason: 'x' }, 400],
    [{ adapter: 'tests', files: ['a'], reason: '  ' }, 400],
    [{ adapter: 'tests', files: [], reason: 'x' }, 400],
    [{ adapter: 'tests', files: 'a', reason: 'x' }, 400],
    [{ adapter: 'tests', files: ['../outside.ts'], reason: 'x' }, 400],
    [{ adapter: 'tests', files: ['/etc/passwd'], reason: 'x' }, 400],
    [{ adapter: 'tests', files: [''], reason: 'x' }, 400],
  ])('refuses %j', async (input, status) => {
    const { dir } = await imported();
    expect(code(() => logChange(dir, input))).toBe(status);
    expect(readLog(dir)).toEqual([]);
  });

  it('refuses for a project that was not imported', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-plain-'));
    cleanup.push(dir);
    expect(code(() => logChange(dir, { adapter: 'tests', files: ['a'], reason: 'x' }))).toBe(409);
    expect(code(() => checkAdaptation(dir))).toBe(409);
  });
});

describe('checking the log against the files', () => {
  it('is fine when nothing changed', async () => {
    const { dir } = await imported();
    expect(checkAdaptation(dir)).toEqual({ ok: true, changed: [], unlogged: [], loggedButUnchanged: [], outsideTests: [] });
  });

  it('is fine for adapters, which live in .doppelganger/ and are not part of the app', async () => {
    const { dir, write } = await imported();
    write('.doppelganger/adapters/routes.mjs', 'x');
    write('.doppelganger/adapters.json', '{}');
    expect(checkAdaptation(dir).ok).toBe(true);
  });

  it('is fine when a test file was changed and logged', async () => {
    const { dir, write } = await imported();
    write('server/src/__tests__/todo.test.ts', 'it("T001 adds", () => {});\n');
    logChange(dir, { adapter: 'tests', files: ['server/src/__tests__/todo.test.ts'], reason: 'number it' });
    expect(checkAdaptation(dir)).toEqual({ ok: true, changed: ['server/src/__tests__/todo.test.ts'], unlogged: [], loggedButUnchanged: [], outsideTests: [] });
  });

  it('reports a changed test that was not logged', async () => {
    const { dir, write } = await imported();
    write('server/src/__tests__/todo.test.ts', 'it("T001 adds", () => {});\n');
    expect(checkAdaptation(dir)).toMatchObject({ ok: false, unlogged: ['server/src/__tests__/todo.test.ts'], outsideTests: [] });
  });

  it('reports a file that was logged but not changed', async () => {
    const { dir } = await imported();
    logChange(dir, { adapter: 'tests', files: ['server/src/__tests__/health.test.ts'], reason: 'number it' });
    expect(checkAdaptation(dir)).toMatchObject({ ok: false, loggedButUnchanged: ['server/src/__tests__/health.test.ts'] });
  });

  it('reports a change to the app\'s own code, even when it was logged', async () => {
    const { dir, write } = await imported();
    write('server/src/server.ts', 'export const a = unwrapped(1);\n');
    logChange(dir, { adapter: 'routes', files: ['server/src/server.ts'], reason: 'unwrap asyncHandler' });
    expect(checkAdaptation(dir)).toMatchObject({ ok: false, unlogged: [], outsideTests: ['server/src/server.ts'] });
  });

  it('notices an added file and a removed one', async () => {
    const { dir, write } = await imported();
    write('server/src/new.ts', 'x');
    rmSync(path.join(dir, 'README.md'));
    const check = checkAdaptation(dir);
    expect(check.changed).toEqual(['README.md', 'server/src/new.ts']);
    expect(check.outsideTests).toEqual(['README.md', 'server/src/new.ts']);
  });

  it('ignores installed packages', async () => {
    const { dir, write } = await imported();
    write('server/node_modules/express/index.js', 'x');
    expect(checkAdaptation(dir).ok).toBe(true);
  });
});

describe('what the agent may write in an imported project', () => {
  it('nothing at all until the plan is approved', async () => {
    const { dir } = await imported();
    const waiting = createImportGuard(dir, () => false);
    expect(waiting('.doppelganger/adapters/routes.mjs')).toContain('propose_adaptation');
    expect(waiting('server/src/__tests__/todo.test.ts')).toContain('wait for the person to approve');
    const real = createImportGuard(dir);
    expect(real('.doppelganger/adapters/routes.mjs')).toContain('propose_adaptation');
    proposePlan(dir, [{ summary: 'x', details: [] }]);
    decidePlan(dir, 'approved');
    expect(real('.doppelganger/adapters/routes.mjs')).toBeNull();
  });

  it('adapters and their manifest, and test files', async () => {
    const { dir } = await imported();
    const guard = createImportGuard(dir, () => true);
    expect(guard('.doppelganger/adapters/routes.mjs')).toBeNull();
    expect(guard(path.join(dir, '.doppelganger/adapters.json'))).toBeNull();
    expect(guard('.doppelganger/adapters/package.json')).toBeNull();
    expect(guard('server/src/__tests__/todo.test.ts')).toBeNull();
    expect(guard('server/test/spec.ts')).toBeNull();
    expect(guard(path.join(dir, 'client/src/__tests__/new.test.tsx'))).toBeNull();
  });

  it('not the app\'s own files', async () => {
    const { dir } = await imported();
    const guard = createImportGuard(dir, () => true);
    expect(guard('server/src/server.ts')).toContain('is part of the app');
    expect(guard(path.join(dir, 'client/App.tsx'))).toContain('is part of the app');
    expect(guard('package.json')).toContain('is part of the app');
    expect(guard('.gitignore')).toContain('is part of the app');
  });

  it('not the records Doppelgänger writes: the log, import, plan, install, test runs and finish', async () => {
    const { dir } = await imported();
    const guard = createImportGuard(dir, () => true);
    expect(guard('.doppelganger/adaptation-log.json')).toContain('log_change');
    for (const name of ['import.json', 'plan.json', 'install.json', 'finished.json', 'graph.json', 'tests-after.json', 'env'])
      expect(guard(`.doppelganger/${name}`), name).toContain('a record Doppelgänger writes');
  });

  it('only while the import runs: once it is finished the app can be changed', async () => {
    const { dir } = await imported();
    const guard = createImportGuard(dir, () => true);
    expect(guard('server/src/server.ts')).toContain('is part of the app');
    writeFileSync(path.join(dir, '.doppelganger', 'finished.json'), '{}');
    expect(guard('server/src/server.ts')).toBeNull();
    expect(guard('mobile/App.tsx')).toBeNull();
  });

  it('nothing outside the project', async () => {
    const { dir } = await imported();
    const guard = createImportGuard(dir, () => true);
    expect(guard('../other/test/a.test.ts')).toContain('outside the project');
    expect(guard('/etc/test/a.test.ts')).toContain('outside the project');
    expect(guard('.doppelganger/../../x/test/a.test.ts')).toContain('outside the project');
  });

  it('not through a link that leads out of the project', async () => {
    const { dir } = await imported();
    const outside = mkdtempSync(path.join(tmpdir(), 'dg-out-'));
    cleanup.push(outside);
    mkdirSync(path.join(outside, 'test'));
    symlinkSync(outside, path.join(dir, '.doppelganger', 'escape'));
    symlinkSync(path.join(outside, 'test'), path.join(dir, 'server', 'test'));
    const guard = createImportGuard(dir, () => true);
    expect(guard('.doppelganger/escape/new.mjs')).toContain('outside the project');
    expect(guard('server/test/new.test.ts')).toContain('outside the project');
  });

  it('a file that does not exist yet is judged by where it would be', async () => {
    const { dir } = await imported();
    const guard = createImportGuard(dir, () => true);
    expect(guard('server/src/__tests__/deep/er/new.test.ts')).toBeNull();
    expect(guard('server/src/deep/er/new.ts')).toContain('is part of the app');
  });
});
