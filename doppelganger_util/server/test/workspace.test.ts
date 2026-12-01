import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { entryFromManifest, manifestPath } from './manifestHelpers';
import { readManifest, resolveEntry } from '@doppelganger/adapters';
import { repoRoot, templatesDir } from '@doppelganger/extractor';
import type { Graph, TestList } from '@doppelganger/extractor/schema';
import { TestsUnavailable } from '../src/miniAppTests';
import { ensureManifest } from '../src/projectAdapters';
import { openDatabase } from '../src/store/db';
import { openWorkspace, type Workspace } from '../src/workspace';
import './helpers/keys';
import { linkFolder } from './helpers/links';

// Doppelgänger reads a project only through its adapters, which are scripts in the project's own
// .doppelganger/ folder: these open a whole workspace on a copy of the new-project template,
// inside a temporary repo.

type Cleanup = (() => void)[];
const cleanup: Cleanup = [];
const run = (list: Cleanup) => {
  while (list.length) list.pop()!();
};
afterEach(() => run(cleanup));

const chat = { send() {}, stop: async () => {}, running: () => false, sessions: async () => [], messages: async () => [] };
const template = path.join(templatesDir, 'project');

function fill(dir: string, slug: string) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) fill(file, slug);
    else if (/\.(json|ts|tsx|md)$/.test(name)) writeFileSync(file, readFileSync(file, 'utf8').replaceAll('__SLUG__', slug).replaceAll('__NAME__', 'Demo').replaceAll('__DESCRIPTION__', ''));
  }
}

/**
 * Gives a project made from the template the packages its own install would: links to the to-do
 * app's, which needs the same ones, and to its own shared package. Its adapter scripts read the
 * code against these, and its tests run with this Vitest.
 */
function linkPackages(projectDir: string, slug: string) {
  const real = path.join(repoRoot, 'projects', 'todo-app', 'node_modules');
  if (!existsSync(real)) throw new Error('The to-do app is not installed: run `npm run todo:install` first');
  const own = path.join(projectDir, 'node_modules');
  mkdirSync(own);
  for (const entry of readdirSync(real, { withFileTypes: true })) {
    // Not .bin or the caches, and not the to-do app's own packages.
    if (entry.name.startsWith('.') || entry.name === '@todo') continue;
    linkFolder(path.join(real, entry.name), path.join(own, entry.name));
  }
  mkdirSync(path.join(own, `@${slug}`));
  linkFolder(path.join(projectDir, 'shared'), path.join(own, `@${slug}`, 'shared'));
}

interface Made {
  slug?: string;
  /** Where the project is, from the repo. Default `projects/<slug>`. */
  root?: string;
  /** Changes the copy of the template before it is opened. */
  edit?: (projectDir: string) => void;
  /** Links the packages the template's own adapter scripts and tests need. Not needed when the scripts are written by hand. */
  packages?: boolean;
  removeWith?: Cleanup;
}

/** A temporary repo with one project made from the template. */
function repoWithProject({ slug = 'demo', root = `projects/${slug}`, edit, packages = false, removeWith = cleanup }: Made = {}) {
  const repo = mkdtempSync(path.join(tmpdir(), 'dg-workspace-'));
  // A script that was just stopped can hold its folder for a moment on Windows.
  removeWith.push(() => rmSync(repo, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const projectDir = path.join(repo, root);
  cpSync(template, projectDir, { recursive: true });
  fill(projectDir, slug);
  if (packages) linkPackages(projectDir, slug);
  edit?.(projectDir);
  return { repo, projectDir, slug, root };
}

async function open(repo: string, slug: string, root = `projects/${slug}`, closeWith: Cleanup = cleanup) {
  const log: string[] = [];
  const db = openDatabase(':memory:');
  const workspace = await openWorkspace({ slug, name: 'Demo', description: '', root, opened: null }, repo, () => ({ design: chat, build: chat, test: chat }), db, (line) => log.push(line));
  closeWith.push(() => workspace.close());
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

/** An adapter script that prints these fields, with no kit to load. */
const printing = (contract: string, fields: Record<string, unknown>) => `process.stdout.write(JSON.stringify({ contract: ${JSON.stringify(contract)}, ...${JSON.stringify(fields)} }));\n`;

/** Replaces the project's adapters with these: each is a manifest entry, and `source` is its script when it has one. */
function setAdapters(projectDir: string, adapters: ({ type: string; source?: string } & Record<string, unknown>)[]) {
  const dir = path.join(projectDir, '.doppelganger', 'adapters');
  const entries = adapters.map(({ source, ...entry }) => {
    if (source === undefined) return entry;
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${entry.type}.mjs`), source);
    return { entry: `adapters/${entry.type}.mjs`, status: 'exact', ...entry };
  });
  writeFileSync(manifestPath(projectDir), JSON.stringify({ adapters: entries }));
}

/** Keeps only these of the template's adapters, changed by `change` where given. */
function keepAdapters(projectDir: string, types: string[], change: Record<string, Record<string, unknown>> = {}) {
  const manifest = JSON.parse(readFileSync(manifestPath(projectDir), 'utf8')) as { adapters: Record<string, unknown>[] };
  manifest.adapters = manifest.adapters.filter((item) => types.includes(item.type as string)).map((item) => ({ ...item, ...change[item.type as string] }));
  writeFileSync(manifestPath(projectDir), JSON.stringify(manifest));
}

describe('opening a project made from the template', () => {
  // Opened once for all of these: opening runs every adapter script, each in a process of its own.
  const shared: Cleanup = [];
  let repo: string;
  let slug: string;
  let projectDir: string;
  let workspace: Workspace;
  beforeAll(async () => {
    ({ repo, slug, projectDir } = repoWithProject({ packages: true, removeWith: shared }));
    ({ workspace } = await open(repo, slug, undefined, shared));
  }, 180_000);
  afterAll(() => run(shared));

  it('reads its graph, tests and screens (and how to run it) through its own adapter scripts', () => {
    expect(entryFromManifest(projectDir, 'graph')).toMatchObject({ entry: 'adapters/graph.mjs', contract: 'graph@2', status: 'exact' });
    expect(existsSync(path.join(projectDir, '.doppelganger', 'adapters', 'graph.mjs'))).toBe(true);
    // The template has no database yet, and says so. Rows are only read when a table is asked for.
    expect(statuses(workspace)).toEqual({ run: 'ok', 'test-results': 'on-request', graph: 'ok', routes: 'ok', interactions: 'ok', screens: 'ok', 'table-use': 'ok', tests: 'ok', 'database-schema': 'unavailable', 'database-rows': 'on-request' });

    const graph = workspace.currentGraph();
    expect(graph.root).toBe('projects/demo');
    expect(JSON.parse(workspace.graph.current()) as Graph).toEqual(graph);

    expect((JSON.parse(workspace.tests.current()) as TestList).tests.map((test) => test.id)).toContain('T001');
    expect(workspace.screens.view().screens.map((screen) => screen.name)).toContain('Home');
  });

  it('puts the Routes adapter\'s routes on the Graph adapter\'s functions', () => {
    const graph = workspace.currentGraph();
    const handlers = Object.values(graph.nodes).filter((node) => node.entry === 'GET /health');
    expect(handlers).toHaveLength(1);
    expect(handlers[0]).toMatchObject({ role: 'handler', phase: 'request', package: 'server', file: 'server/src/routes/healthRoutes.ts' });
    expect(workspace.adapterOutputs().routes).toBe(1);
    // Code that only runs when the server starts is told apart from code that runs for a request.
    expect(graph.nodes['server/src/app.ts#createApp']).toMatchObject({ role: 'plain', phase: 'setup' });
  });

  it('runs a test through its Test results adapter, and says which of the graph\'s nodes each step ran', async () => {
    const [result] = await workspace.tests.run(['T001']);
    expect(result.status).toBe('passed');
    const steps = result.actual as { status: number; ran: Record<string, number> }[];
    expect(steps.length).toBeGreaterThan(0);
    const nodes = Object.keys(workspace.currentGraph().nodes);
    for (const step of steps) {
      expect(Object.keys(step.ran).length).toBeGreaterThan(0);
      for (const id of Object.keys(step.ran)) expect(nodes).toContain(id);
    }
  }, 120_000);

  it('writes the graph file, as before', () => {
    expect(existsSync(path.join(repo, 'projects', slug, '.doppelganger', 'graph.json'))).toBe(true);
  });

  it('has nothing for the Database tab, and gives the Database schema adapter\'s reason', async () => {
    expect(await workspace.database()).toEqual({ file: 'This project has no database yet. When its server keeps one, write these two adapters.', missing: true, tables: [] });
  });

  it('reads a new test file once it is written, with nothing but the adapters\' reads to go on', async () => {
    writeFileSync(path.join(projectDir, 'server', 'test', 'more.test.ts'), "it('T002 Something else', () => {});\n");
    const ids = await eventually(() => (JSON.parse(workspace.tests.current()) as TestList).tests.map((test) => test.id), (list) => list.includes('T002'), 90_000);
    expect(ids).toEqual(expect.arrayContaining(['T001', 'T002']));
  }, 120_000);

  it('reads a changed route again', async () => {
    const routes = () => Object.values(workspace.currentGraph().nodes).map((node) => node.entry).filter(Boolean);
    expect(routes()).toEqual(['GET /health']);
    const file = path.join(projectDir, 'server', 'src', 'routes', 'healthRoutes.ts');
    const before = readFileSync(file, 'utf8');
    const after = before.replace('  return router;', "  router.get('/ping', (_req, res) => {\n    res.json({ pong: true });\n  });\n\n  return router;");
    expect(after).not.toBe(before);
    writeFileSync(file, after);
    // The new route is on the graph only once both the Graph and the Routes adapters have been run again.
    const found = await eventually(routes, (list) => list.includes('GET /health/ping'), 90_000);
    expect(found.sort()).toEqual(['GET /health', 'GET /health/ping']);
  }, 120_000);
});

describe('where a project is', () => {
  it('is its root, whatever its folder is called', async () => {
    const { repo, slug, root, projectDir } = repoWithProject({ root: 'elsewhere/the-app', edit: (dir) => setAdapters(dir, []) });
    const { workspace } = await open(repo, slug, root);
    expect(JSON.parse(workspace.graph.current())).toMatchObject({ root: 'elsewhere/the-app', nodes: {} });
    expect(existsSync(path.join(projectDir, '.doppelganger', 'graph.json'))).toBe(true);
    expect(existsSync(path.join(repo, 'projects'))).toBe(false);
  }, 60_000);
});

describe('the Database tab', () => {
  const schema = printing('database-schema@1', { tables: [{ name: 'todos', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'title', type: 'TEXT' }] }] });
  // Answers with the arguments it was asked with, so the test sees what the workspace asked for.
  const rows = `process.stdout.write(JSON.stringify({ contract: 'database-rows@1', columns: ['id', 'title'], rows: [[1, process.argv.slice(2).join(' ')]], total: 1 }));\n`;
  /** A real database in the server's folder, where the to-do app keeps its own. */
  const sqliteFile = (projectDir: string) => {
    const db = new DatabaseSync(path.join(projectDir, 'server', 'todo.sqlite'));
    db.exec("CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT); INSERT INTO todos (title) VALUES ('straight from the file');");
    db.close();
  };

  it('is read through the Database schema and Database rows adapters', async () => {
    const { repo, slug } = repoWithProject({ edit: (dir) => setAdapters(dir, [{ type: 'database-schema', contract: 'database-schema@1', source: schema }, { type: 'database-rows', contract: 'database-rows@1', source: rows }]) });
    const { workspace } = await open(repo, slug);
    expect(await workspace.database()).toEqual({
      file: 'through the Database adapters',
      missing: false,
      tables: [{ name: 'todos', columns: ['id', 'title'], rows: [[1, '--table todos --limit 200 --offset 0']], truncated: false }],
    });
  }, 60_000);

  it('is never read straight from a .sqlite file: with no Database schema adapter there is nothing, and it says so', async () => {
    const { repo, slug } = repoWithProject({ edit: (dir) => (sqliteFile(dir), setAdapters(dir, [{ type: 'database-rows', contract: 'database-rows@1', source: rows }])) });
    const { workspace } = await open(repo, slug);
    expect(await workspace.database()).toEqual({ file: 'This project lists no Database schema adapter', missing: true, tables: [] });
  }, 60_000);

  it('says why when the Database schema adapter did not work', async () => {
    const { repo, slug } = repoWithProject({ edit: (dir) => (sqliteFile(dir), setAdapters(dir, [{ type: 'database-schema', contract: 'database-schema@1', source: "console.error('Error: DATABASE_URL is not set'); process.exit(1);\n" }])) });
    const { workspace } = await open(repo, slug);
    const dump = await workspace.database();
    expect(dump).toMatchObject({ missing: true, tables: [] });
    expect(dump.file).toBe('database-schema exited with code 1: Error: DATABASE_URL is not set');
  }, 60_000);
});

describe('what an adapter says it cannot do', () => {
  it('an unavailable adapter is not run, and its reason reaches the screens', async () => {
    const { repo, slug, projectDir } = repoWithProject({
      edit: (dir) => {
        // Its script is still there, and would leave a file behind if it were run.
        writeFileSync(path.join(dir, '.doppelganger', 'adapters', 'screens.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('screens-ran', '');\n");
        keepAdapters(dir, ['screens', 'tests'], { screens: { status: 'unavailable', reason: 'screens are registered from a variable' } });
      },
    });
    const { workspace } = await open(repo, slug);
    expect(statuses(workspace)).toEqual({ screens: 'unavailable', tests: 'ok' });
    expect(existsSync(path.join(projectDir, 'screens-ran'))).toBe(false);
    expect(workspace.screens.view().screens.filter((screen) => screen.status === 'built')).toEqual([]);
    expect(workspace.adapters().find((item) => item.type === 'screens')?.reason).toBe('screens are registered from a variable');
  }, 60_000);

  it('tests can\'t be run when the Test results adapter is unavailable, and the page is told why', async () => {
    const { repo, slug } = repoWithProject({ edit: (dir) => keepAdapters(dir, ['tests', 'test-results'], { 'test-results': { status: 'unavailable', reason: 'the tests need a database that is not running' } }) });
    const { workspace } = await open(repo, slug);
    expect((JSON.parse(workspace.tests.current()) as TestList).tests.map((test) => test.id)).toEqual(['T001']);
    await expect(workspace.tests.run(['T001'])).rejects.toThrow(/the tests need a database that is not running/);
    await expect(workspace.tests.run(['T001'])).rejects.toBeInstanceOf(TestsUnavailable);
  }, 60_000);

  it('a project with no adapters opens with nothing read, and says so', async () => {
    const { repo, slug } = repoWithProject({
      edit: (projectDir) => {
        rmSync(path.join(projectDir, '.doppelganger'), { recursive: true, force: true });
        rmSync(path.join(projectDir, 'mobile'), { recursive: true, force: true });
      },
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
    const { repo, slug } = repoWithProject({ edit: (projectDir) => writeFileSync(manifestPath(projectDir), '{ nope') });
    const { workspace, log } = await open(repo, slug);
    expect(Object.keys(workspace.currentGraph().nodes)).toEqual([]);
    expect(JSON.parse(workspace.graph.current())).toMatchObject({ nodes: {} });
    expect(log.join('\n')).toContain('not valid JSON');
  }, 60_000);
});

describe('ensureManifest', () => {
  const own = (projectDir: string, ...rest: string[]) => path.join(projectDir, '.doppelganger', ...rest);
  /** A project made from the template before projects had adapters of their own. */
  const withoutAdapters = (edit?: (dir: string) => void) =>
    repoWithProject({
      edit: (dir) => {
        rmSync(own(dir, 'adapters.json'));
        rmSync(own(dir, 'adapters'), { recursive: true });
        edit?.(dir);
      },
    });

  it('gives a project made before adapters a copy of the template\'s adapter scripts, once', () => {
    const { projectDir } = withoutAdapters((dir) => writeFileSync(own(dir, 'features.json'), '{"kept":true}'));
    const log: string[] = [];
    expect(existsSync(manifestPath(projectDir))).toBe(false);
    expect(ensureManifest(projectDir, (line) => log.push(line))).toBe(true);

    // The same list and the same scripts as the template's, now the project's own to change.
    expect(readFileSync(manifestPath(projectDir), 'utf8')).toBe(readFileSync(own(template, 'adapters.json'), 'utf8'));
    const scripts = readdirSync(own(template, 'adapters')).sort();
    expect(scripts).toContain('graph.mjs');
    expect(readdirSync(own(projectDir, 'adapters')).sort()).toEqual(scripts);
    for (const name of scripts) expect(readFileSync(own(projectDir, 'adapters', name), 'utf8')).toBe(readFileSync(own(template, 'adapters', name), 'utf8'));

    // Every adapter it lists as working is a file inside the project's .doppelganger/: nothing runs inside Doppelgänger.
    const read = readManifest(projectDir);
    if (!read.ok) throw new Error(read.problems.join('; '));
    const exact = read.manifest.adapters.filter((item) => item.status === 'exact');
    expect(exact.map((item) => item.type)).toEqual(['run', 'graph', 'routes', 'interactions', 'screens', 'table-use', 'tests', 'test-results']);
    for (const item of exact) expect(resolveEntry(projectDir, item.entry!)).toEqual({ ok: true, file: expect.stringContaining(path.join('.doppelganger', 'adapters')) });

    expect(readFileSync(own(projectDir, 'features.json'), 'utf8')).toBe('{"kept":true}');
    expect(log).toEqual(["gave demo the template's adapter scripts: it was made from the template before projects had their own"]);
    expect(ensureManifest(projectDir, (line) => log.push(line))).toBe(false);
    expect(log).toHaveLength(1);
  });

  it('copies them from the template it is given, and does nothing when that template has none', () => {
    const other = mkdtempSync(path.join(tmpdir(), 'dg-template-'));
    cleanup.push(() => rmSync(other, { recursive: true, force: true }));
    const { projectDir } = withoutAdapters();
    expect(ensureManifest(projectDir, undefined, other)).toBe(false);
    expect(existsSync(own(projectDir, 'adapters'))).toBe(false);

    mkdirSync(own(other, 'adapters'), { recursive: true });
    writeFileSync(own(other, 'adapters.json'), '{"adapters":[]}');
    writeFileSync(own(other, 'adapters', 'only.mjs'), '// the other template\n');
    expect(ensureManifest(projectDir, undefined, other)).toBe(true);
    expect(readFileSync(manifestPath(projectDir), 'utf8')).toBe('{"adapters":[]}');
    expect(readdirSync(own(projectDir, 'adapters'))).toEqual(['only.mjs']);
  });

  it('leaves an imported project alone, even if it looks like the template', () => {
    const { projectDir } = withoutAdapters((dir) => writeFileSync(own(dir, 'import.json'), '{}'));
    expect(ensureManifest(projectDir)).toBe(false);
    expect(existsSync(manifestPath(projectDir))).toBe(false);
    expect(existsSync(own(projectDir, 'adapters'))).toBe(false);
  });

  it('leaves a project that is not laid out like the template alone', () => {
    const { projectDir } = withoutAdapters((dir) => rmSync(path.join(dir, 'mobile'), { recursive: true, force: true }));
    expect(ensureManifest(projectDir)).toBe(false);
    expect(existsSync(manifestPath(projectDir))).toBe(false);
    expect(existsSync(own(projectDir, 'adapters'))).toBe(false);
  });

  it('leaves an existing adapters.json alone, and the scripts beside it', () => {
    const { projectDir } = repoWithProject({
      edit: (dir) => {
        writeFileSync(manifestPath(dir), '{"adapters":[]}');
        writeFileSync(own(dir, 'adapters', 'graph.mjs'), '// changed for this project\n');
      },
    });
    expect(ensureManifest(projectDir)).toBe(false);
    expect(readFileSync(manifestPath(projectDir), 'utf8')).toBe('{"adapters":[]}');
    expect(readFileSync(own(projectDir, 'adapters', 'graph.mjs'), 'utf8')).toBe('// changed for this project\n');
  });
});
