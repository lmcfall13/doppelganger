import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiClient } from '../src/client';
import { createBuildServer } from '../src/tools';

// Each Build tool makes the right call to Doppelganger's API. The API's rules (proposed,
// built and gone; a person's description wins) are tested in the server package; here a
// stand-in API records what it was sent.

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

  const server = createBuildServer(createApiClient(`http://127.0.0.1:${(http.address() as AddressInfo).port}`));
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

describe("Build's MCP server", () => {
  it('offers the Build tools', async () => {
    const { client } = await connect();
    expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
      'add_link', 'cancel_screen', 'check_types', 'create_screen', 'describe_screen', 'list_screens', 'propose_link', 'propose_screen',
    ]);
  });

  it.each([
    ['list_screens', {}, 'GET', '/api/screens', undefined],
    ['propose_screen', { title: 'Habit details', description: 'One habit', from: 'Home' }, 'POST', '/api/screens', { title: 'Habit details', description: 'One habit', from: 'Home' }],
    ['propose_link', { from: 'Home', to: 'Stats' }, 'POST', '/api/links', { from: 'Home', to: 'Stats' }],
    ['describe_screen', { name: 'Stats', description: 'Your totals' }, 'PATCH', '/api/screens/Stats', { description: 'Your totals', from: 'generated' }],
    ['cancel_screen', { name: 'Stats' }, 'DELETE', '/api/screens/Stats', undefined],
    ['create_screen', { name: 'Stats', beside: 'Home' }, 'POST', '/api/screens/Stats/create', { beside: 'Home' }],
    ['add_link', { from: 'Home', to: 'Stats' }, 'POST', '/api/links/write', { from: 'Home', to: 'Stats' }],
    ['check_types', {}, 'POST', '/api/typecheck', undefined],
  ])('%s sends %s', async (tool, args, method, path, body) => {
    const { call, seen } = await connect();
    expect((await call(tool, args)).isError).toBe(false);
    expect(seen).toEqual([{ method, path, body }]);
  });

  it("returns the server's message when a rule is broken", async () => {
    const { call } = await connect(() => ({ status: 409, body: { error: 'A person wrote what Stats is for, so it is kept: "Your totals"' } }));
    expect(await call('describe_screen', { name: 'Stats', description: 'Something else' })).toEqual({
      isError: true,
      text: '409: A person wrote what Stats is for, so it is kept: "Your totals"',
    });
  });
});
