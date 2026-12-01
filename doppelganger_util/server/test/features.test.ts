import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Graph, GraphNode, InteractionRoutes } from '@doppelganger/extractor/schema';
import { createApi } from '../src/api';
import { buildFeatureView, createFeatureService } from '../src/featureView';
import { createGraphService } from '../src/graphService';
import { createHttpServer } from '../src/http';
import { TestRunBusy, UnknownTests } from '../src/miniAppTests';
import { nextId, openDatabase, schemaVersion } from '../src/store/db';
import { createKnowledgeStore } from '../src/store/knowledge';
import { createSqliteFeatureStore, seedFeatures } from '../src/store/features';
import { MIGRATIONS } from '../src/store/schema';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length > 0) cleanup.pop()!();
});

const tempFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'dg-features-')), 'features.json');
const memoryStore = () => createSqliteFeatureStore(openDatabase(':memory:'), 'todo-app');

const interaction = (key: string, routes: string[] = [], handler: string | null = null): InteractionRoutes => ({
  handler,
  routes,
  unresolved: [],
  key,
  file: 'mobile/src/A.tsx',
  line: 1,
  component: 'A',
  element: 'Button',
  name: 'Go',
  nameFrom: 'label',
  event: 'onPress',
  data: [],
});

describe('the database', () => {
  it('brings a new database to the latest schema version, and opens an existing one without change', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'store.sqlite');
    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    createSqliteFeatureStore(db, 'todo-app').update('a', { description: 'A' });
    db.close();
    const again = openDatabase(file);
    expect(schemaVersion(again)).toBe(MIGRATIONS.length);
    expect(createSqliteFeatureStore(again, 'todo-app').read().features.a.description).toBe('A');
    again.close();
  });

  it('hands out IDs that are never reused, counted per project', () => {
    const db = openDatabase(':memory:');
    createSqliteFeatureStore(db, 'todo-app');
    createSqliteFeatureStore(db, 'counter');
    expect([nextId(db, 'todo-app', 't'), nextId(db, 'todo-app', 't'), nextId(db, 'todo-app', 'p'), nextId(db, 'todo-app', 't')]).toEqual(['t1', 't2', 'p1', 't3']);
    expect(nextId(db, 'counter', 't')).toBe('t1');
  });

  it('moves a version 1 database, which held only the to-do app, into project todo-app', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'old.sqlite');
    const old = new DatabaseSync(file);
    old.exec(MIGRATIONS[0]);
    old.exec('PRAGMA user_version = 1');
    old.exec(`
      INSERT INTO feature (key, description, stage_titles) VALUES ('del', 'Delete a to-do', '{"t1":"Check it is yours"}');
      INSERT INTO glossary (id, stages, name) VALUES ('t1', '[]', 'Authorize'), ('t2', '["t1"]', 'Ownership rule');
      INSERT INTO annotation (feature_key, node_id, stage_id, part_id, is_key) VALUES ('del', 'server/a.ts#check', 't1', 't2', 1);
      INSERT INTO selection (id, feature_key, name, nodes) VALUES ('s1', 'del', 'Not found', '["server/a.ts#check"]');
      INSERT INTO proposal (id, feature_key, status) VALUES ('p1', 'del', 'approved');
      INSERT INTO sequence (name, next) VALUES ('t', 3), ('s', 2), ('p', 2);
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT id, name FROM project').all()).toEqual([{ id: 'todo-app', name: 'To-do app' }]);
    expect(createSqliteFeatureStore(db, 'todo-app').read().features.del.description).toBe('Delete a to-do');
    const store = createKnowledgeStore(db, 'todo-app');
    expect(store.glossary().map((term) => term.name)).toEqual(['Authorize', 'Ownership rule']);
    expect(store.titles('del').stageTitles).toEqual({ t1: 'Check it is yours' });
    expect(store.annotations('del')).toMatchObject([{ node: 'server/a.ts#check', stage: 't1', part: 't2', key: true }]);
    expect(store.selections('del').map((s) => s.id)).toEqual(['s1']);
    expect(store.proposals('del')).toMatchObject([{ id: 'p1', status: 'approved' }]);
    // The counters carry on, so an ID handed out before is not handed out again.
    expect(nextId(db, 'todo-app', 't')).toBe('t3');
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
    db.close();
    // The file as it was is kept beside it.
    const backup = new DatabaseSync(`${file}.v1.bak`);
    expect(schemaVersion(backup)).toBe(1);
    expect(backup.prepare('SELECT key FROM feature').all()).toEqual([{ key: 'del' }]);
    backup.close();
  });

  it('keeps only the links people drew when a version 2 database moves to version 3', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v2.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    old.exec(MIGRATIONS[0]);
    old.exec(MIGRATIONS[1]);
    old.exec('PRAGMA user_version = 2');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-20');
      INSERT INTO screen (project_id, name, title, status, created) VALUES
        ('todo-app', 'Todos', 'My todos', 'built', '2026-11-20'),
        ('todo-app', 'Stats', 'Stats', 'built', '2026-11-20'),
        ('todo-app', 'Login', 'Log in', 'built', '2026-11-20');
      INSERT INTO screen_link (project_id, from_screen, to_screen, status, created) VALUES
        ('todo-app', 'Todos', 'Stats', 'built', '2026-11-20'),
        ('todo-app', 'Login', 'Todos', 'proposed', '2026-11-20');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    // The link read from the code is gone; the one a person drew stays, with no status.
    expect(db.prepare('SELECT from_screen, to_screen FROM screen_link').all()).toEqual([{ from_screen: 'Login', to_screen: 'Todos' }]);
    expect((db.prepare('PRAGMA table_info(screen_link)').all() as { name: string }[]).map((column) => column.name)).not.toContain('status');
    expect(db.prepare('SELECT name FROM screen ORDER BY rowid').all()).toEqual([{ name: 'Todos' }, { name: 'Stats' }, { name: 'Login' }]);
    db.close();
    const backup = new DatabaseSync(`${file}.v2.bak`);
    expect(schemaVersion(backup)).toBe(2);
    backup.close();
  });

  it('adds the data tables when a version 3 database moves to version 4, keeping screens and links', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v3.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 3)) old.exec(migration);
    old.exec('PRAGMA user_version = 3');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-20');
      INSERT INTO screen (project_id, name, title, status, created) VALUES
        ('todo-app', 'Login', 'Log in', 'built', '2026-11-20'),
        ('todo-app', 'Todos', 'My todos', 'built', '2026-11-20');
      INSERT INTO screen_link (project_id, from_screen, to_screen, created) VALUES ('todo-app', 'Login', 'Todos', '2026-11-20');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT from_screen, to_screen FROM screen_link').all()).toEqual([{ from_screen: 'Login', to_screen: 'Todos' }]);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((table) => table.name);
    expect(tables).toEqual(expect.arrayContaining(['data_item', 'data_use', 'data_wire']));
    expect(tables).not.toContain('storage');
    db.close();
    const backup = new DatabaseSync(`${file}.v3.bak`);
    expect(schemaVersion(backup)).toBe(3);
    backup.close();
  });

  it('adds the annotations table when a version 4 database moves to version 5, keeping its rows', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v4.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 4)) old.exec(migration);
    old.exec('PRAGMA user_version = 4');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-24');
      INSERT INTO screen (project_id, name, title, status, created) VALUES ('todo-app', 'Login', 'Log in', 'built', '2026-11-24');
      INSERT INTO data_item (project_id, name, kind, created) VALUES ('todo-app', 'Session', 'app', '2026-11-24');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT name FROM screen').all()).toEqual([{ name: 'Login' }]);
    expect(db.prepare('SELECT name FROM data_item').all()).toEqual([{ name: 'Session' }]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM screen_annotation').get()).toEqual({ n: 0 });
    db.close();
    const backup = new DatabaseSync(`${file}.v4.bak`);
    expect(schemaVersion(backup)).toBe(4);
    backup.close();
  });

  it('adds the area fields to data items when a version 5 database moves to version 6, keeping each item', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v5.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 5)) old.exec(migration);
    old.exec('PRAGMA user_version = 5');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-25');
      INSERT INTO data_item (project_id, name, kind, description, created) VALUES ('todo-app', 'Session', 'app', 'the token', '2026-11-25');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT name, kind, description, area, condition FROM data_item').all()).toEqual([
      { name: 'Session', kind: 'app', description: 'the token', area: null, condition: '' },
    ]);
    expect(() => db.exec("UPDATE data_item SET area = 'wall'")).toThrow(/CHECK/);
    db.close();
  });

  it('adds the agent and brief tables when a version 6 database moves to version 7, keeping its rows', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v6.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 6)) old.exec(migration);
    old.exec('PRAGMA user_version = 6');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-26');
      INSERT INTO data_item (project_id, name, kind, area, condition, created) VALUES ('todo-app', 'Session', 'app', 'gate', 'signed in', '2026-11-26');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT name, area FROM data_item').all()).toEqual([{ name: 'Session', area: 'gate' }]);
    for (const table of ['agent_session', 'agent_edit', 'design_brief']) expect(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    expect(() => db.exec("INSERT INTO agent_session (project_id, session_id, role, created) VALUES ('todo-app', 's', 'helper', 'x')")).toThrow(/CHECK/);
    db.close();
  });

  it("adds design notes to screens when a version 7 database moves to version 8, keeping each screen", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v7.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 7)) old.exec(migration);
    old.exec('PRAGMA user_version = 7');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-26');
      INSERT INTO screen (project_id, name, title, status, description, description_from, created) VALUES ('todo-app', 'Stats', 'Stats', 'proposed', 'Your totals', 'person', '2026-11-26');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT name, description, design_notes FROM screen').all()).toEqual([{ name: 'Stats', description: 'Your totals', design_notes: '' }]);
    db.close();
  });

  it('marks every link as recorded, not suggested, when a version 8 database moves to version 9', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v8.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 8)) old.exec(migration);
    old.exec('PRAGMA user_version = 8');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-26');
      INSERT INTO screen (project_id, name, title, status, created) VALUES ('todo-app', 'Login', 'Log in', 'built', '2026-11-26'), ('todo-app', 'Todos', 'My todos', 'built', '2026-11-26');
      INSERT INTO screen_link (project_id, from_screen, to_screen, created) VALUES ('todo-app', 'Login', 'Todos', '2026-11-26');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT from_screen, to_screen, label, suggested FROM screen_link').all()).toEqual([{ from_screen: 'Login', to_screen: 'Todos', label: '', suggested: 0 }]);
    db.close();
  });

  it('keeps every scope, belonging to no feature, when a version 9 database moves to version 10', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'dg-db-')), 'v9.sqlite');
    const old = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    for (const migration of MIGRATIONS.slice(0, 9)) old.exec(migration);
    old.exec('PRAGMA user_version = 9');
    old.exec(`
      INSERT INTO project (id, name, created) VALUES ('todo-app', 'To-do app', '2026-11-26');
      INSERT INTO scope (project_id, id, title, nodes, created) VALUES ('todo-app', 'sc1', 'Build Stats', '["svc"]', '2026-11-26');
    `);
    old.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(10);
    expect(createKnowledgeStore(db, 'todo-app').scopes()).toEqual([{ id: 'sc1', title: 'Build Stats', nodes: ['svc'], screen: null, feature: null, created: '2026-11-26' }]);
    db.close();
  });

  it("keeps each project's rows apart", () => {
    const db = openDatabase(':memory:');
    const todo = createKnowledgeStore(db, 'todo-app');
    const counter = createKnowledgeStore(db, 'counter');
    createSqliteFeatureStore(db, 'todo-app').update('same-key', { description: 'To-do' });
    createSqliteFeatureStore(db, 'counter').update('same-key', { description: 'Counter' });
    const term = todo.addTerm({ name: 'Authorize', explanation: '', stages: [] });
    expect(counter.addTerm({ name: 'Count', explanation: '', stages: [] }).id).toBe(term.id);
    expect(todo.glossary().map((t) => t.name)).toEqual(['Authorize']);
    expect(counter.glossary().map((t) => t.name)).toEqual(['Count']);
    expect(createSqliteFeatureStore(db, 'counter').read().features['same-key'].description).toBe('Counter');
    counter.removeTerm(term.id);
    expect(todo.glossary().map((t) => t.name)).toEqual(['Authorize']);
  });
});

describe('the feature store', () => {
  it('creates a record with defaults', () => {
    const store = memoryStore();
    expect(store.read()).toEqual({ features: {} });
    store.update('b', { description: 'B' });
    store.update('a', { tests: ['T001'], layout: { z: { x: 1, y: 2 } } });
    expect(store.read().features).toEqual({
      a: { description: '', tests: ['T001'], layout: { z: { x: 1, y: 2 } } },
      b: { description: 'B', tests: [], layout: {} },
    });
  });

  it('fills an empty database from the seed once, and never writes the seed', () => {
    const seed = tempFile();
    writeFileSync(seed, JSON.stringify({ features: { a: { description: 'A', tests: ['T001'], layout: {} } } }));
    const before = statSync(seed).mtimeMs;
    const db = openDatabase(':memory:');
    expect(seedFeatures(db, 'todo-app', seed)).toBe(1);
    const store = createSqliteFeatureStore(db, 'todo-app');
    expect(store.read().features.a).toEqual({ description: 'A', tests: ['T001'], layout: {} });

    store.update('a', { description: 'Changed' });
    expect(seedFeatures(db, 'todo-app', seed)).toBe(0);
    expect(store.read().features.a.description).toBe('Changed');
    expect(JSON.parse(readFileSync(seed, 'utf8')).features.a.description).toBe('A');
    expect(statSync(seed).mtimeMs).toBe(before);
  });

  it('starts empty when there is no seed', () => {
    const db = openDatabase(':memory:');
    expect(seedFeatures(db, 'todo-app', path.join(tmpdir(), 'no-such-features.json'))).toBe(0);
    expect(createSqliteFeatureStore(db, 'todo-app').read()).toEqual({ features: {} });
  });

  it('leaves other records and other fields alone', () => {
    const store = memoryStore();
    store.update('a', { description: 'A', tests: ['T001'] });
    store.update('b', { description: 'B' });
    store.update('a', { layout: { n: { x: 1, y: 2 } } });
    expect(store.read().features).toEqual({
      a: { description: 'A', tests: ['T001'], layout: { n: { x: 1, y: 2 } } },
      b: { description: 'B', tests: [], layout: {} },
    });
  });
});

describe('the feature view', () => {
  it('marks each feature current, new or stale, and keeps stale records', () => {
    const view = buildFeatureView([interaction('saved'), interaction('fresh')], {
      features: {
        saved: { description: 'Saved', tests: [], layout: {} },
        gone: { description: 'Gone', tests: ['T001'], layout: {} },
      },
    });
    expect(view.map((feature) => [feature.key, feature.status, feature.description])).toEqual([
      ['fresh', 'new', ''],
      ['gone', 'stale', 'Gone'],
      ['saved', 'current', 'Saved'],
    ]);
    expect(view[1].triggers).toEqual([]);
    expect(view[1].tests).toEqual(['T001']);
  });

  it('makes interactions that run the same named function one feature, keyed by that function', () => {
    const handler = 'mobile/src/Login.tsx#Login.submit';
    const view = buildFeatureView(
      [
        interaction('mobile/src/Login.tsx#Login/TextInput[Username]/onSubmitEditing', ['POST /login', 'GET /todos'], handler),
        interaction('mobile/src/Login.tsx#Login/Button[Log in]/onPress', ['POST /login', 'GET /todos'], handler),
        interaction('mobile/src/Row.tsx#Row/Pressable[Delete]/onPress', ['DELETE /todos/:id']),
      ],
      { features: { [handler]: { description: 'Log in', tests: ['T001'], layout: {} } } },
    );
    expect(view.map((feature) => feature.key)).toEqual([handler, 'mobile/src/Row.tsx#Row/Pressable[Delete]/onPress']);
    expect(view[0]).toMatchObject({ status: 'current', handler, description: 'Log in', routes: ['GET /todos', 'POST /login'] });
    expect(view[0].triggers.map((trigger) => trigger.key)).toEqual([
      'mobile/src/Login.tsx#Login/Button[Log in]/onPress',
      'mobile/src/Login.tsx#Login/TextInput[Username]/onSubmitEditing',
    ]);
    expect(Object.keys(view[0].triggers[0]).sort()).toEqual(['component', 'data', 'element', 'event', 'file', 'key', 'line', 'name', 'nameFrom']);
    expect(view[1]).toMatchObject({ status: 'new', handler: null });
  });

  it("works out a feature's tables from the functions in its subgraph", () => {
    const node = (entry?: string): GraphNode => ({ package: 'server', file: 'a', lines: [1, 2], owner: null, role: entry ? 'handler' : 'plain', phase: 'request', ...(entry ? { entry } : {}) });
    const graph: Graph = {
      root: 'app',
      packages: ['server'],
      nodes: { list: node('GET /todos'), owner: node(), read: node(), unrelated: node() },
      calls: { list: ['owner'], owner: ['read'] },
      next: {},
      unresolved: {},
    };
    const tables = { read: ['todos'], owner: ['users'], unrelated: ['secrets'] };
    const view = buildFeatureView([interaction('a', ['GET /todos']), interaction('b')], { features: {} }, { graph, tables });
    expect(view[0].tables).toEqual(['todos', 'users']);
    expect(view[1].tables).toEqual([]);
  });

  it('computes routes from the source, and never stores them, even from an old seed', () => {
    const seed = tempFile();
    writeFileSync(seed, JSON.stringify({ features: { a: { description: 'A', routes: ['GET /old'], tests: [], layout: {} } } }));
    const db = openDatabase(':memory:');
    seedFeatures(db, 'todo-app', seed);
    const store = createSqliteFeatureStore(db, 'todo-app');
    const service = createFeatureService({ interactions: () => [interaction('a', ['GET /new'])], store });
    expect(service.view()[0].routes).toEqual(['GET /new']);
    service.update('a', { description: 'Changed' });
    expect(JSON.stringify(store.read())).not.toContain('routes');
  });

  it('gives a stale feature no routes', () => {
    const view = buildFeatureView([], { features: { gone: { description: '', tests: [], layout: {} } } });
    expect(view[0]).toMatchObject({ status: 'stale', routes: [], unresolved: [] });
  });

  it('tells subscribers only when the view changes', () => {
    const service = createFeatureService({ interactions: () => [interaction('a')], store: memoryStore() });
    const seen: string[] = [];
    cleanup.push(service.subscribe((json) => seen.push(json)));

    service.refresh();
    expect(seen).toEqual([]);
    service.update('a', { description: 'Now it has one' });
    expect(seen).toHaveLength(1);
  });

  it('keeps the last good interactions when the source fails to parse', () => {
    let broken = false;
    const service = createFeatureService({
      interactions: () => {
        if (broken) throw new Error('mid-edit');
        return [interaction('a')];
      },
      store: memoryStore(),
      log: () => {},
    });
    broken = true;
    service.refresh();
    expect(service.view()[0].status).toBe('new');
  });
});

describe('the API', () => {
  async function start() {
    const file = tempFile();
    const store = memoryStore();
    const features = createFeatureService({ interactions: () => [interaction('m/A.tsx#A/Button[Go]/onPress', ['GET /todos'])], store });
    const outFile = path.join(path.dirname(file), 'graph.json');
    const service = createGraphService({ build: () => '{}\n', outFile, log: () => {} });
    const tests = {
      list: () => ({
        tests: [{ id: 'T001', name: 'a', package: 'p', file: 'f', line: 1, kind: 'unstructured' as const, spec: null, problems: [] }],
        unnumbered: [],
        duplicates: [],
        unstructured: [],
      }),
      run: async (ids: string[]) => {
        if (ids.includes('T999')) throw new UnknownTests('No test numbered T999');
        if (ids.includes('T500')) throw new TestRunBusy('Tests are already running');
        return ids.map((id) => ({ id, status: 'passed' as const, durationMs: 1 }));
      },
    };
    const database = () => ({ file: 'x', missing: true, tables: [] });
    const handle = createApi({ features, tests, database, pagePorts: [4001] });
    const server = createHttpServer(service, path.dirname(file), { handle, streams: [{ event: 'features', current: features.current, subscribe: features.subscribe }] });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    const port = (server.address() as AddressInfo).port;
    return { base: `http://127.0.0.1:${port}`, port, store };
  }

  const key = encodeURIComponent('m/A.tsx#A/Button[Go]/onPress');
  const json = { 'content-type': 'application/json' };

  it('lists features and saves a change', async () => {
    const { base, store } = await start();
    const before = await (await fetch(`${base}/api/features`)).json();
    expect(before[0].status).toBe('new');

    const res = await fetch(`${base}/api/features/${key}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ description: 'Go', tests: ['T001'] }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'current', description: 'Go', routes: ['GET /todos'], tests: ['T001'] });
    expect(store.read().features['m/A.tsx#A/Button[Go]/onPress'].description).toBe('Go');
  });

  it.each([
    ['an unknown test', { tests: ['T999'] }, 400],
    ['routes, which are computed and never stored', { routes: ['GET /todos'] }, 400],
    ['an unknown field', { owner: 'x' }, 400],
    ['a bad layout', { layout: { a: { x: 'no' } } }, 400],
  ])('rejects %s', async (_name, body, status) => {
    const { base } = await start();
    const res = await fetch(`${base}/api/features/${key}`, { method: 'PATCH', headers: json, body: JSON.stringify(body) });
    expect(res.status).toBe(status);
  });

  it('rejects a key that is not a feature', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/features/nope`, { method: 'PATCH', headers: json, body: '{}' });
    expect(res.status).toBe(404);
  });

  it('rejects a write from another origin but allows the page and local tools', async () => {
    const { base, port } = await start();
    const patch = (origin?: string) =>
      fetch(`${base}/api/features/${key}`, {
        method: 'PATCH',
        headers: { ...json, ...(origin ? { origin } : {}) },
        body: '{}',
      });
    expect((await patch('https://evil.example')).status).toBe(403);
    expect((await patch('http://localhost:9999')).status).toBe(403);
    expect((await patch(`http://localhost:${port}`)).status).toBe(200);
    expect((await patch('http://localhost:4001')).status).toBe(200);
    expect((await patch()).status).toBe(200);
  });

  it('rejects a write that is not JSON', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/features/${key}`, { method: 'PATCH', headers: { 'content-type': 'text/plain' }, body: '{}' });
    expect(res.status).toBe(415);
  });

  it('rejects a Host other than this machine', async () => {
    const { port } = await start();
    const { request } = await import('node:http');
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/api/features', headers: { host: 'evil.example' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });

  it('runs tests by number and returns the results', async () => {
    const { base } = await start();
    const run = (ids: unknown) => fetch(`${base}/api/tests/run`, { method: 'POST', headers: json, body: JSON.stringify({ ids }) });
    expect(await (await run(['T001'])).json()).toEqual({ results: [{ id: 'T001', status: 'passed', durationMs: 1 }] });
    expect((await run(['T999'])).status).toBe(400);
    expect((await run(['T500'])).status).toBe(409);
    expect((await run([])).status).toBe(400);
    expect((await run('T001')).status).toBe(400);
  });

  it('lists tests and shows the database', async () => {
    const { base } = await start();
    expect((await (await fetch(`${base}/api/tests`)).json()).tests[0].id).toBe('T001');
    expect((await (await fetch(`${base}/api/database`)).json()).missing).toBe(true);
  });

  it('rejects a test run from another origin', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/tests/run`, {
      method: 'POST',
      headers: { ...json, origin: 'https://evil.example' },
      body: JSON.stringify({ ids: ['T001'] }),
    });
    expect(res.status).toBe(403);
  });

  it('sends the graph first, then the features, over server-sent events', async () => {
    const { base } = await start();
    const controller = new AbortController();
    cleanup.push(() => controller.abort());
    const res = await fetch(`${base}/events`, { signal: controller.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!text.includes('event: features')) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    expect(text.indexOf('event: graph')).toBeLessThan(text.indexOf('event: features'));
  });
});
