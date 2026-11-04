import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { TestList } from '@doppelganger/extractor/schema';
import { repoRoot } from '@doppelganger/extractor';
import { readDatabase } from '../src/database';
import type { Graph } from '@doppelganger/extractor/schema';
import { createTestRunner, ranToNodes, TestRunBusy, UnknownTests } from '../src/miniAppTests';

const vitest = path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');
const appRoot = path.dirname(fileURLToPath(new URL('./fixtures/miniapp/pkg/', import.meta.url)));
const list = (): TestList => ({
  tests: ['T101', 'T102', 'T103', 'T104', 'T105'].map((id) => ({ id, name: id, package: 'pkg', file: 'pkg/test/sample.test.ts', line: 1, kind: 'unstructured', spec: null, problems: [] })),
  unnumbered: [],
  duplicates: [],
  unstructured: [],
});

describe('running tests', () => {
  const runner = () => createTestRunner({ appRoot, vitest, list });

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
    const traced = createTestRunner({ appRoot, vitest, list, graph: () => graph });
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
