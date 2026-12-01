import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { TestList } from '@doppelganger/extractor/schema';
import { findNumberedTests } from '@doppelganger/extractor';
import { readDatabase } from '../src/database';
import type { Graph } from '@doppelganger/extractor/schema';
import { runVitestTests, vitestFor } from '@doppelganger/adapters';
import { createTestRunner, ranToNodes, TestRunBusy, UnknownTests } from '../src/miniAppTests';
import { watchFolders } from '../src/watch';

const appRoot = path.dirname(fileURLToPath(new URL('./fixtures/miniapp/pkg/', import.meta.url)));
// The Vitest the fixture package finds from its own folder, looked up as a project's Test results adapter looks up its own.
const vitest = vitestFor(path.join(appRoot, 'pkg')) ?? '';
const list = (): TestList => ({
  tests: ['T101', 'T102', 'T103', 'T104', 'T105'].map((id) => ({ id, name: id, package: 'pkg', file: 'pkg/test/sample.test.ts', line: 1, kind: 'unstructured', spec: null, problems: [] })),
  unnumbered: [],
  duplicates: [],
  unstructured: [],
});

describe('the list of tests, as a live stream', () => {
  it('sends the list again when a numbered test is added, and not when nothing changed', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-tests-'));
    mkdirSync(path.join(dir, 'server', 'test'), { recursive: true });
    mkdirSync(path.join(dir, 'shared', 'test'), { recursive: true });
    writeFileSync(path.join(dir, 'server/test/health.test.ts'), "it('T001 The server answers', () => {});\n");
    const runner = createTestRunner({ appRoot: dir, results: async () => [], list: () => findNumberedTests({ repoRoot: dir, root: '.', packages: ['server', 'shared'] }) });
    const ids = (json: string) => (JSON.parse(json) as TestList).tests.map((test) => test.id);
    expect(ids(runner.current())).toEqual(['T001']);

    const sent: string[] = [];
    runner.subscribe((json) => sent.push(json));
    runner.refresh();
    expect(sent).toEqual([]);

    // As the workspace does: a change under a test package reads the list again.
    const arrived = new Promise<string>((resolve) => runner.subscribe(resolve));
    const stop = watchFolders([path.join(dir, 'server'), path.join(dir, 'shared')], () => runner.refresh(), 50);
    try {
      writeFileSync(path.join(dir, 'shared/test/types.test.ts'), "it('T002 Types are shared', () => {});\n");
      expect(ids(await arrived)).toEqual(['T001', 'T002']);
    } finally {
      stop();
    }
  });
});

describe('running tests', () => {
  // As the Test results adapter does, for this fixture package.
  const results = (ids: string[]) => runVitestTests({ appRoot, vitest, packages: ['pkg'], list: list(), ids });
  const runner = () => createTestRunner({ appRoot, results, list });

  it('finds the Vitest the package would use', () => {
    expect(vitest).toMatch(/[\\/]node_modules[\\/]vitest[\\/]vitest\.mjs$/);
  });

  it('runs only the requested numbers and reports pass and fail', async () => {
    const results = await runner().run(['T101', 'T102']);
    expect(results.map((result) => [result.id, result.status])).toEqual([
      ['T101', 'passed'],
      ['T102', 'failed'],
    ]);
    expect(results[1].failure).toContain('expected 2 to be 3');
  }, 60_000);

  it('brings back what the test recorded about the run', async () => {
    const [result] = await runner().run(['T104']);
    expect(result).toMatchObject({ status: 'passed', actual: [{ status: 201, body: { id: 'a' } }] });
  }, 60_000);

  it("records which of the app's functions each step ran, as graph nodes", async () => {
    const node = (from: number, to: number) => ({ package: 'pkg', file: 'pkg/src/lib.ts', lines: [from, to] as [number, number], owner: null, role: 'plain' as const, phase: 'request' as const });
    const graph: Graph = {
      root: '.',
      packages: ['pkg'],
      nodes: { 'lib#go': node(2, 4), 'lib#helper': node(6, 8), 'lib#unused': node(10, 12) },
      calls: { 'lib#go': ['lib#helper'] },
      next: {},
      unresolved: {},
    };
    const traced = createTestRunner({ appRoot, results, list, graph: () => graph });
    const [result] = await traced.run(['T105']);
    expect(result.status).toBe('passed');
    expect(result.actual).toEqual([{ status: 200, body: 42, ran: { 'lib#go': 1, 'lib#helper': 1 } }]);
  }, 60_000);

  it('credits a function to the innermost node around it', () => {
    const node = (from: number, to: number) => ({ package: 'pkg', file: 'pkg/src/lib.ts', lines: [from, to] as [number, number], owner: null, role: 'plain' as const, phase: 'request' as const });
    const graph: Graph = { root: '.', packages: ['pkg'], nodes: { outer: node(1, 20), inner: node(5, 9) }, calls: {}, next: {}, unresolved: {} };
    const file = path.join(appRoot, 'pkg', 'src', 'lib.ts');
    expect(ranToNodes([{ file, line: 6, name: 'cb', count: 2 }, { file, line: 3, name: 'x', count: 1 }, { file: 'elsewhere.ts', line: 1, name: 'y', count: 1 }], graph, appRoot)).toEqual({ inner: 2, outer: 1 });
  });

  it('refuses a number that does not exist, without running anything', async () => {
    await expect(runner().run(['T101', 'T999; echo no'])).rejects.toBeInstanceOf(UnknownTests);
  });

  it('refuses a second run while one is active', async () => {
    const shared = runner();
    const first = shared.run(['T103']);
    await expect(shared.run(['T101'])).rejects.toBeInstanceOf(TestRunBusy);
    expect((await first)[0].status).toBe('passed');
  }, 60_000);
});

describe('viewing the database', () => {
  function makeDatabase() {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'app.sqlite');
    const db = new DatabaseSync(file);
    db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT);
             INSERT INTO users VALUES ('u1', 'luke');
             CREATE TABLE "odd ""name" (n INTEGER);`);
    db.close();
    return file;
  }

  it('reads every table with its columns and rows', () => {
    const dump = readDatabase(makeDatabase());
    expect(dump.missing).toBe(false);
    expect(dump.tables).toEqual([
      { name: 'odd "name', columns: ['n'], rows: [], truncated: false },
      { name: 'users', columns: ['id', 'username'], rows: [['u1', 'luke']], truncated: false },
    ]);
  });

  it('marks a table cut off at the row limit', () => {
    const file = makeDatabase();
    const db = new DatabaseSync(file);
    db.exec('BEGIN');
    for (let i = 0; i < 201; i++) db.prepare('INSERT INTO "odd ""name" VALUES (?)').run(i);
    db.exec('COMMIT');
    db.close();
    const table = readDatabase(file).tables[0];
    expect(table.rows).toHaveLength(200);
    expect(table.truncated).toBe(true);
  });

  it('reports a database that does not exist yet, and does not create one', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'none.sqlite');
    expect(readDatabase(file)).toEqual({ file, missing: true, tables: [] });
    expect(readDatabase(file).missing).toBe(true);
  });

  it('connects read-only, the same way the view does', () => {
    const db = new DatabaseSync(makeDatabase(), { readOnly: true });
    expect(() => db.exec("INSERT INTO users VALUES ('u2', 'urja')")).toThrow(/readonly/);
    db.close();
  });
});
