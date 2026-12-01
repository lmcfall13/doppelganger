import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runInstall } from '../src/adaptationInstall';
import { decidePlan, isApproved, PlanError, proposePlan, readPlan } from '../src/adaptationPlan';
import { importProject } from '../src/importProject';
import { linkFolder } from './helpers/links';
import { makeRepo } from './helpers/repo';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

async function imported() {
  const repo = makeRepo({ 'README.md': 'x', 'server/package.json': '{}' });
  const root = mkdtempSync(path.join(tmpdir(), 'dg-plan-'));
  cleanup.push(root, path.dirname(repo.dir));
  return (await importProject({ url: repo.dir, projectsDir: path.join(root, 'projects'), taken: new Set(), allowLocal: true })).dir;
}

const status = (fn: () => unknown): number | undefined => {
  try {
    fn();
  } catch (error) {
    return error instanceof PlanError ? error.status : -1;
  }
};
const LINES = [
  { summary: 'Write a database adapter for Supabase', details: ['schema: unavailable, the project defines no tables', 'rows: needs SUPABASE_URL and SUPABASE_KEY'] },
  { summary: 'Number the 43 server tests T001 to T043', details: ['server/src/__tests__/todo.test.ts'] },
];

describe('the plan', () => {
  it('is proposed as a few lines with details, and is open until decided', async () => {
    const dir = await imported();
    expect(readPlan(dir)).toBeNull();
    const plan = proposePlan(dir, LINES, () => new Date('2026-11-27T12:00:00Z'));
    expect(plan).toEqual({ status: 'open', lines: LINES, proposedAt: '2026-11-27T12:00:00.000Z' });
    expect(readPlan(dir)).toEqual(plan);
    expect(isApproved(dir)).toBe(false);
  });

  it('a new proposal replaces one that is still open', async () => {
    const dir = await imported();
    proposePlan(dir, LINES);
    proposePlan(dir, [{ summary: 'Only the Run adapter', details: [] }]);
    expect(readPlan(dir)?.lines).toEqual([{ summary: 'Only the Run adapter', details: [] }]);
  });

  it('one Approve, once; then it can not be proposed again or decided again', async () => {
    const dir = await imported();
    proposePlan(dir, LINES);
    const approved = decidePlan(dir, 'approved', () => new Date('2026-11-27T12:05:00Z'));
    expect(approved).toMatchObject({ status: 'approved', decidedAt: '2026-11-27T12:05:00.000Z' });
    expect(isApproved(dir)).toBe(true);
    expect(status(() => proposePlan(dir, LINES))).toBe(409);
    expect(status(() => decidePlan(dir, 'cancelled'))).toBe(409);
  });

  it('a cancelled plan is not approved, and a new one can be proposed', async () => {
    const dir = await imported();
    proposePlan(dir, LINES);
    decidePlan(dir, 'cancelled');
    expect(isApproved(dir)).toBe(false);
    expect(proposePlan(dir, LINES).status).toBe('open');
  });

  it('refuses a plan that is not a few plain lines', async () => {
    const dir = await imported();
    expect(status(() => proposePlan(dir, []))).toBe(400);
    expect(status(() => proposePlan(dir, 'do everything'))).toBe(400);
    expect(status(() => proposePlan(dir, Array.from({ length: 13 }, () => ({ summary: 'x', details: [] }))))).toBe(400);
    expect(status(() => proposePlan(dir, [{ summary: '  ', details: [] }]))).toBe(400);
    expect(status(() => proposePlan(dir, [{ summary: 'x'.repeat(401), details: [] }]))).toBe(400);
    expect(status(() => proposePlan(dir, [{ summary: 'x', details: 'a, b' }]))).toBe(400);
    expect(status(() => proposePlan(dir, [{ summary: 'x', details: Array(201).fill('a') }]))).toBe(400);
    expect(status(() => proposePlan(dir, [null]))).toBe(400);
    expect(readPlan(dir)).toBeNull();
  });

  it('says what to do when there is nothing to decide, and for a project that was not imported', async () => {
    const dir = await imported();
    expect(status(() => decidePlan(dir, 'approved'))).toBe(404);
    const plain = mkdtempSync(path.join(tmpdir(), 'dg-plain-'));
    cleanup.push(plain);
    expect(status(() => proposePlan(plain, LINES))).toBe(409);
    expect(status(() => decidePlan(plain, 'approved'))).toBe(409);
  });
});

describe('installing', () => {
  const node = process.execPath;
  const step = (cwd: string, code: string) => ({ cwd, argv: [node, '-e', code] });

  it('runs each step in its folder, in order, and records the result', async () => {
    const dir = await imported();
    const result = await runInstall(dir, [step('.', "require('fs').writeFileSync('one', '1')"), step('server', "require('fs').writeFileSync('two', process.cwd())")]);
    expect(result.ok).toBe(true);
    expect(result.steps.map((each) => each.exitCode)).toEqual([0, 0]);
    expect(readFileSync(path.join(dir, 'one'), 'utf8')).toBe('1');
    expect(readFileSync(path.join(dir, 'server', 'two'), 'utf8')).toContain(path.join('server'));
    expect(JSON.parse(readFileSync(path.join(dir, '.doppelganger', 'install.json'), 'utf8')).ok).toBe(true);
  });

  it('starts a step written as node or npm with this Node and its npm, wherever PATH leads', async () => {
    const dir = await imported();
    // With nothing on PATH, a step can only start if `node` and `npm` are not looked up there.
    const before = process.env.PATH;
    const nowhere = mkdtempSync(path.join(tmpdir(), 'dg-no-path-'));
    cleanup.push(nowhere);
    process.env.PATH = nowhere;
    try {
      const result = await runInstall(dir, [{ cwd: '.', argv: ['node', '-e', "require('fs').writeFileSync('which', process.execPath)"] }, { cwd: '.', argv: ['npm', '--version'] }]);
      expect(result.stopped).toBeUndefined();
      expect(result.steps.map((each) => each.exitCode)).toEqual([0, 0]);
      expect(readFileSync(path.join(dir, 'which'), 'utf8')).toBe(process.execPath);
      expect(result.steps[1].tail).toMatch(/^\d+\.\d+\.\d+/);
      // The record keeps each step as the Run adapter wrote it.
      expect(result.steps.map((each) => each.argv[0])).toEqual(['node', 'npm']);
    } finally {
      process.env.PATH = before;
    }
  }, 60_000);

  it('stops at the first step that fails, and keeps what it printed', async () => {
    const dir = await imported();
    const result = await runInstall(dir, [step('.', "console.error('ERESOLVE could not resolve'); process.exit(1)"), step('.', "require('fs').writeFileSync('never', '')")]);
    expect(result.ok).toBe(false);
    expect(result.steps).toHaveLength(1);
    expect(result.stopped).toContain('exited with code 1');
    expect(result.steps[0].tail).toContain('ERESOLVE');
    expect(() => readFileSync(path.join(dir, 'never'))).toThrow();
  });

  it('refuses a folder outside the project, by .. or by a link', async () => {
    const dir = await imported();
    const outside = mkdtempSync(path.join(tmpdir(), 'dg-out-'));
    cleanup.push(outside);
    linkFolder(outside, path.join(dir, 'link'));
    mkdirSync(path.join(dir, 'real'));
    for (const cwd of ['..', '../elsewhere', 'link', 'missing']) {
      const result = await runInstall(dir, [step(cwd, "require('fs').writeFileSync('pwned', '')")]);
      expect(result).toMatchObject({ ok: false, steps: [] });
      expect(result.stopped).toContain('not a folder inside the project');
    }
    expect(() => readFileSync(path.join(outside, 'pwned'))).toThrow();
  });

  it('does not use a shell, and does not pass Doppelgänger\'s keys on', async () => {
    const dir = await imported();
    process.env.DG_TEST_SECRET = 'must-not-leak';
    try {
      const result = await runInstall(dir, [{ cwd: '.', argv: [node, '-e', "require('fs').writeFileSync('env', JSON.stringify([process.env.DG_TEST_SECRET ?? null, process.env.CI, process.argv[1]]))", '; touch injected'] }], { env: { NPM_TOKEN: 'given' } });
      expect(result.ok).toBe(true);
      expect(JSON.parse(readFileSync(path.join(dir, 'env'), 'utf8'))).toEqual([null, '1', '; touch injected']);
      expect(() => readFileSync(path.join(dir, 'injected'))).toThrow();
    } finally {
      delete process.env.DG_TEST_SECRET;
    }
  });

  it('stops a step that takes too long', async () => {
    const dir = await imported();
    const result = await runInstall(dir, [step('.', 'setTimeout(() => {}, 60000)')], { timeoutMs: 300 });
    expect(result).toMatchObject({ ok: false });
    expect(result.steps[0].timedOut).toBe(true);
  });

  it('says so when a command does not exist', async () => {
    const dir = await imported();
    const result = await runInstall(dir, [{ cwd: '.', argv: ['definitely-not-a-command-xyz'] }]);
    expect(result.ok).toBe(false);
    expect(result.steps[0].tail).toContain('could not start');
  });

  it('refuses a very long list of steps', async () => {
    const dir = await imported();
    const result = await runInstall(dir, Array.from({ length: 21 }, () => step('.', '')));
    expect(result).toMatchObject({ ok: false, steps: [] });
  });
});
