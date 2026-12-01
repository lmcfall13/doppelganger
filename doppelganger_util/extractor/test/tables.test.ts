import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repoRoot, todoFixture } from '../src/config';
import { findTables } from '../src/tables';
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
