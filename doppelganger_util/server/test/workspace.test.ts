import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { entryFromManifest, manifestPath } from './manifestHelpers';
import { repoRoot, templatesDir } from '@doppelganger/extractor';
import type { AppGraph, Graph, TestList } from '@doppelganger/extractor/schema';
import { TestsUnavailable } from '../src/miniAppTests';
import { openDatabase } from '../src/store/db';
import { openWorkspace, type Workspace } from '../src/workspace';

// Doppelgänger reads a project only through its adapters: these open a whole workspace on a
// copy of the new-project template, inside a temporary repo.

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

const chat = { send() {}, stop: async () => {}, running: () => false, sessions: async () => [], messages: async () => [] };

function fill(dir: string, slug: string) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) fill(file, slug);
    else if (/\.(json|ts|tsx|md)$/.test(name)) writeFileSync(file, readFileSync(file, 'utf8').replaceAll('__SLUG__', slug).replaceAll('__NAME__', 'Demo').replaceAll('__DESCRIPTION__', ''));
  }
}

/** A temporary repo with one project made from the template, and the real packages to resolve imports against. */
function repoWithProject(slug = 'demo', edit?: (projectDir: string) => void) {
  const repo = mkdtempSync(path.join(tmpdir(), 'dg-workspace-'));
  const real = path.join(repoRoot, 'node_modules');
  mkdirSync(path.join(repo, 'node_modules'));
  for (const name of readdirSync(real)) symlinkSync(path.join(real, name), path.join(repo, 'node_modules', name));
  const projectDir = path.join(repo, 'projects', slug);
  cpSync(path.join(templatesDir, 'project'), projectDir, { recursive: true });
  fill(projectDir, slug);
  mkdirSync(path.join(repo, 'node_modules', `@${slug}`), { recursive: true });
  symlinkSync(path.join(projectDir, 'shared'), path.join(repo, 'node_modules', `@${slug}`, 'shared'));
  edit?.(projectDir);
  cleanup.push(() => rmSync(repo, { recursive: true, force: true }));
  return { repo, projectDir, slug };
}

async function open(repo: string, slug: string) {
  const log: string[] = [];
  const db = openDatabase(':memory:');
  const workspace = await openWorkspace({ slug, name: 'Demo', description: '', root: `projects/${slug}`, opened: null }, repo, () => ({ design: chat, build: chat, test: chat }), db, (line) => log.push(line));
  cleanup.push(() => workspace.close());
  return { workspace, log };
}

async function eventually<T>(read: () => T, done: (value: T) => boolean, ms = 15_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const value = read();
    if (done(value)) return value;
    if (Date.now() > until) throw new Error(`gave up waiting; last value: ${JSON.stringify(value).slice(0, 300)}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const statuses = (workspace: Workspace) => Object.fromEntries(workspace.adapters().map((item) => [item.type, item.status]));

describe('opening a project laid out like the to-do app', () => {
  it('reads its graph, tests and screens (and how to run it) through its own adapters', async () => {
    const { repo, slug } = repoWithProject();
    const { workspace } = await open(repo, slug);
    // The template has no database file yet, so its Database schema adapter is unavailable and says so.
    expect(statuses(workspace)).toEqual({ run: 'ok', 'test-results': 'on-request', 'database-rows': 'on-request', 'database-schema': 'unavailable', graph: 'ok', routes: 'ok', interactions: 'ok', screens: 'ok', 'table-use': 'ok', tests: 'ok' });

    const graph = workspace.currentGraph();
    expect(graph.root).toBe('projects/demo');
    expect(graph.routes.map((route) => `${route.method} ${route.path}`)).toContain('GET /health');
    expect(Object.values(graph.nodes).some((node) => 'entry' in node)).toBe(false);
    expect(JSON.parse(workspace.graph.current()) as AppGraph).toEqual(graph);

    expect((JSON.parse(workspace.tests.current()) as TestList).tests.map((test) => test.id)).toContain('T001');
    expect(workspace.screens.view().screens.map((screen) => screen.name)).toContain('Home');
  }, 60_000);

  it('runs a test through its Test results adapter, and says which of the graph\'s nodes each step ran', async () => {
    const { repo, slug } = repoWithProject();
    const { workspace } = await open(repo, slug);
    const [result] = await workspace.tests.run(['T001']);
    expect(result.status).toBe('passed');
    const steps = result.actual as { status: number; ran: Record<string, number> }[];
    expect(steps.length).toBeGreaterThan(0);
    const nodes = Object.keys(workspace.currentGraph().nodes);
    for (const step of steps) {
      expect(Object.keys(step.ran).length).toBeGreaterThan(0);
      for (const id of Object.keys(step.ran)) expect(nodes).toContain(id);
    }
  }, 90_000);

  it('writes the graph file, as before', async () => {
    const { repo, slug } = repoWithProject();
    await open(repo, slug);
    expect(existsSync(path.join(repo, 'projects', slug, '.doppelganger', 'graph.json'))).toBe(true);
  }, 60_000);

  it('reads a new test file once it is written, with nothing but the adapters\' reads to go on', async () => {
    const { repo, slug, projectDir } = repoWithProject();
    const { workspace } = await open(repo, slug);
    writeFileSync(path.join(projectDir, 'server', 'test', 'more.test.ts'), "it('T002 Something else', () => {});\n");
    const ids = await eventually(() => (JSON.parse(workspace.tests.current()) as TestList).tests.map((test) => test.id), (list) => list.includes('T002'));
    expect(ids).toEqual(expect.arrayContaining(['T001', 'T002']));
  }, 60_000);

  it('reads a changed route again', async () => {
    const { repo, slug, projectDir } = repoWithProject();
    const { workspace } = await open(repo, slug);
    const routes = () => workspace.currentGraph().routes.map((route) => `${route.method} ${route.path}`);
    expect(routes()).not.toContain('GET /ping');
    const file = path.join(projectDir, 'server', 'src', 'routes', 'healthRoutes.ts');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/export (const|function)/, "export function pingHandler() { return 'pong'; }\nexport $1"));
    // Adding a function shows up as a node; this checks the graph is read again, not only the tests.
    await eventually(() => Object.keys(workspace.currentGraph().nodes), (nodes) => nodes.some((id) => id.endsWith('#pingHandler')));
  }, 60_000);
});

describe('what an adapter says it cannot do', () => {
  it('an unavailable adapter is not run, and its reason reaches the screens', async () => {
    const { repo, slug } = repoWithProject('demo', (projectDir) => {
      const file = manifestPath(projectDir);
      const manifest = JSON.parse(readFileSync(file, 'utf8')) as { adapters: Record<string, unknown>[] };
      manifest.adapters = manifest.adapters.map((item) => (item.type === 'screens' ? { type: 'screens', contract: 'screens@1', status: 'unavailable', reason: 'screens are registered from a variable' } : item));
      writeFileSync(file, JSON.stringify(manifest));
    });
    const { workspace } = await open(repo, slug);
    expect(statuses(workspace).screens).toBe('unavailable');
    expect(statuses(workspace).tests).toBe('ok');
    expect(workspace.screens.view().screens.filter((screen) => screen.status === 'built')).toEqual([]);
    expect(workspace.adapters().find((item) => item.type === 'screens')?.reason).toBe('screens are registered from a variable');
  }, 60_000);

  it('tests can\'t be run when the Test results adapter is unavailable, and the page is told why', async () => {
    const { repo, slug } = repoWithProject('demo', (projectDir) => {
      const file = manifestPath(projectDir);
      const manifest = JSON.parse(readFileSync(file, 'utf8')) as { adapters: Record<string, unknown>[] };
      manifest.adapters = manifest.adapters.map((item) => (item.type === 'test-results' ? { type: 'test-results', contract: 'test-results@1', status: 'unavailable', reason: 'the tests need a database that is not running' } : item));
      writeFileSync(file, JSON.stringify(manifest));
    });
    const { workspace } = await open(repo, slug);
    await expect(workspace.tests.run(['T001'])).rejects.toThrow(/the tests need a database that is not running/);
    await expect(workspace.tests.run(['T001'])).rejects.toBeInstanceOf(TestsUnavailable);
  }, 60_000);

  it('a project with no adapters opens with nothing read, and says so', async () => {
    const { repo, slug } = repoWithProject('demo', (projectDir) => {
      rmSync(path.join(projectDir, '.doppelganger'), { recursive: true, force: true });
      rmSync(path.join(projectDir, 'mobile'), { recursive: true, force: true });
    });
    const { workspace, log } = await open(repo, slug);
    expect(workspace.adapters()).toEqual([]);
    expect(Object.keys(workspace.currentGraph().nodes)).toEqual([]);
    // The page is never sent an empty message in place of a graph: it can't read one.
    expect(workspace.graph.current()).not.toBe('');
    expect(JSON.parse(workspace.graph.current())).toMatchObject({ root: 'projects/demo', nodes: {} });
    expect(log.join('\n')).toContain('This project has no adapters yet');
  }, 60_000);

  it('a broken adapters.json is reported, not guessed around', async () => {
    const { repo, slug } = repoWithProject('demo', (projectDir) => writeFileSync(manifestPath(projectDir), '{ nope'));
    const { workspace, log } = await open(repo, slug);
    expect(Object.keys(workspace.currentGraph().nodes)).toEqual([]);
    expect(JSON.parse(workspace.graph.current())).toMatchObject({ nodes: {} });
    expect(log.join('\n')).toContain('not valid JSON');
  }, 60_000);
});

describe('a project made from the template', () => {
  it('has adapters of its own, none of them stock, and nothing is given to a project that has none', async () => {
    const { projectDir } = repoWithProject();
    expect(readFileSync(manifestPath(projectDir), 'utf8')).not.toContain('stock:');
    expect(entryFromManifest(projectDir, 'graph')).toMatchObject({ entry: 'adapters/graph.mjs', status: 'exact' });
    const bare = repoWithProject('bare', (dir) => rmSync(path.join(dir, '.doppelganger'), { recursive: true, force: true }));
    const { workspace } = await open(bare.repo, bare.slug);
    expect(existsSync(manifestPath(bare.projectDir))).toBe(false);
    expect(workspace.adapters()).toEqual([]);
  }, 60_000);

  it('shows its database through its Database adapters, and says why when there is none yet', async () => {
    const { repo, slug, projectDir } = repoWithProject();
    const { workspace } = await open(repo, slug);
    expect(await workspace.database()).toMatchObject({ missing: true, why: expect.stringContaining('no database file yet') });

    const db = new DatabaseSync(path.join(projectDir, 'server', 'app.sqlite'));
    db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT); INSERT INTO notes (body) VALUES ('hello');");
    db.close();
    // The Database schema adapter reads server/*.sqlite, so the new file is noticed when the project is read again.
    await workspace.reload();
    const dump = await workspace.database();
    expect(dump).toMatchObject({ missing: false });
    expect((dump as { tables: unknown[] }).tables).toEqual([{ name: 'notes', columns: ['id', 'body'], rows: [[1, 'hello']], truncated: false }]);
  }, 60_000);
});
