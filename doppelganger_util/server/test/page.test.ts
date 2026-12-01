import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Graph, InteractionRoutes } from '@doppelganger/extractor/schema';
import { createApi } from '../src/api';
import { pageRoutes } from '../src/api/page';
import { createFeatureService } from '../src/featureView';
import { createGraphService } from '../src/graphService';
import { createHttpServer } from '../src/http';
import { createPageChannel } from '../src/pageChannel';
import { openDatabase } from '../src/store/db';
import { createSqliteFeatureStore } from '../src/store/features';

// Commands to the open Workstation page, such as show_feature, and node details.

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length > 0) cleanup.pop()!();
});

describe('the page channel', () => {
  it('answers null at once when no page is open', async () => {
    const channel = createPageChannel();
    expect(await channel.request({ type: 'show-feature', key: 'a' })).toBeNull();
  });

  it('sends a command with an ID and resolves with the first reply', async () => {
    const channel = createPageChannel();
    channel.connected(1);
    const sent: [string, unknown][] = [];
    channel.subscribe((event, text) => sent.push([event, JSON.parse(text)]));
    const pending = channel.request({ type: 'show-feature', key: 'a' });
    const [event, command] = sent[0] as [string, { id: string; type: string; key: string }];
    expect(event).toBe('command');
    expect(command).toMatchObject({ type: 'show-feature', key: 'a' });
    expect(channel.reply(command.id, { onScreen: 2 })).toBe(true);
    expect(channel.reply(command.id, { onScreen: 3 })).toBe(false);
    expect(await pending).toEqual({ onScreen: 2 });
  });

  it('gives up when no page answers in time', async () => {
    const channel = createPageChannel();
    channel.connected(1);
    expect(await channel.request({ type: 'show-feature', key: 'a' }, 20)).toBeNull();
  });
});

describe('the page and node routes', () => {
  const KEY = 'm/Row.tsx#Row/Pressable[Delete]/onPress';

  async function start() {
    const repoRoot = mkdtempSync(path.join(tmpdir(), 'dg-page-'));
    mkdirSync(path.join(repoRoot, 'app', 'server'), { recursive: true });
    writeFileSync(path.join(repoRoot, 'app', 'server', 'a.ts'), 'line 1\nfunction h() {\n  svc();\n}\nfunction svc() {}\n');
    const graph: Graph = {
      root: 'app',
      packages: ['server'],
      nodes: {
        h: { package: 'server', file: 'server/a.ts', lines: [2, 4], owner: null, role: 'handler', phase: 'request', entry: 'DELETE /todos/:id' },
        svc: { package: 'server', file: 'server/a.ts', lines: [5, 5], owner: null, role: 'plain', phase: 'request' },
        'database#todos.delete': { package: 'database', file: 'database/tables/todos', lines: [1, 1], owner: null, role: 'implements database', phase: 'request' },
      },
      calls: { h: ['svc'], svc: ['database#todos.delete'] },
      next: {},
      unresolved: {},
    };
    const interaction: InteractionRoutes = {
      handler: null, routes: ['DELETE /todos/:id'], unresolved: [], key: KEY, file: 'm/Row.tsx', line: 1,
      component: 'Row', element: 'Pressable', name: 'Delete', nameFrom: 'label', event: 'onPress', data: [],
    };
    const features = createFeatureService({ interactions: () => [interaction], store: createSqliteFeatureStore(openDatabase(':memory:'), 'todo-app') });
    const channel = createPageChannel();
    const tests = { list: () => ({ tests: [], unnumbered: [], duplicates: [], unstructured: [] }), run: async () => [] };
    const handle = createApi({
      features,
      tests,
      database: () => ({ file: 'x', missing: true, tables: [] }),
      routes: [pageRoutes({ channel, features, graph: () => graph, tableUse: () => ({ tables: { h: ['todos', 'users'], svc: ['todos'] }, writes: { svc: ['todos'] } }), repoRoot })],
    });
    const service = createGraphService({ build: () => '{}\n', outFile: path.join(repoRoot, 'graph.json'), log: () => {} });
    const server = createHttpServer(service, repoRoot, { handle, messages: channel });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const json = { 'content-type': 'application/json' };

  it('says no page is open when none is connected', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/page/show-feature`, { method: 'POST', headers: json, body: JSON.stringify({ key: KEY }) });
    expect(await res.json()).toMatchObject({ opened: false });
    expect((await fetch(`${base}/api/page/show-feature`, { method: 'POST', headers: json, body: JSON.stringify({ key: 'nope' }) })).status).toBe(404);
  });

  it('passes show-feature to a connected page and returns what it found', async () => {
    const base = await start();
    const controller = new AbortController();
    cleanup.push(() => controller.abort());
    const reader = (await fetch(`${base}/events`, { signal: controller.signal })).body!.getReader();
    await reader.read();

    const answer = fetch(`${base}/api/page/show-feature`, { method: 'POST', headers: json, body: JSON.stringify({ key: KEY }) });
    let text = '';
    while (!text.includes('event: command')) text += new TextDecoder().decode((await reader.read()).value);
    const command = JSON.parse(text.split('event: command\ndata: ')[1].split('\n')[0]);
    expect(command).toMatchObject({ type: 'show-feature', key: KEY });

    const reply = await fetch(`${base}/api/page/replies/${command.id}`, { method: 'POST', headers: json, body: JSON.stringify({ onScreen: 1 }) });
    expect(reply.status).toBe(200);
    expect(await (await answer).json()).toEqual({ opened: true, onScreen: 1 });
    expect((await fetch(`${base}/api/page/replies/${command.id}`, { method: 'POST', headers: json, body: '{}' })).status).toBe(404);
  });

  it('gives a node with its source, neighbours and features', async () => {
    const base = await start();
    const details = await (await fetch(`${base}/api/nodes/h`)).json();
    expect(details).toMatchObject({
      id: 'h',
      entry: 'DELETE /todos/:id',
      source: 'function h() {\n  svc();\n}',
      callers: [],
      callees: [{ id: 'svc', kind: 'calls' }],
      features: [KEY],
    });
    expect((await (await fetch(`${base}/api/nodes/svc`)).json()).callers).toEqual([{ id: 'h', kind: 'calls' }]);
    expect((await fetch(`${base}/api/nodes/nope`)).status).toBe(404);
  });

  it('describes a database node: its table and operation, and the functions that do it as its callers', async () => {
    const base = await start();
    const details = await (await fetch(`${base}/api/nodes/${encodeURIComponent('database#todos.delete')}`)).json();
    expect(details).toMatchObject({
      id: 'database#todos.delete',
      package: 'database',
      source: '',
      database: { table: 'todos', operation: 'delete' },
      callers: [{ id: 'svc', kind: 'calls' }],
      callees: [],
      features: [KEY],
    });
    expect(details.note).toContain('DELETE on the table todos');
    // A function has no such note.
    expect((await (await fetch(`${base}/api/nodes/svc`)).json()).database).toBeUndefined();
  });

  it('says which functions change a table and which only read it, with the routes that run them', async () => {
    const base = await start();
    expect(await (await fetch(`${base}/api/tables/use`)).json()).toEqual({
      changesKnown: true,
      tables: [{ table: 'todos', changedBy: 1, readBy: 1 }, { table: 'users', changedBy: 0, readBy: 1 }],
    });
    // Table names match in any case.
    expect(await (await fetch(`${base}/api/tables/TODOS/use`)).json()).toEqual({
      table: 'TODOS',
      changesKnown: true,
      changes: [{ function: 'svc', file: 'server/a.ts', lines: [5, 5], routes: ['DELETE /todos/:id'] }],
      reads: [{ function: 'h', file: 'server/a.ts', lines: [2, 4], routes: ['DELETE /todos/:id'] }],
    });
    expect(await (await fetch(`${base}/api/routes/use`)).json()).toEqual({
      changesKnown: true,
      routes: [{ route: 'DELETE /todos/:id', function: 'h', file: 'server/a.ts', lines: [2, 4], changes: ['todos'], reads: ['users'] }],
    });
    const missing = await fetch(`${base}/api/tables/nope/use`);
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toContain('Tables in use: todos, users');
  });
});
