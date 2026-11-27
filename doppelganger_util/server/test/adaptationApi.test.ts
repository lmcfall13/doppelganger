import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApi } from '../src/api';
import { adaptationRoutes } from '../src/api/adaptation';
import { createProjects } from '../src/projects';
import { openDatabase } from '../src/store/db';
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
  const handle = createApi({
    features: {} as never,
    tests: { list: () => ({ tests: [], unnumbered: [], duplicates: [], unstructured: [] }), run: async () => [] },
    database: () => ({ file: 'x', missing: true, tables: [] }),
    routes: [adaptationRoutes({ projects, projectsDir, projectDir: () => path.join(projectsDir, open), allowLocal: true })],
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
  return { base, post, repo, projects, projectsDir, use: (slug: string) => void (open = slug) };
}

describe('POST /api/import', () => {
  it('brings the project in, gives it a row, and lists it, though it has no phone app laid out like ours', async () => {
    const { post, repo, projects, projectsDir } = await start();
    const res = await post('/api/import', { url: repo.dir });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { project: { slug: string; name: string; root: string }; commit: string };
    expect(body.project).toMatchObject({ slug: 'trip-app', name: 'Trip App', root: 'projects/trip-app' });
    expect(body.commit).toBe(repo.commit);
    expect(projects.list().map((project) => project.slug)).toEqual(['trip-app']);
    expect(path.join(projectsDir, 'trip-app')).toBeTruthy();
  });

  it('a second import of the same project gets its own folder', async () => {
    const { post, repo } = await start();
    await post('/api/import', { url: repo.dir });
    const second = (await (await post('/api/import', { url: repo.dir })).json()) as { project: { slug: string } };
    expect(second.project.slug).toBe('trip-app-2');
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
    use('trip-app');
    const log = await post('/api/adaptation/log', { adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number the tests' });
    expect(log.status).toBe(201);
    expect(await log.json()).toMatchObject({ id: 1, adapter: 'tests', files: ['server/test/a.test.ts'] });

    let status = (await (await fetch(`${base}/api/adaptation`)).json()) as { changes: unknown[]; check: { ok: boolean; loggedButUnchanged: string[] } };
    expect(status.changes).toHaveLength(1);
    expect(status.check).toMatchObject({ ok: false, loggedButUnchanged: ['server/test/a.test.ts'] });

    writeFileSync(path.join(projectsDir, 'trip-app', 'server', 'test', 'a.test.ts'), 'it("T001 a", () => {});\n');
    status = (await (await fetch(`${base}/api/adaptation`)).json()) as typeof status;
    expect(status.check.ok).toBe(true);
  });

  it('refuses a bad entry, and a project that was not imported', async () => {
    const { base, post, repo, projectsDir, use } = await start();
    await post('/api/import', { url: repo.dir });
    use('trip-app');
    expect((await post('/api/adaptation/log', { adapter: 'tests', files: ['../x'], reason: 'x' })).status).toBe(400);
    mkdirSync(path.join(projectsDir, 'plain'), { recursive: true });
    use('plain');
    expect((await post('/api/adaptation/log', { adapter: 'tests', files: ['a'], reason: 'x' })).status).toBe(409);
    expect((await fetch(`${base}/api/adaptation`)).status).toBe(409);
  });
});
