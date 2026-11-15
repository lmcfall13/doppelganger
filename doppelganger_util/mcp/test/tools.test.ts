import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiClient } from '../src/client';
import { createDoppelgangerServer } from '../src/tools';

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
      'annotate', 'cancel_proposal', 'get_feature', 'get_glossary', 'get_node', 'glossary_add', 'glossary_remove', 'glossary_update',
      'list_features', 'list_tests', 'propose', 'run_tests', 'select', 'set_feature', 'set_title', 'show_feature',
    ]);
  });

  it.each([
    ['list_features', {}, 'GET', '/api/features', undefined],
    ['get_node', { id: NODE }, 'GET', `/api/nodes/${enc(NODE)}`, undefined],
    ['list_tests', {}, 'GET', '/api/tests', undefined],
    ['run_tests', { ids: ['T001'] }, 'POST', '/api/tests/run', { ids: ['T001'] }],
    ['get_glossary', {}, 'GET', '/api/glossary', undefined],
    ['set_feature', { key: FEATURE, description: 'Delete a to-do' }, 'PATCH', `/api/features/${enc(FEATURE)}`, { description: 'Delete a to-do' }],
    ['glossary_add', { name: 'Ownership rule', explanation: 'Only the owner may', stages: ['t2'] }, 'POST', '/api/glossary', { name: 'Ownership rule', explanation: 'Only the owner may', stages: ['t2'] }],
    ['glossary_update', { id: 't2', explanation: 'Checking they may' }, 'PATCH', '/api/glossary/t2', { explanation: 'Checking they may' }],
    ['glossary_remove', { id: 't9' }, 'DELETE', '/api/glossary/t9', undefined],
    ['annotate', { feature: FEATURE, node: NODE, stage: 't3', part: 't7', key: true }, 'PUT', `/api/features/${enc(FEATURE)}/annotations/${enc(NODE)}`, { stage: 't3', part: 't7', key: true }],
    ['set_title', { feature: FEATURE, term: 't3', title: 'Delete it' }, 'PUT', `/api/features/${enc(FEATURE)}/titles/t3`, { title: 'Delete it' }],
    ['show_feature', { key: FEATURE }, 'POST', '/api/page/show-feature', { key: FEATURE }],
    ['select', { feature: FEATURE, name: 'Not found', nodes: [NODE] }, 'POST', `/api/features/${enc(FEATURE)}/selections`, { name: 'Not found', nodes: [NODE] }],
    ['select', { id: 's1', text: 'The to-do is missing' }, 'PATCH', '/api/selections/s1', { text: 'The to-do is missing' }],
    ['select', { id: 's1', remove: true }, 'DELETE', '/api/selections/s1', undefined],
    ['cancel_proposal', { id: 'p1' }, 'POST', '/api/proposals/p1/cancel', undefined],
  ])('%s sends %s', async (tool, args, method, path, body) => {
    const { call, seen } = await connect();
    expect((await call(tool, args)).isError).toBe(false);
    expect(seen).toEqual([{ method, path, body }]);
  });

  it('propose passes added and removed nodes and edges through', async () => {
    const { call, seen } = await connect();
    const nodes = [{ change: 'add', name: 'validateTitle', file: 'server/src/services/todoService.ts' }, { change: 'remove', id: NODE }];
    const edges = [{ from: NODE, to: 'server/src/services/todoService.ts#validateTitle', kind: 'calls', change: 'add' }];
    await call('propose', { feature: FEATURE, nodes, edges });
    expect(seen[0]).toEqual({ method: 'POST', path: `/api/features/${enc(FEATURE)}/proposals`, body: { nodes, edges } });
  });

  it('get_feature joins the feature and its explanation', async () => {
    const { call } = await connect(({ path }) =>
      path === '/api/features' ? { body: [{ key: FEATURE, description: 'Delete a to-do' }] } : { body: { annotations: [], unexplained: [NODE] } },
    );
    const feature = JSON.parse((await call('get_feature', { key: FEATURE })).text);
    expect(feature).toEqual({ key: FEATURE, description: 'Delete a to-do', explanation: { annotations: [], unexplained: [NODE] } });
    expect((await call('get_feature', { key: 'nope' })).isError).toBe(true);
  });

  it("returns the server's message when a rule is broken, and refuses bad input before calling", async () => {
    const { call, seen } = await connect(() => ({ status: 400, body: { error: 'Ownership rule (t7) is not a part of Identify (t1) in the glossary' } }));
    expect(await call('annotate', { feature: FEATURE, node: NODE, stage: 't1', part: 't7' })).toEqual({
      isError: true,
      text: '400: Ownership rule (t7) is not a part of Identify (t1) in the glossary',
    });
    expect((await call('select', { name: 'No feature' })).isError).toBe(true);
    expect((await call('run_tests', { ids: [] })).isError).toBe(true);
    expect(seen).toHaveLength(1);
  });
});
