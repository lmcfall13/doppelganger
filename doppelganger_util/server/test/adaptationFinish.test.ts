import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { TestRunResult } from '@doppelganger/adapters';
import { createImportGuard, logChange } from '../src/adaptation';
import { FinishError, finish, importRunning, readFinished, whyNotFinished } from '../src/adaptationFinish';
import { decidePlan, proposePlan } from '../src/adaptationPlan';
import { saveRun, summarizeRun } from '../src/adaptationResults';
import { approvedHandoff, importHandoff } from '../src/handoff';
import { importProject } from '../src/importProject';
import { makeRepo } from './helpers/repo';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

async function imported() {
  const repo = makeRepo({ 'README.md': 'x', 'server/src/a.ts': 'x\n', 'server/test/a.test.ts': 'it("a", () => {});\n' });
  const root = mkdtempSync(path.join(tmpdir(), 'dg-finish-'));
  cleanup.push(root, path.dirname(repo.dir));
  const { dir } = await importProject({ url: repo.dir, projectsDir: path.join(root, 'projects'), taken: new Set(), allowLocal: true });
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  };
  const approve = () => {
    proposePlan(dir, [{ summary: 'x', details: [] }]);
    decidePlan(dir, 'approved');
  };
  return { dir, write, approve };
}
const status = (fn: () => unknown): number | undefined => {
  try {
    fn();
  } catch (error) {
    return error instanceof FinishError ? error.status : -1;
  }
};
const ran = (): TestRunResult => ({ id: null, name: 'a', file: 'server/test/a.test.ts', status: 'passed', durationMs: 1, ran: [], testsApp: true });

describe('when the agent may say it is done', () => {
  it('not before the plan is approved', async () => {
    const { dir } = await imported();
    expect(whyNotFinished(dir, 0)).toContain('not been approved');
  });

  it('once approved, a project with no tests and nothing changed outside adapters is done', async () => {
    const { dir, write, approve } = await imported();
    approve();
    write('.doppelganger/adapters/routes.mjs', 'x');
    expect(whyNotFinished(dir, 0)).toBeNull();
    expect(whyNotFinished(dir, null)).toBeNull();
  });

  it('not while a file of the app itself has changed', async () => {
    const { dir, write, approve } = await imported();
    approve();
    write('server/src/a.ts', 'unwrapped\n');
    expect(whyNotFinished(dir, 0)).toContain('Files of the app itself changed');
    expect(whyNotFinished(dir, 0)).toContain('server/src/a.ts');
  });

  it('not while a changed test file is not in the log, nor a logged file that did not change', async () => {
    const { dir, write, approve } = await imported();
    approve();
    write('server/test/a.test.ts', 'it("T001 a", () => {});\n');
    expect(whyNotFinished(dir, 0)).toContain('not in the log');
    logChange(dir, { adapter: 'tests', files: ['server/test/a.test.ts', 'server/test/b.test.ts'], reason: 'number it' });
    expect(whyNotFinished(dir, 0)).toContain('did not change');
  });

  it('a project with tests must have run them again', async () => {
    const { dir, write, approve } = await imported();
    approve();
    write('server/test/a.test.ts', 'it("T001 a", () => {});\n');
    logChange(dir, { adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number it' });
    expect(whyNotFinished(dir, 1)).toContain('check_tests');
    saveRun(dir, 'after', summarizeRun([ran()]));
    expect(whyNotFinished(dir, 1)).toBeNull();
  });
});

describe('finishing', () => {
  it('records what the agent said, with the time, and it can be read back', async () => {
    const { dir, approve } = await imported();
    approve();
    const done = finish(dir, '  Read the routes and the schema.  ', 0, () => new Date('2026-11-28T10:00:00Z'));
    expect(done).toEqual({ at: '2026-11-28T10:00:00.000Z', summary: 'Read the routes and the schema.' });
    expect(readFinished(dir)).toEqual(done);
  });

  it('says nothing is finished before it is', async () => {
    const { dir } = await imported();
    expect(readFinished(dir)).toBeNull();
  });

  it('refuses a summary that is empty, not a string, or very long, and anything while the work does not hold up', async () => {
    const { dir, approve } = await imported();
    approve();
    for (const summary of ['', '   ', 5, null, 'x'.repeat(4001)]) expect(status(() => finish(dir, summary, 0))).toBe(400);
    const early = await imported();
    expect(status(() => finish(early.dir, 'done', 0))).toBe(409);
    expect(readFinished(early.dir)).toBeNull();
  });
});

describe('while an import is running', () => {
  it('runs from the import until the agent has finished, and not after', async () => {
    const { dir, write, approve } = await imported();
    expect(importRunning(dir)).toBe(true);
    approve();
    write('.doppelganger/adapters/routes.mjs', 'x');
    expect(importRunning(dir)).toBe(true);
    // Trying to finish and being refused does not end it.
    expect(status(() => finish(dir, '', 0))).toBe(400);
    expect(importRunning(dir)).toBe(true);
    finish(dir, 'Read the routes.', 0);
    expect(importRunning(dir)).toBe(false);
  });

  it('is never running for a project that was not imported', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-plain-'));
    cleanup.push(dir);
    expect(importRunning(dir)).toBe(false);
    // Not even one with a plan in it: only the import record starts one.
    mkdirSync(path.join(dir, '.doppelganger'));
    writeFileSync(path.join(dir, '.doppelganger', 'plan.json'), '{}');
    expect(importRunning(dir)).toBe(false);
  });

  it('is when the limits on what an agent may write hold: after it, the project is worked on like any other', async () => {
    const { dir, approve } = await imported();
    approve();
    // As the server gives it to each of the three agents.
    const guard = createImportGuard(dir);
    const mayEdit = (file: string) => (importRunning(dir) ? guard(file) : null);
    expect(mayEdit('server/src/a.ts')).toContain('is part of the app');
    expect(mayEdit('.doppelganger/finished.json')).toContain('written only by Doppelgänger');
    expect(mayEdit('.doppelganger/adapters/routes.mjs')).toBeNull();
    finish(dir, 'Read the routes.', 0);
    expect(mayEdit('server/src/a.ts')).toBeNull();
  });
});

describe('what the page tells the agent, so the person types nothing', () => {
  it('the first message, after an import, names the project, the skill and the wait for approval', () => {
    const text = importHandoff('TripN');
    expect(text).toContain('TripN');
    expect(text).toContain('adapt skill');
    expect(text).toContain('propose_adaptation');
    expect(text).toMatch(/cannot change anything until I approve/);
  });

  it('the message after Approve gives every step in order, by the tool each uses', () => {
    const text = approvedHandoff();
    const tools = ['install_project', 'check_tests', 'run_adapter', 'log_change', 'adaptation_status', 'finish_adaptation'];
    for (const tool of tools) expect(text, tool).toContain(tool);
    // In the order the work has to go: install before the before-tests, those before any change, and finish last.
    expect(text.indexOf('install_project')).toBeLessThan(text.indexOf('"before"'));
    expect(text.indexOf('"before"')).toBeLessThan(text.indexOf('"after"'));
    expect(text.indexOf('"after"')).toBeLessThan(text.indexOf('finish_adaptation'));
    expect(text).toContain('without asking me again');
  });
});
