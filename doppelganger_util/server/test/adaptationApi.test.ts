import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AdapterResult } from '@doppelganger/adapters';
import { createApi } from '../src/api';
import { adaptationRoutes } from '../src/api/adaptation';
import { createProjects } from '../src/projects';
import { openDatabase } from '../src/store/db';
import './helpers/keys';
import { makeRepo } from './helpers/repo';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

async function start() {
  const root = mkdtempSync(path.join(tmpdir(), 'dg-import-api-'));
  const projectsDir = path.join(root, 'projects');
  const repo = makeRepo({ 'README.md': 'x', 'client/App.tsx': 'x\n', 'server/test/a.test.ts': 'it("a", () => {});\n' }, 'Trip App');
  cleanup.push(() => rmSync(root, { recursive: true, force: true }), () => rmSync(path.dirname(repo.dir), { recursive: true, force: true }));
  const db = openDatabase(':memory:');
  const projects = createProjects({ repoRoot: root, projectsDir, templateDir: path.join(root, 'none'), db, install: async () => undefined });
  let open = '';
  let runResult: AdapterResult = { status: 'missing', type: 'run', reason: 'This project lists no run adapter' };
  let testQueue: AdapterResult[] = [{ status: 'missing', type: 'test-results', reason: 'This project lists no test-results adapter' }];
  let testRuns = 0;
  let testCount = 0;
  let finishedCalls = 0;
  let keysChanged = 0;
  let onFinishedFails = false;
  const handle = createApi({
    features: {} as never,
    tests: { list: () => ({ tests: [], unnumbered: [], duplicates: [], unstructured: [] }), run: async () => [] },
    database: () => ({ file: 'x', missing: true, tables: [] }),
    routes: [adaptationRoutes({ projects, projectsDir, projectDir: () => path.join(projectsDir, open), allowLocal: true, runAdapter: async () => runResult, runTests: async () => {
      testRuns++;
      // Each run takes the next result; the last one is repeated.
      return testQueue.length > 1 ? testQueue.shift()! : testQueue[0];
    }, facts: () => ({ routes: 3, tests: testCount, statuses: [{ type: 'routes', status: 'ok' }], needs: [{ name: 'MONGO_URI', why: 'the server cannot start without it' }, { name: 'JWT_SECRET', why: 'logging in' }] }),
      onKeysChanged: async () => void keysChanged++,
      onFinished: async () => {
        finishedCalls++;
        if (onFinishedFails) throw new Error('could not start');
      },
    })],
  });
  const server = createServer((req, res) => {
    if (!handle(req, res, new URL(req.url ?? '/', 'http://localhost').pathname)) res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanup.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (url: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { base, post, repo, projects, projectsDir, use: (slug: string) => void (open = slug), runWith: (result: AdapterResult) => void (runResult = result), testsWith: (...results: AdapterResult[]) => void ((testQueue = results), (testRuns = 0)), testRuns: () => testRuns, hasTests: (n: number) => void (testCount = n), finishedCalls: () => finishedCalls, failOnFinished: () => void (onFinishedFails = true), keysChanged: () => keysChanged };
}

describe('POST /api/import', () => {
  it('brings the project in, gives it a row, and lists it, though it has no phone app laid out like ours', async () => {
    const { post, repo, projects, projectsDir } = await start();
    const res = await post('/api/import', { url: repo.dir });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { project: { slug: string; name: string; root: string }; commit: string };
    expect(body.project).toMatchObject({ slug: 'imported-trip-app', name: 'Trip App', root: 'projects/imported-trip-app' });
    expect(body.commit).toBe(repo.commit);
    expect(projects.list().map((project) => project.slug)).toEqual(['imported-trip-app']);
    expect(path.join(projectsDir, 'imported-trip-app')).toBeTruthy();
  });

  it('a second import of the same project gets its own folder', async () => {
    const { post, repo } = await start();
    await post('/api/import', { url: repo.dir });
    const second = (await (await post('/api/import', { url: repo.dir })).json()) as { project: { slug: string } };
    expect(second.project.slug).toBe('imported-trip-app-2');
  });

  it('refuses an address that is not a GitHub repository, and a request from another website', async () => {
    const { post } = await start();
    expect((await post('/api/import', { url: 'https://example.com/a/b' })).status).toBe(400);
    expect((await post('/api/import', {})).status).toBe(400);
    expect((await post('/api/import', { url: 'https://github.com/a/b' }, { origin: 'https://evil.example' })).status).toBe(403);
  });
});

describe('the adaptation log', () => {
  it('logs a change and says whether the log matches the files', async () => {
    const { base, post, repo, projectsDir, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    const log = await post('/api/adaptation/log', { adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number the tests' });
    expect(log.status).toBe(201);
    expect(await log.json()).toMatchObject({ id: 1, adapter: 'tests', files: ['server/test/a.test.ts'] });

    let status = (await (await fetch(`${base}/api/adaptation`)).json()) as { changes: unknown[]; check: { ok: boolean; loggedButUnchanged: string[] } };
    expect(status.changes).toHaveLength(1);
    expect(status.check).toMatchObject({ ok: false, loggedButUnchanged: ['server/test/a.test.ts'] });

    writeFileSync(path.join(projectsDir, 'imported-trip-app', 'server', 'test', 'a.test.ts'), 'it("T001 a", () => {});\n');
    status = (await (await fetch(`${base}/api/adaptation`)).json()) as typeof status;
    expect(status.check.ok).toBe(true);
  });

  it('refuses a bad entry, and a project that was not imported', async () => {
    const { base, post, repo, projectsDir, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect((await post('/api/adaptation/log', { adapter: 'tests', files: ['../x'], reason: 'x' })).status).toBe(400);
    mkdirSync(path.join(projectsDir, 'plain'), { recursive: true });
    use('plain');
    expect((await post('/api/adaptation/log', { adapter: 'tests', files: ['a'], reason: 'x' })).status).toBe(409);
    // Asking about a project that was not imported is an answer, not an error: most projects are not.
    const asked = await fetch(`${base}/api/adaptation`);
    expect(asked.status).toBe(200);
    expect(await asked.json()).toEqual({ imported: false });
    expect(await (await fetch(`${base}/api/adaptation/accuracy`)).json()).toEqual({ imported: false });
  });
});

describe('the plan and the install', () => {
  const lines = [{ summary: 'Write a Run adapter', details: ['install with npm ci'] }];

  it('is proposed, shown with the log, approved once, and only then is anything installed', async () => {
    const { base, post, repo, projectsDir, use, runWith } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect(((await (await fetch(`${base}/api/adaptation`)).json()) as { install: unknown }).install).toBeNull();
    expect(((await (await fetch(`${base}/api/adaptation/plan`)).json()) as { plan: unknown }).plan).toBeNull();
    expect((await post('/api/adaptation/plan', { lines })).status).toBe(201);
    expect(((await (await fetch(`${base}/api/adaptation`)).json()) as { plan: { status: string } }).plan.status).toBe('open');

    runWith({ status: 'ok', type: 'run', ranAt: 0, ms: 1, output: { install: [{ cwd: '.', argv: [process.execPath, '-e', "require('fs').writeFileSync('installed','')"] }], start: [], web: null, needs: [] } as never });
    const early = await post('/api/adaptation/install', {});
    expect(early.status).toBe(409);
    expect(((await early.json()) as { error: string }).error).toContain('approved');

    const approved = await post('/api/adaptation/plan/approve', {});
    expect(approved.status).toBe(200);
    expect(await approved.json()).toMatchObject({ status: 'approved' });
    expect((await post('/api/adaptation/plan', { lines })).status).toBe(409);

    const installed = await post('/api/adaptation/install', {});
    expect(installed.status).toBe(200);
    expect(await installed.json()).toMatchObject({ ok: true });
    // The page reads what the install did from the same place as the plan and the log.
    const status = (await (await fetch(`${base}/api/adaptation`)).json()) as { install: { ok: boolean } | null; testCount: number | null };
    expect(status.install).toMatchObject({ ok: true });
    // How many tests the project's Tests adapter found, so the page can skip the test steps for a project with none.
    expect(status.testCount).toBe(0);
    expect(existsSync(path.join(projectsDir, 'imported-trip-app', 'installed'))).toBe(true);
  });

  it('cannot install without a Run adapter that works', async () => {
    const { post, repo, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    await post('/api/adaptation/plan', { lines });
    await post('/api/adaptation/plan/approve', {});
    const res = await post('/api/adaptation/install', {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('no install steps yet');
  });

  it('refuses a plan that is not a few plain lines, and an Approve from another website', async () => {
    const { post, repo, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect((await post('/api/adaptation/plan', { lines: [] })).status).toBe(400);
    await post('/api/adaptation/plan', { lines });
    expect((await post('/api/adaptation/plan/approve', {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('/api/adaptation/install', {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect(((await (await post('/api/adaptation/plan/cancel', {})).json()) as { status: string }).status).toBe('cancelled');
  });
});

describe('hand-offs, and finishing', () => {
  const lines = [{ summary: 'Adapt it', details: [] }];

  it('an import comes with the message that starts the agent, so the person types nothing', async () => {
    const { post, repo } = await start();
    const body = (await (await post('/api/import', { url: repo.dir })).json()) as { handoff: string };
    expect(body.handoff).toContain('Trip App');
    expect(body.handoff).toContain('propose_adaptation');
  });

  it('Approve comes with the message that sends the agent on, and Cancel does not', async () => {
    const { post, repo, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    await post('/api/adaptation/plan', { lines });
    const approved = (await (await post('/api/adaptation/plan/approve', {})).json()) as { status: string; handoff?: string };
    expect(approved.status).toBe('approved');
    expect(approved.handoff).toContain('install_project');
  });

  it('a cancelled plan has no hand-off', async () => {
    const { post, repo, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    await post('/api/adaptation/plan', { lines });
    const cancelled = (await (await post('/api/adaptation/plan/cancel', {})).json()) as { status: string; handoff?: string };
    expect(cancelled).toMatchObject({ status: 'cancelled' });
    expect(cancelled.handoff).toBeUndefined();
  });

  it('the agent can finish once the work holds up, and the page reads it back; before that it is refused', async () => {
    const { base, post, repo, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect((await post('/api/adaptation/finish', { summary: 'done' })).status).toBe(409);
    await post('/api/adaptation/plan', { lines });
    await post('/api/adaptation/plan/approve', {});
    expect((await post('/api/adaptation/finish', { summary: '  ' })).status).toBe(400);
    const done = await post('/api/adaptation/finish', { summary: 'Read the routes.' });
    expect(done.status).toBe(200);
    const view = (await (await fetch(`${base}/api/adaptation`)).json()) as { finished: { summary: string } | null; adapters: unknown[] };
    expect(view.finished).toMatchObject({ summary: 'Read the routes.' });
    expect(Array.isArray(view.adapters)).toBe(true);
  });

  it('starts the app once the agent has finished (its Run adapter exists now), and not when finishing is refused', async () => {
    const { post, repo, use, finishedCalls } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect((await post('/api/adaptation/finish', { summary: 'done' })).status).toBe(409);
    expect(finishedCalls()).toBe(0);
    await post('/api/adaptation/plan', { lines });
    await post('/api/adaptation/plan/approve', {});
    expect((await post('/api/adaptation/finish', { summary: 'done' })).status).toBe(200);
    expect(finishedCalls()).toBe(1);
  });

  it('finishing still succeeds when the app can not be started', async () => {
    const { post, repo, use, failOnFinished } = await start();
    failOnFinished();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    await post('/api/adaptation/plan', { lines });
    await post('/api/adaptation/plan/approve', {});
    expect((await post('/api/adaptation/finish', { summary: 'done' })).status).toBe(200);
  });

  it('a project with tests cannot be finished until they have been run again', async () => {
    const { post, repo, use, hasTests, testsWith } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    await post('/api/adaptation/plan', { lines });
    await post('/api/adaptation/plan/approve', {});
    hasTests(1);
    const early = await post('/api/adaptation/finish', { summary: 'done' });
    expect(early.status).toBe(409);
    expect(((await early.json()) as { error: string }).error).toContain('check_tests');
    // The before, then the after: now it can be finished.
    const result = (name: string): AdapterResult => ({ status: 'ok', type: 'test-results', ranAt: 0, ms: 1, output: { results: [{ id: null, file: 'server/test/a.test.ts', durationMs: 1, ran: [], testsApp: true, name, status: 'passed' }] } as never });
    testsWith(result('a'));
    await post('/api/adaptation/baseline', {});
    testsWith(result('T001 a'));
    await post('/api/adaptation/verify', {});
    expect((await post('/api/adaptation/finish', { summary: 'done' })).status).toBe(200);
  });
});

describe('the keys the app needs', () => {
  const keys = (body: unknown) => (body as { keys: { name: string; set: boolean }[] }).keys;

  it('lists the keys the app needs and whether each is given, and takes a value without ever sending it back', async () => {
    const { base, post, repo, use, keysChanged } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect(keys(await (await fetch(`${base}/api/adaptation`)).json())).toEqual([
      { name: 'MONGO_URI', why: 'the server cannot start without it', fallback: false, set: false },
      { name: 'JWT_SECRET', why: 'logging in', fallback: false, set: false },
    ]);
    const saved = await post('/api/adaptation/env', { name: 'MONGO_URI', value: 'mongodb://very-secret-host/db' });
    expect(saved.status).toBe(200);
    const text = await saved.text();
    expect(text).not.toContain('very-secret-host');
    expect(keys(JSON.parse(text)).find((key) => key.name === 'MONGO_URI')?.set).toBe(true);
    expect(JSON.stringify(await (await fetch(`${base}/api/adaptation`)).json())).not.toContain('very-secret-host');
    expect(keysChanged()).toBe(1);
  });

  it('refuses a key the app did not say it needs, so this is not a way to put any variable into the app', async () => {
    const { post, repo, use, keysChanged } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    for (const name of ['AWS_SECRET_ACCESS_KEY', 'PATH', 'NODE_OPTIONS', '', 5]) {
      const res = await post('/api/adaptation/env', { name, value: 'x' });
      expect(res.status, String(name)).toBe(400);
    }
    expect(keysChanged()).toBe(0);
  });

  it('refuses a value that is empty or spans lines, and a project that was not imported, and another website', async () => {
    const { post, repo, use, projectsDir } = await start();
    await post('/api/import', { url: repo.dir });
    use('imported-trip-app');
    expect((await post('/api/adaptation/env', { name: 'MONGO_URI', value: '' })).status).toBe(400);
    expect((await post('/api/adaptation/env', { name: 'MONGO_URI', value: 'a\nb' })).status).toBe(400);
    expect((await post('/api/adaptation/env', { name: 'MONGO_URI', value: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    mkdirSync(path.join(projectsDir, 'plain'), { recursive: true });
    use('plain');
    expect((await post('/api/adaptation/env', { name: 'MONGO_URI', value: 'x' })).status).toBe(409);
  });
});

describe('the before and after tests, and the accuracy table', () => {
  const lines = [{ summary: 'Number the tests', details: [] }];
  const tests = (...results: { name: string; status: string }[]): AdapterResult => ({ status: 'ok', type: 'test-results', ranAt: 0, ms: 1, output: { results: results.map((each) => ({ id: null, file: 'server/test/a.test.ts', durationMs: 1, ran: [], testsApp: true, ...each })) } as never });

  async function approved() {
    const ctx = await start();
    await ctx.post('/api/import', { url: ctx.repo.dir });
    ctx.use('imported-trip-app');
    await ctx.post('/api/adaptation/plan', { lines });
    await ctx.post('/api/adaptation/plan/approve', {});
    return ctx;
  }

  it('takes the before, changes a test, takes the after, and says whether they are the same', async () => {
    const { base, post, projectsDir, testsWith } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    const before = await post('/api/adaptation/baseline', {});
    expect(before.status).toBe(200);
    expect(await before.json()).toMatchObject({ moment: 'before', total: 1, passed: 1 });

    writeFileSync(path.join(projectsDir, 'imported-trip-app', 'server', 'test', 'a.test.ts'), 'it("T001 a", () => {});\n');
    await post('/api/adaptation/log', { adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number it' });
    testsWith(tests({ name: 'T001 a', status: 'passed' }));
    const after = (await (await post('/api/adaptation/verify', {})).json()) as { same: boolean; check: { ok: boolean } };
    expect(after).toMatchObject({ moment: 'after', same: true, differences: [], check: { ok: true } });

    const status = (await (await fetch(`${base}/api/adaptation`)).json()) as { tests: { before: { total: number }; after: { total: number }; comparison: { same: boolean } } };
    expect(status.tests).toMatchObject({ before: { total: 1 }, after: { total: 1 }, comparison: { same: true } });
  });

  it('runs the before again when a test failed, and marks the ones that disagree with themselves as flaky', async () => {
    const { post, testsWith, testRuns } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }, { name: 'flaky', status: 'failed' }), tests({ name: 'a', status: 'passed' }, { name: 'flaky', status: 'passed' }));
    const before = (await (await post('/api/adaptation/baseline', {})).json()) as { total: number; failed: number; flaky: { name: string }[] };
    expect(testRuns()).toBe(2);
    expect(before).toMatchObject({ total: 2, failed: 1, flaky: [{ name: 'flaky' }] });
  });

  it('does not run the before again when nothing failed', async () => {
    const { post, testsWith, testRuns } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    await post('/api/adaptation/baseline', {});
    expect(testRuns()).toBe(1);
  });

  it('a test that failed on its own in the before is not a difference when it passes in the after', async () => {
    const { post, testsWith } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }, { name: 'flaky', status: 'failed' }), tests({ name: 'a', status: 'passed' }, { name: 'flaky', status: 'passed' }));
    await post('/api/adaptation/baseline', {});
    testsWith(tests({ name: 'T001 a', status: 'passed' }, { name: 'T002 flaky', status: 'passed' }));
    const after = (await (await post('/api/adaptation/verify', {})).json()) as { same: boolean; ignored: { name: string }[]; differences: unknown[] };
    expect(after).toMatchObject({ same: true, differences: [], ignored: [{ name: 'flaky' }] });
  });

  it('repeats the after when it differs, and a difference that goes away was flaky', async () => {
    const { post, testsWith, testRuns } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    await post('/api/adaptation/baseline', {});
    testsWith(tests({ name: 'T001 a', status: 'failed' }), tests({ name: 'T001 a', status: 'passed' }));
    const after = (await (await post('/api/adaptation/verify', {})).json()) as { same: boolean; ignored: unknown[] };
    expect(testRuns()).toBe(2);
    expect(after).toMatchObject({ same: true });
    expect(after.ignored).toHaveLength(1);
  });

  it('a difference that stays on the second run is a real one', async () => {
    const { post, testsWith, testRuns } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    await post('/api/adaptation/baseline', {});
    testsWith(tests({ name: 'T001 a', status: 'failed' }));
    const after = (await (await post('/api/adaptation/verify', {})).json()) as { same: boolean; differences: { name: string }[] };
    expect(testRuns()).toBe(2);
    expect(after).toMatchObject({ same: false, differences: [{ name: 'a' }] });
  });

  it('does not repeat the after when it is the same', async () => {
    const { post, testsWith, testRuns } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    await post('/api/adaptation/baseline', {});
    testsWith(tests({ name: 'T001 a', status: 'passed' }));
    await post('/api/adaptation/verify', {});
    expect(testRuns()).toBe(1);
  });

  it('says which test changed when the after is not the same', async () => {
    const { post, testsWith } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    await post('/api/adaptation/baseline', {});
    testsWith(tests({ name: 'T001 a', status: 'failed' }));
    const after = (await (await post('/api/adaptation/verify', {})).json()) as { same: boolean; differences: unknown[] };
    expect(after.same).toBe(false);
    expect(after.differences).toEqual([{ file: 'server/test/a.test.ts', name: 'a', before: 'passed', after: 'failed' }]);
  });

  it('will not run before the plan is approved, nor take the before after the project has changed', async () => {
    const early = await start();
    await early.post('/api/import', { url: early.repo.dir });
    early.use('imported-trip-app');
    early.testsWith(tests({ name: 'a', status: 'passed' }));
    const unapproved = await early.post('/api/adaptation/baseline', {});
    expect(unapproved.status).toBe(409);
    expect(((await unapproved.json()) as { error: string }).error).toContain('approved');

    const { post, projectsDir, testsWith } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    writeFileSync(path.join(projectsDir, 'imported-trip-app', 'server', 'test', 'a.test.ts'), 'changed\n');
    const late = await post('/api/adaptation/baseline', {});
    expect(late.status).toBe(409);
    expect(((await late.json()) as { error: string }).error).toContain('already been changed');
  });

  it('will not verify without a before, and says why when the tests can not be run', async () => {
    const { post, testsWith } = await approved();
    testsWith(tests({ name: 'a', status: 'passed' }));
    expect((await post('/api/adaptation/verify', {})).status).toBe(409);
    testsWith({ status: 'unavailable', type: 'test-results', reason: 'vitest is not installed for server: install the project first' });
    const res = await post('/api/adaptation/baseline', {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('vitest is not installed');
  });

  it('gives the accuracy table: what the app has, counted from its code, against what the adapters found', async () => {
    const { base, projectsDir } = await approved();
    writeFileSync(path.join(projectsDir, 'imported-trip-app', 'server', 'app.ts'), "app.get('/a', h);\napp.get('/b', h);\napp.get('/c', h);\napp.get('/d', h);\n");
    const { rows } = (await (await fetch(`${base}/api/adaptation/accuracy`)).json()) as { rows: { what: string; appHas: number; found: number; percent: number }[] };
    expect(rows.find((row) => row.what === 'routes')).toMatchObject({ appHas: 4, found: 3, percent: 75 });
  });

  it('refuses an Origin that is another website', async () => {
    const { post } = await approved();
    expect((await post('/api/adaptation/baseline', {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('/api/adaptation/verify', {}, { origin: 'https://evil.example' })).status).toBe(403);
  });
});
