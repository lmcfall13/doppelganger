import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { Graph } from '@doppelganger/extractor/schema';
import { createRequestProxy } from '../src/proxy';

const graph: Graph = {
  root: 'app',
  packages: ['server'],
  nodes: {
    'a#patch': { package: 'server', file: 'a', lines: [1, 2], owner: null, role: 'handler', phase: 'request', entry: 'PATCH /todos/:id' },
  },
  calls: {},
  next: {},
  unresolved: {},
};

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function listen(server: Server): Promise<number> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

/** A stand-in for the mini-app's server that echoes what it received. */
async function echoServer() {
  return listen(
    createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        res.writeHead(201, { 'content-type': 'application/json', 'x-from-app': 'yes' });
        res.end(JSON.stringify({ method: req.method, url: req.url, auth: req.headers.authorization, body: Buffer.concat(chunks).toString() }));
      });
    }),
  );
}

async function start(port: number) {
  const proxy = createRequestProxy({ port, graph: () => graph });
  const proxyPort = await listen(
    createServer((req, res) => {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (!proxy.handle(req, res, pathname)) {
        res.writeHead(404);
        res.end();
      }
    }),
  );
  return { proxy, base: `http://127.0.0.1:${proxyPort}`, proxyPort };
}

describe('the request proxy', () => {
  it('forwards the method, query, headers and body, and returns the answer unchanged', async () => {
    const { base } = await start(await echoServer());
    const res = await fetch(`${base}/app-api/todos/t_2?x=1`, {
      method: 'PATCH',
      headers: { authorization: 'Bearer secret', 'content-type': 'application/json' },
      body: '{"done":true}',
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('x-from-app')).toBe('yes');
    expect(await res.json()).toEqual({ method: 'PATCH', url: '/todos/t_2?x=1', auth: 'Bearer secret', body: '{"done":true}' });
  });

  it('records the method, path and matching route, and nothing else', async () => {
    const { base, proxy } = await start(await echoServer());
    await fetch(`${base}/app-api/todos/t_2?token=secret`, {
      method: 'PATCH',
      headers: { authorization: 'Bearer secret' },
      body: 'private-title',
    });

    const [entry, ...rest] = proxy.log();
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ method: 'PATCH', path: '/todos/t_2', entry: 'PATCH /todos/:id' });
    expect(Object.keys(entry).sort()).toEqual(['at', 'entry', 'method', 'path']);
    expect(JSON.stringify(entry)).not.toMatch(/secret|private-title/);
  });

  it('records a request no route serves, with no entry', async () => {
    const { base, proxy } = await start(await echoServer());
    await fetch(`${base}/app-api/nope`);
    expect(proxy.log()[0]).toMatchObject({ method: 'GET', path: '/nope', entry: null });
  });

  it('forwards a browser preflight without recording it', async () => {
    const { base, proxy } = await start(await echoServer());
    await fetch(`${base}/app-api/todos`, { method: 'OPTIONS' });
    expect(proxy.log()).toEqual([]);
  });

  it('can be cleared, and leaves other paths alone', async () => {
    const { base, proxy } = await start(await echoServer());
    await fetch(`${base}/app-api/todos`);
    proxy.clear();
    expect(proxy.log()).toEqual([]);
    expect((await fetch(`${base}/other`)).status).toBe(404);
  });

  it('answers 502 when the app is not running', async () => {
    const closed = createServer();
    const port = await listen(closed);
    closed.close();
    const { base } = await start(port);
    expect((await fetch(`${base}/app-api/todos`)).status).toBe(502);
  });

  it('rejects a Host other than this machine', async () => {
    const { proxyPort } = await start(await echoServer());
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: proxyPort, path: '/app-api/todos', headers: { host: 'evil.example' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });
});
