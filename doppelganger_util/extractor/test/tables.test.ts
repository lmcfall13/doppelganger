import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repoRoot, todoFixture } from '../src/config';
import { findTables, findTableUse, operationsIn, tablesChangedIn } from '../src/tables';
import type { Graph, GraphNode } from '../src/schema';

const graph: Graph = JSON.parse(readFileSync(todoFixture.graphFile, 'utf8'));
const store = 'server/src/store/sqliteStore.ts#createSqliteStore.';

describe('the real todo app', () => {
  const tables = findTables({ repoRoot, root: todoFixture.root, packages: todoFixture.packages, graph });

  it('credits each store function with the table its SQL names, and nothing else', () => {
    expect(tables).toEqual({
      [`${store}findPasswordHash`]: ['users'],
      [`${store}findTodo`]: ['todos'],
      [`${store}findUserById`]: ['users'],
      [`${store}findUserByUsername`]: ['users'],
      [`${store}insertTodo`]: ['todos'],
      [`${store}insertUser`]: ['users'],
      [`${store}listTodosByOwner`]: ['todos'],
      [`${store}removeTodo`]: ['todos'],
      [`${store}setPasswordHash`]: ['users'],
      [`${store}updateTodo`]: ['todos'],
      // ALTER TABLE users ADD COLUMN …: changing a table's shape touches it too.
      'server/src/store/sqliteStore.ts#migrate': ['users'],
    });
  });
});

describe('the rules', () => {
  const fixtures = path.dirname(fileURLToPath(new URL('./fixtures/tables/', import.meta.url)));
  const node = (from: number, to: number): GraphNode => ({ package: 'pkg', file: 'pkg/src/store.ts', lines: [from, to], owner: null, role: 'plain', phase: 'request' });
  const stub: Graph = {
    root: '.',
    packages: ['pkg'],
    nodes: { 'store#makeStore': node(6, 13), 'store#joined': node(9, 9), 'store#template': node(10, 10), 'store#plain': node(11, 11) },
    calls: {},
    next: {},
    unresolved: {},
  };
  const tables = findTables({ repoRoot: fixtures, root: 'tables', packages: ['pkg'], graph: stub });

  it('reads every table a statement names, in any case and quoted, and credits the innermost function', () => {
    expect(tables).toEqual({ 'store#joined': ['other', 'things'], 'store#template': ['quoted'] });
  });

  it('ignores comments and strings that are not SQL statements', () => {
    expect(tables['store#makeStore']).toBeUndefined();
    expect(tables['store#plain']).toBeUndefined();
  });
});

describe('the tables a statement changes', () => {
  it.each([
    ['SELECT * FROM todos t JOIN users u ON u.id = t.owner', []],
    ['INSERT INTO todos(title) VALUES(?)', ['todos']],
    ['INSERT OR IGNORE INTO todos(title) SELECT title FROM drafts WHERE owner = ?', ['todos']],
    ['UPDATE accounts SET status = ? WHERE id IN (SELECT account_id FROM rounds)', ['accounts']],
    ['update or replace accounts set table_id = ?', ['accounts']],
    ['DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE name = ?)', ['sessions']],
    ['REPLACE INTO settings(key, value) VALUES(?, ?)', ['settings']],
    ['WITH gone AS (SELECT id FROM todos WHERE done = 1) DELETE FROM notes WHERE todo_id IN (SELECT id FROM gone)', ['notes']],
    ['ALTER TABLE users ADD COLUMN pin TEXT', ['users']],
    ['CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY)', ['audit']],
  ])('%s', (sql, changed) => {
    expect(tablesChangedIn(sql)).toEqual(changed);
  });

  it.each([
    ['SELECT * FROM todos t JOIN users u ON u.id = t.owner_id', { todos: ['select'], users: ['select'] }],
    ['INSERT INTO round_items(round_id, qty) VALUES(?, ?)', { round_items: ['insert'] }],
    ['INSERT OR IGNORE INTO todos(title) SELECT title FROM drafts WHERE owner = ?', { todos: ['insert'], drafts: ['select'] }],
    ['UPDATE accounts SET status = ? WHERE id IN (SELECT account_id FROM rounds)', { accounts: ['update'], rounds: ['select'] }],
    ['DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE name = ?)', { sessions: ['delete'], users: ['select'] }],
    ['REPLACE INTO settings(key, value) VALUES(?, ?)', { settings: ['insert'] }],
    ['INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', { settings: ['insert'] }],
    ['UPDATE todos SET done = 1 WHERE id IN (SELECT id FROM todos WHERE owner_id = ?)', { todos: ['select', 'update'] }],
    // A change to a table's shape is not an operation on its rows.
    ['CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY)', {}],
    ['ALTER TABLE users ADD COLUMN pin TEXT', {}],
  ])('says what %s does to each table', (sql, operations) => {
    expect(operationsIn(sql)).toEqual(operations);
  });

  it("says what each of the to-do app's store functions does to its tables", () => {
    const { operations, tables } = findTableUse({ repoRoot, root: todoFixture.root, packages: todoFixture.packages, graph });
    // Every table an operation names is one the function is credited with.
    for (const [id, mine] of Object.entries(operations)) expect(Object.keys(mine).every((table) => tables[id].includes(table))).toBe(true);
    const all = Object.values(operations).flatMap((mine) => Object.values(mine).flat());
    expect(new Set(all)).toEqual(new Set(['select', 'insert', 'update', 'delete']));
  });

  it("credits the to-do app's store functions with what they change, and no reader", () => {
    const graph: Graph = JSON.parse(readFileSync(todoFixture.graphFile, 'utf8'));
    const { writes } = findTableUse({ repoRoot, root: todoFixture.root, packages: todoFixture.packages, graph });
    const store = 'server/src/store/sqliteStore.ts#createSqliteStore.';
    expect(writes).toEqual({
      [`${store}insertTodo`]: ['todos'],
      [`${store}insertUser`]: ['users'],
      [`${store}removeTodo`]: ['todos'],
      [`${store}setPasswordHash`]: ['users'],
      [`${store}updateTodo`]: ['todos'],
      'server/src/store/sqliteStore.ts#migrate': ['users'],
    });
  });
});
