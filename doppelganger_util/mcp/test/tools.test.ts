import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiClient } from '../src/client';
import { createDoppelgangerServer, explainReminder } from '../src/tools';

// Each tool makes the right call to Doppelganger's API. The API's own rules are
// tested in the server package; here a stand-in API records what it was sent.

interface Seen {
  method: string;
  path: string;
  body: unknown;
}

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (cleanup.length > 0) await cleanup.pop()!();
});

async function connect(answer: (seen: Seen) => { status?: number; body: unknown } = () => ({ body: { ok: true } })) {
  const seen: Seen[] = [];
  const http = createServer(async (req: IncomingMessage, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const request = { method: req.method ?? 'GET', path: req.url ?? '/', body: text ? JSON.parse(text) : undefined };
    seen.push(request);
    const reply = answer(request);
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  cleanup.push(() => new Promise<void>((resolve) => http.close(() => resolve())));

  const server = createDoppelgangerServer(createApiClient(`http://127.0.0.1:${(http.address() as AddressInfo).port}`));
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  cleanup.push(() => client.close());
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: result.isError ?? false, text: result.content[0].text };
  };
  return { client, call, seen };
}

const FEATURE = 'mobile/src/components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress';
const NODE = "server/src/routes/todoRoutes.ts#todoRoutes.delete('/:id')";
const enc = encodeURIComponent;

describe('the Doppelganger MCP server', () => {
  it('offers the tools the spec lists', async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      'adaptation_status', 'annotate', 'cancel_proposal', 'check_tests', 'finish_adaptation', 'get_feature', 'get_glossary', 'get_node', 'glossary_add', 'glossary_remove',
      'glossary_update', 'install_project', 'list_adapters', 'list_features', 'list_routes', 'list_tests', 'log_change', 'propose', 'propose_adaptation', 'run_adapter', 'run_tests', 'select',
      'set_feature', 'set_scope', 'set_title', 'show_feature', 'table_use',
    ]);
  });

  it.each([
    ['get_node', { id: NODE }, 'GET', `/api/nodes/${enc(NODE)}`, undefined],
    ['list_tests', {}, 'GET', '/api/tests', undefined],
    ['table_use', {}, 'GET', '/api/tables/use', undefined],
    ['table_use', { table: 'accounts' }, 'GET', '/api/tables/accounts/use', undefined],
    ['run_tests', { ids: ['T001'] }, 'POST', '/api/tests/run', { ids: ['T001'] }],
    ['list_adapters', {}, 'GET', '/api/adapters', undefined],
    ['adaptation_status', {}, 'GET', '/api/adaptation', undefined],
    ['install_project', {}, 'POST', '/api/adaptation/install', undefined],
    ['check_tests', { when: 'before' }, 'POST', '/api/adaptation/baseline', undefined],
    ['check_tests', { when: 'after' }, 'POST', '/api/adaptation/verify', undefined],
    ['finish_adaptation', { summary: 'Read the routes and the schema; the buttons that call context functions are unresolved.' }, 'POST', '/api/adaptation/finish', { summary: 'Read the routes and the schema; the buttons that call context functions are unresolved.' }],
    ['propose_adaptation', { lines: [{ summary: 'Number the 43 server tests T001 to T043', details: ['server/src/__tests__/todo.test.ts'] }] }, 'POST', '/api/adaptation/plan', { lines: [{ summary: 'Number the 43 server tests T001 to T043', details: ['server/src/__tests__/todo.test.ts'] }] }],
    ['log_change', { adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number the tests' }, 'POST', '/api/adaptation/log', { adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number the tests' }],
    ['run_adapter', { type: 'routes' }, 'POST', '/api/adapters/routes/run', {}],
    ['run_adapter', { type: 'database-rows', args: ['--table', 'todos'], full: true }, 'POST', '/api/adapters/database-rows/run', { args: ['--table', 'todos'], full: true }],
    ['get_glossary', {}, 'GET', '/api/glossary', undefined],
    ['set_feature', { key: FEATURE, description: 'Delete a to-do' }, 'PATCH', `/api/features/${enc(FEATURE)}`, { description: 'Delete a to-do' }],
    ['glossary_add', { name: 'Ownership rule', explanation: 'Only the owner may', stages: ['t2'] }, 'POST', '/api/glossary', { name: 'Ownership rule', explanation: 'Only the owner may', stages: ['t2'] }],
    ['glossary_update', { id: 't2', explanation: 'Checking they may' }, 'PATCH', '/api/glossary/t2', { explanation: 'Checking they may' }],
    ['glossary_remove', { id: 't9' }, 'DELETE', '/api/glossary/t9', undefined],
    ['annotate', { feature: FEATURE, node: NODE, stage: 't3', part: 't7', key: true }, 'PUT', `/api/features/${enc(FEATURE)}/annotations/${enc(NODE)}`, { stage: 't3', part: 't7', key: true }],
    ['set_title', { feature: FEATURE, term: 't3', title: 'Delete it' }, 'PUT', `/api/features/${enc(FEATURE)}/titles/t3`, { title: 'Delete it' }],
    ['select', { feature: FEATURE, name: 'Not found', nodes: [NODE] }, 'POST', `/api/features/${enc(FEATURE)}/selections`, { name: 'Not found', nodes: [NODE] }],
    ['select', { id: 's1', text: 'The to-do is missing' }, 'PATCH', '/api/selections/s1', { text: 'The to-do is missing' }],
    ['select', { id: 's1', remove: true }, 'DELETE', '/api/selections/s1', undefined],
    ['cancel_proposal', { id: 'p1' }, 'POST', '/api/proposals/p1/cancel', undefined],
  ])('%s sends %s', async (tool, args, method, path, body) => {
    const { call, seen } = await connect();
    expect((await call(tool, args)).isError).toBe(false);
    expect(seen).toEqual([{ method, path, body }]);
  });

  it('list_features lists each feature briefly, and only the ones that mention a word when asked', async () => {
    const feature = (key: string, name: string, routes: string[], tables: string[]) => ({
      key,
      description: '',
      status: 'new',
      routes,
      tables,
      tests: [],
      unresolved: [],
      layout: { a: { x: 1, y: 2 } },
      handler: null,
      triggers: [{ key, file: 'app/src/Pay.tsx', line: 12, component: 'Pay', element: 'AppButton', name, nameFrom: 'label', event: 'onPress', data: [] }],
    });
    const all = [feature('app/src/Pay.tsx#Pay/AppButton[Charge]/onPress', 'Charge', ['POST /accounts/:id/charge'], ['invoices', 'payments']), feature('app/src/Pay.tsx#Pay/AppButton[Back]/onPress', 'Back', [], [])];
    const { call, seen } = await connect(() => ({ body: all }));

    const everything = JSON.parse((await call('list_features')).text);
    expect(seen).toEqual([{ method: 'GET', path: '/api/features', body: undefined }]);
    expect(everything).toMatchObject({ shown: 2, of: 2 });
    expect(everything.features[0]).toEqual({
      key: 'app/src/Pay.tsx#Pay/AppButton[Charge]/onPress',
      status: 'new',
      triggers: ['Pay: AppButton "Charge" onPress (app/src/Pay.tsx:12)'],
      routes: ['POST /accounts/:id/charge'],
      tables: ['invoices', 'payments'],
    });

    const some = JSON.parse((await call('list_features', { about: 'PAYMENTS' })).text);
    expect(some).toMatchObject({ shown: 1, of: 2 });
    expect(some.features[0].key).toContain('[Charge]');
    expect(JSON.parse((await call('list_features', { about: 'refund' })).text)).toMatchObject({ shown: 0, of: 2, note: expect.stringContaining('refund') });
  });

  it('propose passes added and removed nodes and edges through', async () => {
    const { call, seen } = await connect();
    const nodes = [{ change: 'add', name: 'validateTitle', file: 'server/src/services/todoService.ts' }, { change: 'remove', id: NODE }];
    const edges = [{ from: NODE, to: 'server/src/services/todoService.ts#validateTitle', kind: 'calls', change: 'add' }];
    await call('propose', { feature: FEATURE, nodes, edges });
    expect(seen[0]).toEqual({ method: 'POST', path: `/api/features/${enc(FEATURE)}/proposals`, body: { nodes, edges } });
  });

  it('propose goes over a scope instead of a feature, and needs exactly one', async () => {
    const { call, seen } = await connect();
    const nodes = [{ change: 'add', name: 'countTodos', file: 'server/src/services/todoService.ts' }];
    await call('propose', { scope: 'sc1', nodes });
    expect(seen[0]).toEqual({ method: 'POST', path: '/api/scopes/sc1/proposals', body: { nodes } });
    expect((await call('propose', { nodes })).isError).toBe(true);
    expect((await call('propose', { feature: FEATURE, scope: 'sc1', nodes })).isError).toBe(true);
    expect(seen).toHaveLength(1);
  });

  it('set_scope saves the scope, then opens it on the page', async () => {
    const { call, seen } = await connect(({ path }) => (path === '/api/scopes' ? { body: { id: 'sc2', title: 'Build Stats', nodes: [NODE], screen: 'Stats' } } : { body: { opened: true } }));
    const result = JSON.parse((await call('set_scope', { title: 'Build Stats', nodes: [NODE], screen: 'Stats' })).text);
    expect(seen).toEqual([
      { method: 'POST', path: '/api/scopes', body: { title: 'Build Stats', nodes: [NODE], screen: 'Stats' } },
      { method: 'POST', path: '/api/page/show-scope', body: { scope: 'sc2' } },
    ]);
    expect(result).toEqual({ id: 'sc2', title: 'Build Stats', nodes: [NODE], screen: 'Stats', opened: true });
  });

  it('set_scope passes on the feature the scope belongs to', async () => {
    const { call, seen } = await connect(({ path }) => (path === '/api/scopes' ? { body: { id: 'sc3' } } : { body: { opened: true } }));
    await call('set_scope', { title: 'Same rows', nodes: [NODE], feature: 'm/Row.tsx#Row/Pressable[Delete]/onPress' });
    expect(seen[0]).toEqual({ method: 'POST', path: '/api/scopes', body: { title: 'Same rows', nodes: [NODE], feature: 'm/Row.tsx#Row/Pressable[Delete]/onPress' } });
  });

  it('set_scope stays in the feature open on the page, and says what is left to explain there', async () => {
    const OPEN = 'm/Row.tsx#Row/Pressable[Delete]/onPress';
    const { call, seen } = await connect(({ path }) => {
      if (path === '/api/scopes') return { body: { id: 'sc4', title: 'Same rows', nodes: [NODE, 'database#todos.delete'], feature: null } };
      if (path === '/api/page/show-scope') return { body: { opened: true, feature: OPEN } };
      return { body: { id: 'sc4', title: 'Same rows', nodes: [NODE, 'database#todos.delete'], feature: OPEN, unexplained: ['database#todos.delete'] } };
    });
    const result = JSON.parse((await call('set_scope', { title: 'Same rows', nodes: [NODE, 'database#todos.delete'] })).text);
    expect(seen).toEqual([
      { method: 'POST', path: '/api/scopes', body: { title: 'Same rows', nodes: [NODE, 'database#todos.delete'] } },
      { method: 'POST', path: '/api/page/show-scope', body: { scope: 'sc4', stay: true } },
      { method: 'POST', path: '/api/scopes/sc4/feature', body: { feature: OPEN } },
    ]);
    expect(result).toMatchObject({ id: 'sc4', feature: OPEN, opened: true });
    expect(result.explainNext).toContain('database#todos.delete');
    expect(result.explainNext).toContain('annotate');
  });

  it('set_scope leaves a scope alone when asked, when it is for a screen, or when no feature is open', async () => {
    const answer = ({ path }: { path: string }) => (path === '/api/scopes' ? { body: { id: 'sc5', feature: null } } : { body: { opened: true, feature: 'some#feature' } });
    const alone = await connect(answer);
    await alone.call('set_scope', { title: 'New work', nodes: [NODE], alone: true });
    expect(alone.seen.map((request) => request.path)).toEqual(['/api/scopes', '/api/page/show-scope']);
    expect(alone.seen[1].body).toEqual({ scope: 'sc5' });

    const none = await connect(({ path }) => (path === '/api/scopes' ? { body: { id: 'sc6', feature: null } } : { body: { opened: true } }));
    const result = JSON.parse((await none.call('set_scope', { title: 'Nothing open', nodes: [NODE] })).text);
    expect(none.seen.map((request) => request.path)).toEqual(['/api/scopes', '/api/page/show-scope']);
    expect(result.explainNext).toBeUndefined();
  });

  it('get_feature joins the feature and its explanation', async () => {
    const { call } = await connect(({ path }) =>
      path === '/api/features' ? { body: [{ key: FEATURE, description: 'Delete a to-do' }] } : { body: { annotations: [], unexplained: [NODE] } },
    );
    const feature = JSON.parse((await call('get_feature', { key: FEATURE })).text);
    expect(feature).toEqual({
      explainFirst: expect.stringContaining('1 function with no stage and part yet'),
      key: FEATURE,
      description: 'Delete a to-do',
      explanation: { annotations: [], unexplained: [NODE] },
    });
    expect(Object.keys(feature)[0]).toBe('explainFirst');
    expect((await call('get_feature', { key: 'nope' })).isError).toBe(true);
  });

  it('show_feature opens the feature, then says whether it needs explaining', async () => {
    const explained = { annotations: [{ status: 'ok' }], unexplained: [] };
    let explanation: object = { annotations: [], unexplained: [NODE] };
    const { call, seen } = await connect(({ path }) => (path === '/api/page/show-feature' ? { body: { opened: true, onScreen: 1 } } : { body: explanation }));
    const first = JSON.parse((await call('show_feature', { key: FEATURE })).text);
    expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /api/page/show-feature', `GET /api/features/${enc(FEATURE)}/explanation`]);
    expect(seen[0].body).toEqual({ key: FEATURE });
    expect(first).toEqual({ explainFirst: expect.stringContaining('Explain it before you answer'), opened: true, onScreen: 1 });
    explanation = explained;
    expect(JSON.parse((await call('show_feature', { key: FEATURE })).text)).toEqual({ opened: true, onScreen: 1 });
  });

  it("returns the server's message when a rule is broken, and refuses bad input before calling", async () => {
    const { call, seen } = await connect(() => ({ status: 400, body: { error: 'Ownership rule (t7) is not a part of Identify (t1) in the glossary' } }));
    expect(await call('annotate', { feature: FEATURE, node: NODE, stage: 't1', part: 't7' })).toEqual({
      isError: true,
      text: '400: Ownership rule (t7) is not a part of Identify (t1) in the glossary',
    });
    expect((await call('select', { name: 'No feature' })).isError).toBe(true);
    expect((await call('run_tests', { ids: [] })).isError).toBe(true);
    expect((await call('run_adapter', { type: 'telepathy' })).isError).toBe(true);
    expect((await call('log_change', { adapter: 'tests', files: [], reason: 'x' })).isError).toBe(true);
    expect((await call('propose_adaptation', { lines: [] })).isError).toBe(true);
    expect((await call('check_tests', { when: 'during' })).isError).toBe(true);
    expect((await call('finish_adaptation', {})).isError).toBe(true);
    expect(seen).toHaveLength(1);
  });
});

describe('the explain-first reminder', () => {
  it('is quiet for a feature that is explained, or has nothing to explain', () => {
    expect(explainReminder({ annotations: [{ status: 'ok' }, { status: 'stale' }], unexplained: [] })).toBeNull();
    expect(explainReminder({ annotations: [], unexplained: [] })).toBeNull();
  });

  it('names what is missing and what to do, for new functions and for changed code', () => {
    expect(explainReminder({ annotations: [], unexplained: ['a', 'b'] })).toBe(
      'This feature is not fully explained: 2 functions with no stage and part yet. Explain it before you answer: read get_glossary and add a term only when nothing fits, then annotate each function in explanation.unexplained with one stage and one part, then set_title for each stage the feature uses.',
    );
    const changed = explainReminder({ annotations: [{ status: 'check' }], unexplained: [] })!;
    expect(changed).toContain('1 explanation marked check because the code changed');
    expect(changed).toContain('read the code of the ones marked check and annotate them again');
    expect(changed).not.toContain('explanation.unexplained');
  });
});
