import { readFileSync } from 'node:fs';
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

// Every tool, what it is given, and the call it should make.
const CALLS: [string, Record<string, unknown>, string, string, unknown][] = [
    ['list_screens', {}, 'GET', '/api/screens', undefined],
    ['rename_screen', { name: 'Stats', title: 'Your stats' }, 'PATCH', '/api/screens/Stats', { title: 'Your stats' }],
    ['cancel_link', { from: 'Home', to: 'Stats' }, 'DELETE', '/api/links/Home/Stats', undefined],
    ['list_screen_file', { name: 'Friend' }, 'POST', '/api/screens/Friend/list', undefined],
    ['propose_data_item', { name: 'Session', kind: 'app', description: 'The token' }, 'POST', '/api/data', { name: 'Session', kind: 'app', description: 'The token' }],
    ['update_data_item', { name: 'Session', rename: 'Auth session', kind: 'app' }, 'PATCH', '/api/data/Session', { kind: 'app', name: 'Auth session' }],
    ['cancel_data_item', { name: 'User profile' }, 'DELETE', '/api/data/User%20profile', undefined],
    ['record_data_use', { node: 'Login', item: 'Session', side: 'provides' }, 'POST', '/api/uses', { node: 'Login', item: 'Session', side: 'provides' }],
    ['remove_data_use', { node: 'Todos', item: 'User profile', side: 'needs' }, 'DELETE', '/api/uses/Todos/needs/User%20profile', undefined],
    ['wire_data', { item: 'Session', from: 'Login', to: 'Todos' }, 'POST', '/api/wires', { item: 'Session', from: 'Login', to: 'Todos' }],
    ['unwire_data', { item: 'Session', from: 'Login', to: 'Todos' }, 'DELETE', '/api/wires/Session/Login/Todos', undefined],
    ['add_annotation', { screen: 'Todos', kind: 'comment', x: 0.5, y: 0.2, text: 'Which list?' }, 'POST', '/api/annotations', { screen: 'Todos', kind: 'comment', x: 0.5, y: 0.2, text: 'Which list?', from: 'agent' }],
    ['mark_annotation_addressed', { id: 'a1', reply: 'Moved the button up' }, 'PATCH', '/api/annotations/a1', { status: 'addressed', reply: 'Moved the button up', from: 'agent' }],
    ['remove_annotation', { id: 'a2' }, 'DELETE', '/api/annotations/a2?from=agent', undefined],
    ['list_briefs', {}, 'GET', '/api/briefs', undefined],
    [
      'draft_brief',
      { title: 'Adding to-dos', screens: ['Todos'], routes: [{ route: 'POST /todos', returns: 'the new Todo' }] },
      'POST',
      '/api/briefs',
      { title: 'Adding to-dos', screens: ['Todos'], routes: [{ route: 'POST /todos', returns: 'the new Todo' }] },
    ],
    ['update_brief', { id: 'b1', summary: 'Add and tick off' }, 'PATCH', '/api/briefs/b1', { summary: 'Add and tick off' }],
    ['cancel_brief', { id: 'b2' }, 'DELETE', '/api/briefs/b2', undefined],
    ['set_brief_status', { id: 'b1', status: 'testing' }, 'POST', '/api/briefs/b1/status', { status: 'testing' }],
    [
      'propose_screen',
      { title: 'Habit details', description: 'One habit', designNotes: 'Calm, one big Done button', from: 'Home' },
      'POST',
      '/api/screens',
      { title: 'Habit details', description: 'One habit', designNotes: 'Calm, one big Done button', from: 'Home' },
    ],
    ['propose_link', { from: 'Home', to: 'Stats' }, 'POST', '/api/links', { from: 'Home', to: 'Stats' }],
    ['suggest_link', { from: 'Home', to: 'Stats', how: 'a Stats button in the header' }, 'POST', '/api/links', { from: 'Home', to: 'Stats', how: 'a Stats button in the header', by: 'agent' }],
    ['describe_link', { from: 'Home', to: 'Stats', how: 'a tab at the bottom' }, 'PATCH', '/api/links/Home/Stats', { how: 'a tab at the bottom', by: 'agent' }],
    ['describe_screen', { name: 'Stats', description: 'Your totals' }, 'PATCH', '/api/screens/Stats', { description: 'Your totals', from: 'generated' }],
    ['cancel_screen', { name: 'Stats' }, 'DELETE', '/api/screens/Stats', undefined],
    ['create_screen', { name: 'Stats', beside: 'Home' }, 'POST', '/api/screens/Stats/create', { beside: 'Home' }],
    ['add_link', { from: 'Home', to: 'Stats' }, 'POST', '/api/links/write', { from: 'Home', to: 'Stats' }],
    ['check_types', {}, 'POST', '/api/typecheck', undefined],
];

describe("Build's MCP server", () => {
  it('offers the Build tools', async () => {
    const { client } = await connect();
    expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual(CALLS.map(([tool]) => tool).sort());
  });

  it.each(CALLS)('%s sends %s', async (tool, args, method, path, body) => {
    const { call, seen } = await connect();
    expect((await call(tool, args)).isError).toBe(false);
    expect(seen).toEqual([{ method, path, body }]);
  });

  // Anything a person can draw on Build, the agent can draw too (vault/Decisions/0037). The
  // routes are the ones listed at the top of the server's Build route files. Asking an agent
  // to design, build or test something (/build, /test) is the page's own action, so it has no tool.
  it('has a tool for every Build route that changes something', () => {
    const routes = ['screens.ts', 'data.ts', 'annotations.ts', 'briefs.ts'].flatMap((file) =>
      readFileSync(new URL(`../../server/src/api/${file}`, import.meta.url), 'utf8')
        .split('\n')
        .map((line) => /^\/\/ (POST|PATCH|PUT|DELETE)\s+(\/api\/\S+)/.exec(line))
        .filter((found): found is RegExpExecArray => !!found)
        .map(([, method, path]) => ({ method, path })),
    );
    expect(routes.length).toBeGreaterThan(10);
    const untooled = routes.filter(
      ({ method, path }) =>
        !path.endsWith('/build') &&
        !path.endsWith('/test') &&
        !CALLS.some(([, , callMethod, callPath]) => callMethod === method && new RegExp(`^${path.replace(/:[a-z]+/g, '[^/]+')}$`).test(callPath)),
    );
    expect(untooled).toEqual([]);
  });

  it("returns the server's message when a rule is broken", async () => {
    const { call } = await connect(() => ({ status: 409, body: { error: 'A person wrote what Stats is for, so it is kept: "Your totals"' } }));
    expect(await call('describe_screen', { name: 'Stats', description: 'Something else' })).toEqual({
      isError: true,
      text: '409: A person wrote what Stats is for, so it is kept: "Your totals"',
    });
  });
});
