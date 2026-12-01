import { existsSync, mkdirSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { checkOutput, createAdapterHub, parseRowsArgs, type AdapterType } from '../src';
import { entryFor, linkTo, makeProject as project, withKit, writeFiles, writeManifest } from './helpers';

// Each case is read through an adapter script of the project's own, which hands its settings to
// the kit's SQLite reader, as the to-do app's database adapters do. Every run is a process.
vi.setConfig({ testTimeout: 60_000 });

const SCRIPTS = { 'database-schema': withKit('kit.sqliteSchema(kit.settings)'), 'database-rows': withKit('kit.sqliteRows(kit.settings)') };

function adapt(dir: string, type: keyof typeof SCRIPTS & AdapterType, settings: Record<string, unknown>) {
  writeFiles(dir, { [`.doppelganger/adapters/${type}.mjs`]: SCRIPTS[type] });
  writeManifest(dir, [entryFor(type, `adapters/${type}.mjs`, { settings })]);
  return createAdapterHub({ projectDir: dir });
}
const schema = (dir: string, settings: Record<string, unknown>) => adapt(dir, 'database-schema', settings).run('database-schema');

describe('the schema the SQL migrations make', () => {
  const MIGRATIONS = {
    'db/migrations/001_users.sql': 'CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT, age INT);',
    'db/migrations/002_todos.sql': 'CREATE TABLE todos (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, done BOOLEAN DEFAULT 0);\nCREATE INDEX todos_user ON todos(user_id);',
    // Applied in file-name order, so an ALTER later in the list changes what an earlier one made.
    'db/migrations/010_alter.sql': 'ALTER TABLE users ADD COLUMN nickname TEXT;\nALTER TABLE todos RENAME COLUMN done TO finished;',
  };

  it('applies them in order, and reads the result: columns, types, keys, references and nullability', async () => {
    const result = await schema(project(MIGRATIONS), { migrations: 'db/migrations' });
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(checkOutput('database-schema', result.output)).toEqual({ ok: true });
    expect(result.output.enforcedBy).toBe('database');
    expect(result.output.tables).toEqual([
      {
        name: 'todos',
        columns: [
          { name: 'id', type: 'INTEGER', nullable: false, key: 'primary' },
          { name: 'user_id', type: 'INTEGER', nullable: false, references: 'users.id' },
          { name: 'title', type: 'TEXT', nullable: false },
          { name: 'finished', type: 'BOOLEAN', nullable: true },
        ],
      },
      {
        name: 'users',
        columns: [
          { name: 'id', type: 'INTEGER', nullable: false, key: 'primary' },
          { name: 'email', type: 'TEXT', nullable: false, key: 'unique' },
          { name: 'name', type: 'TEXT', nullable: true },
          { name: 'age', type: 'INT', nullable: true },
          { name: 'nickname', type: 'TEXT', nullable: true },
        ],
      },
    ]);
  });

  it('writes nothing, in the project or anywhere else', async () => {
    const dir = project(MIGRATIONS);
    await schema(dir, { migrations: 'db/migrations' });
    expect(existsSync(path.join(dir, 'db', 'migrations', 'x.sqlite'))).toBe(false);
    expect(readdirOf(dir)).toEqual(['.doppelganger', 'db']);
  });

  it('takes several folders, in the order given', async () => {
    const dir = project({ 'a/1.sql': 'CREATE TABLE t (id INT);', 'b/1.sql': 'ALTER TABLE t ADD COLUMN extra TEXT;' });
    const result = await schema(dir, { migrations: ['a', 'b'] });
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(result.output.tables[0].columns.map((column) => column.name)).toEqual(['id', 'extra']);
  });

  it('is unavailable, with why, when a migration is code, because that would mean running the project', async () => {
    const result = await schema(project({ 'm/001.sql': 'CREATE TABLE a (id INT);', 'm/002_more.js': 'export default () => {}' }), { migrations: 'm' });
    expect(result).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('migrations written as code (002_more.js)') });
  });

  it('is unavailable when a migration does not apply, and names the file and the error', async () => {
    const result = await schema(project({ 'm/001.sql': 'CREATE TABLE a (id INT);', 'm/002.sql': 'ALTER TABLE nope ADD COLUMN x INT;' }), { migrations: 'm' });
    expect(result).toMatchObject({ status: 'unavailable', reason: expect.stringMatching(/m\/002\.sql can't be applied.*no such table/) });
  });

  // Where a refused migration would have written, had it been run.
  const pwned = path.join(tmpdir(), `dg-pwned-${process.pid}`).split(path.sep).join('/');

  it.each([
    ['ATTACH', `ATTACH DATABASE '${pwned}.db' AS x;`],
    ['VACUUM', `VACUUM INTO '${pwned}.db';`],
    ['LOAD_EXTENSION', "SELECT load_extension('evil');"],
    ['WRITEFILE', `SELECT writefile('${pwned}', 'x');`],
  ])('refuses a migration that uses %s, and does not run it', async (word, sql) => {
    const result = await schema(project({ 'm/001.sql': sql }), { migrations: 'm' });
    expect(result).toMatchObject({ status: 'unavailable', reason: expect.stringContaining(`uses ${word}`) });
    expect(existsSync(`${pwned}.db`)).toBe(false);
    expect(existsSync(pwned)).toBe(false);
  });

  it('stops a migration that never finishes', async () => {
    const dir = project({ 'm/001.sql': 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT count(*) FROM c;' });
    const started = Date.now();
    const result = await schema(dir, { migrations: 'm', timeoutMs: 700 });
    expect(result).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('took longer than') });
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('is unavailable for a folder with no sql, a folder outside the project, and one that is a link out', async () => {
    expect(await schema(project({ 'm/readme.md': 'x' }), { migrations: 'm' })).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('no .sql files') });
    expect(await schema(project(), { migrations: '../elsewhere' })).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('not a folder inside the project') });
    const out = project({ 'x.sql': 'CREATE TABLE a (id INT);' });
    const dir = project();
    linkTo(out, path.join(dir, 'link'));
    expect(await schema(dir, { migrations: 'link' })).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('not a folder inside the project') });
  });

  it('takes .sql files named one by one, in the order given, before any folder', async () => {
    const dir = project({ 'src/store/schema.sql': 'CREATE TABLE t (id INT);', 'src/store/more.sql': 'ALTER TABLE t ADD COLUMN extra TEXT;', 'm/1.sql': 'ALTER TABLE t ADD COLUMN last TEXT;' });
    const result = await schema(dir, { files: ['src/store/schema.sql', 'src/store/more.sql'], migrations: 'm' });
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(result.output.tables).toEqual([{ name: 't', columns: [{ name: 'id', type: 'INT', nullable: true }, { name: 'extra', type: 'TEXT', nullable: true }, { name: 'last', type: 'TEXT', nullable: true }] }]);
  });

  it('is unavailable for a named file that is not .sql, is not there, or is outside the project', async () => {
    const out = project({ 'x.sql': 'CREATE TABLE a (id INT);' });
    const dir = project({ 'db/schema.txt': 'CREATE TABLE a (id INT);', 'db/schema.sql': 'CREATE TABLE a (id INT);' });
    linkTo(out, path.join(dir, 'link'));
    for (const name of ['db/schema.txt', 'db/none.sql', 'db', `../${path.basename(out)}/x.sql`, 'link/x.sql']) {
      expect(await schema(dir, { files: [name] })).toEqual({ status: 'unavailable', type: 'database-schema', reason: `${name} is not a .sql file inside the project` });
    }
    expect((await schema(dir, { files: 'db/schema.sql' })).status).toBe('ok');
  });

  it('asks for settings it can\'t do without', async () => {
    const result = await schema(project(), {});
    expect(result).toMatchObject({ status: 'failed', message: expect.stringContaining('Say where the schema is: `migrations`') });
    expect((result as { message: string }).message).toContain('or `files`');
  });
});

function readdirOf(dir: string): string[] {
  return readdirSync(dir).sort();
}

describe('a page of rows', () => {
  function database(dir: string, file = 'data/app.sqlite') {
    mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    const db = new DatabaseSync(path.join(dir, file));
    db.exec(`CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT, blob BLOB, big INTEGER, note TEXT);
             CREATE TABLE "odd ""name" (n INTEGER);`);
    const insert = db.prepare('INSERT INTO todos (title, blob, big, note) VALUES (?, ?, ?, ?)');
    for (let i = 1; i <= 7; i++) insert.run(`todo ${i}`, i === 1 ? new Uint8Array([1, 2, 3]) : null, i === 2 ? 9007199254740993n : i, i === 3 ? null : 'n');
    db.close();
  }
  const rows = (dir: string, settings: Record<string, unknown>, ...args: string[]) => adapt(dir, 'database-rows', settings).run('database-rows', args);

  it('reads the columns, a page of rows, and how many there are in all', async () => {
    const dir = project();
    database(dir);
    const result = await rows(dir, { file: 'data/app.sqlite' }, '--table', 'todos', '--limit', '3', '--offset', '2');
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(checkOutput('database-rows', result.output)).toEqual({ ok: true });
    expect(result.output.columns).toEqual(['id', 'title', 'blob', 'big', 'note']);
    expect(result.output.total).toBe(7);
    expect(result.output.rows!.map((row) => row[0])).toEqual([3, 4, 5]);
    expect(result.output.rows![0]).toEqual([3, 'todo 3', null, 3, null]);
  });

  it('shows a blob by its size and a big integer without losing it', async () => {
    const dir = project();
    database(dir);
    const result = await rows(dir, { file: 'data/app.sqlite' }, '--table', 'todos', '--limit', '2', '--offset', '0');
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(result.output.rows![0][2]).toBe('<3 bytes>');
    expect(result.output.rows![1][3]).toBe('9007199254740993');
  });

  it('finds the most recently changed database in a folder', async () => {
    const dir = project();
    database(dir, 'data/old.sqlite');
    database(dir, 'data/new.db');
    utimesSync(path.join(dir, 'data/old.sqlite'), new Date(2020, 1, 1), new Date(2020, 1, 1));
    const db = new DatabaseSync(path.join(dir, 'data/new.db'));
    db.exec("INSERT INTO todos (title) VALUES ('only in the new one')");
    db.close();
    const result = await rows(dir, { dir: 'data' }, '--table', 'todos', '--limit', '1', '--offset', '7');
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    expect(result.output.total).toBe(8);
  });

  it('knows a table by the name the database gives it, even an odd one, and nothing else', async () => {
    const dir = project();
    database(dir);
    expect((await rows(dir, { file: 'data/app.sqlite' }, '--table', 'odd "name', '--limit', '5', '--offset', '0')).status).toBe('ok');
    for (const table of ['todos; DROP TABLE todos', 'todos" --', 'sqlite_schema', 'nope']) {
      const result = await rows(dir, { file: 'data/app.sqlite' }, '--table', table, '--limit', '5', '--offset', '0');
      expect(result).toMatchObject({ status: 'failed', message: expect.stringContaining('There is no table called') });
    }
    // Nothing was dropped.
    expect((await rows(dir, { file: 'data/app.sqlite' }, '--table', 'todos', '--limit', '1', '--offset', '0')).status).toBe('ok');
  });

  it('is unavailable until the database exists, and does not make one', async () => {
    const dir = project();
    const result = await rows(dir, { file: 'data/app.sqlite' }, '--table', 'todos', '--limit', '1', '--offset', '0');
    expect(result).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('no database file yet') });
    expect(existsSync(path.join(dir, 'data', 'app.sqlite'))).toBe(false);
  });

  it('does not read a file outside the project', async () => {
    const outside = project();
    database(outside, 'app.sqlite');
    const dir = project();
    linkTo(outside, path.join(dir, 'link'));
    expect(await rows(dir, { file: 'link/app.sqlite' }, '--table', 'todos', '--limit', '1', '--offset', '0')).toMatchObject({ status: 'unavailable' });
    expect(await rows(dir, { file: `../${path.basename(outside)}/app.sqlite` }, '--table', 'todos', '--limit', '1', '--offset', '0')).toMatchObject({ status: 'unavailable' });
    expect(await rows(dir, { dir: 'link' }, '--table', 'todos', '--limit', '1', '--offset', '0')).toMatchObject({ status: 'unavailable' });
  });

  it('asks where the database is, and for a table, a limit and an offset', async () => {
    const dir = project();
    database(dir);
    expect(await rows(dir, {}, '--table', 'todos', '--limit', '1', '--offset', '0')).toMatchObject({ status: 'failed', message: expect.stringContaining('settings.file, or settings.dir, must say where the database is') });
    expect(await rows(dir, { file: 'data/app.sqlite' }, '--table', 'todos')).toMatchObject({ status: 'failed', message: expect.stringContaining('Give --table <name> --limit <n> --offset <n>') });
  });
});

describe('the arguments for rows', () => {
  it('reads a table, a limit and an offset', () => {
    expect(parseRowsArgs(['--table', 'todos', '--limit', '50', '--offset', '100'])).toEqual({ table: 'todos', limit: 50, offset: 100 });
  });
  it.each([
    [[]],
    [['--table', 'a']],
    [['--limit', '5', '--table', 'a', '--offset', '0']],
    [['--table', 'a', '--limit', '0', '--offset', '0']],
    [['--table', 'a', '--limit', '501', '--offset', '0']],
    [['--table', 'a', '--limit', '5', '--offset', '-1']],
    [['--table', 'a', '--limit', '5e2', '--offset', '0']],
    [['--table', 'a', '--limit', '5', '--offset', '0', '--extra']],
    [['--table', 'a', '--limit', '1000000000000', '--offset', '0']],
  ])('refuses %j', (args) => {
    expect(() => parseRowsArgs(args)).toThrow();
  });
});
