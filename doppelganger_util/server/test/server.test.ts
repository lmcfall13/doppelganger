import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createGraphService } from '../src/graphService';
import { createServer, request, type Server } from 'node:http';
import { connect } from 'node:net';
import { createAppProxy } from '../src/appProxy';
import { createHttpServer, type HttpExtras } from '../src/http';
import { watchFolders } from '../src/watch';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length > 0) cleanup.pop()!();
});

const tempDir = () => mkdtempSync(path.join(tmpdir(), 'dg-server-'));
const quiet = () => {};

// A service whose "extraction" returns whatever `output.json` is set to.
function fakeService(outFile: string) {
  const output = { json: '{\n  "v": 1\n}\n' };
  const service = createGraphService({ build: () => output.json, outFile, log: quiet });
  return { service, output };
}

async function listen(service: ReturnType<typeof createGraphService>, webDir: string, extras?: HttpExtras) {
  const server = createHttpServer(service, webDir, extras);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanup.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

// Reads server-sent events and returns each `graph` event's data.
function graphEvents(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return async function nextGraph(): Promise<string> {
    for (;;) {
      const end = buffer.indexOf('\n\n');
      if (end >= 0) {
        const event = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const lines = event.split('\n');
        if (lines[0] !== 'event: graph') continue;
        return lines.slice(1).map((line) => line.replace(/^data: /, '')).join('\n') + '\n';
      }
      const { value, done } = await reader.read();
      if (done) throw new Error('stream ended');
      buffer += decoder.decode(value, { stream: true });
    }
  };
}

describe('the graph service', () => {
  it('writes the file and tells subscribers only when the graph changes', async () => {
    const outFile = path.join(tempDir(), 'graph.json');
    const { service, output } = fakeService(outFile);
    const seen: string[] = [];
    service.subscribe((json) => seen.push(json));

    await service.refresh();
    await service.refresh();
    expect(readFileSync(outFile, 'utf8')).toBe(output.json);
    expect(seen).toEqual([output.json]);

    output.json = '{\n  "v": 2\n}\n';
    await service.refresh();
    expect(service.current()).toBe(output.json);
    expect(seen).toHaveLength(2);
  });

  it('keeps the last good graph when extraction fails', async () => {
    const outFile = path.join(tempDir(), 'graph.json');
    let fail = false;
    const service = createGraphService({
      build: () => {
        if (fail) throw new Error('syntax error');
        return '{}\n';
      },
      outFile,
      log: quiet,
    });
    await service.refresh();
    fail = true;
    await service.refresh();
    expect(service.current()).toBe('{}\n');
  });
});

describe('the HTTP server', () => {
  it('serves graph.json and pushes the new graph over SSE when it changes', async () => {
    const { service, output } = fakeService(path.join(tempDir(), 'graph.json'));
    await service.refresh();
    const base = await listen(service, tempDir());

    const graph = await fetch(`${base}/graph.json`);
    expect(graph.headers.get('content-type')).toContain('application/json');
    expect(await graph.text()).toBe(output.json);

    const controller = new AbortController();
    cleanup.push(() => controller.abort());
    const events = await fetch(`${base}/events`, { signal: controller.signal });
    expect(events.headers.get('content-type')).toContain('text/event-stream');
    const nextGraph = graphEvents(events.body!);
    expect(await nextGraph()).toBe(output.json);

    output.json = '{\n  "v": 2\n}\n';
    await service.refresh();
    expect(await nextGraph()).toBe(output.json);
  });

  it('serves the built page at / and its files under /__dg, and says how to build it when it is missing', async () => {
    const { service } = fakeService(path.join(tempDir(), 'graph.json'));
    const missing = await listen(service, tempDir());
    expect((await fetch(`${missing}/`)).status).toBe(503);

    const webDir = tempDir();
    writeFileSync(path.join(webDir, 'index.html'), '<title>Stack Overview</title>');
    writeFileSync(path.join(webDir, 'page.js'), 'console.log(1)');
    const base = await listen(service, webDir);
    expect(await (await fetch(`${base}/`)).text()).toContain('Stack Overview');
    expect((await fetch(`${base}/__dg/page.js`)).headers.get('content-type')).toContain('text/javascript');
    expect((await fetch(`${base}/__dg/missing.js`)).status).toBe(404);
    expect((await fetch(`${base}/no/such/page`)).status).toBe(404);
  });
});

describe('serving the real app', () => {
  /** A stand-in for the app's dev server that reports what reached it. */
  async function devServer() {
    const server: Server = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain', 'x-from-app': 'yes' });
      res.end(`${req.method} ${req.url}`);
    });
    server.on('upgrade', (req, socket) => {
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
      socket.on('data', (data: Buffer) => socket.write(`echo:${req.url}:${data.toString()}`));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    return (server.address() as AddressInfo).port;
  }

  async function start() {
    const { service } = fakeService(path.join(tempDir(), 'graph.json'));
    const webDir = tempDir();
    writeFileSync(path.join(webDir, 'index.html'), '<title>page</title>');
    const app = createAppProxy({ port: await devServer() });
    const base = await listen(service, webDir, { fallback: app.handle, upgrade: app.upgrade });
    return { base, port: Number(new URL(base).port) };
  }

  it('sends /app/ to the app without the prefix, and every unclaimed path as it is', async () => {
    const { base } = await start();
    const page = await fetch(`${base}/app/`);
    expect(page.headers.get('x-from-app')).toBe('yes');
    expect(await page.text()).toBe('GET /');
    expect(await (await fetch(`${base}/app/screen?x=1`)).text()).toBe('GET /screen?x=1');
    expect(await (await fetch(`${base}/examples/index.ts.bundle?platform=web`)).text()).toBe('GET /examples/index.ts.bundle?platform=web');
    expect(await (await fetch(`${base}/`)).text()).toContain('<title>page</title>');
  });

  it("resets the address to / in the app's page, so its router does not see a page called app", async () => {
    const dev = createServer((req, res) => {
      const html = req.url === '/' && String(req.headers.accept).includes('text/html');
      res.writeHead(200, { 'content-type': html ? 'text/html' : 'application/javascript', 'content-encoding': 'identity' });
      res.end(html ? '<html><head><title>t</title></head><body>hi</body></html>' : 'console.log(1)');
    });
    await new Promise<void>((resolve) => dev.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      dev.closeAllConnections();
      dev.close();
    });
    const { service } = fakeService(path.join(tempDir(), 'graph.json'));
    const app = createAppProxy({ port: (dev.address() as AddressInfo).port });
    const base = await listen(service, tempDir(), { fallback: app.handle, upgrade: app.upgrade });
    const page = await (await fetch(`${base}/app/`, { headers: { accept: 'text/html' } })).text();
    expect(page).toContain('history.replaceState');
    expect(page.indexOf('replaceState')).toBeLessThan(page.indexOf('<title>'));
    expect(page).toContain('<body>hi</body>');
    // Scripts and the rest are not changed.
    expect(await (await fetch(`${base}/app/main.js`)).text()).toBe('console.log(1)');
  });

  it('passes a websocket through to the app', async () => {
    const { port } = await start();
    const reply = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write('GET /hot HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
      });
      let text = '';
      socket.on('data', (data: Buffer) => {
        text += data.toString();
        if (text.includes('101') && !text.includes('echo:')) socket.write('ping');
        if (text.includes('echo:')) {
          socket.destroy();
          resolve(text);
        }
      });
      socket.on('error', reject);
    });
    expect(reply).toContain('101 Switching Protocols');
    expect(reply).toContain('echo:/hot:ping');
  });

  it('answers 502 when the app is not running, and refuses another Host', async () => {
    const { service } = fakeService(path.join(tempDir(), 'graph.json'));
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const deadPort = (closed.address() as AddressInfo).port;
    closed.close();
    const app = createAppProxy({ port: deadPort });
    const base = await listen(service, tempDir(), { fallback: app.handle, upgrade: app.upgrade });
    expect((await fetch(`${base}/app/`)).status).toBe(502);

    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: Number(new URL(base).port), path: '/app/', headers: { host: 'evil.example' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });
});

describe('the watcher', () => {
  it('fires once source files stop changing, and ignores other files', async () => {
    const dir = tempDir();
    let fired = 0;
    cleanup.push(watchFolders([dir], () => fired++, 50));

    writeFileSync(path.join(dir, 'todo.sqlite'), 'x');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(fired).toBe(0);

    writeFileSync(path.join(dir, 'a.ts'), 'export {}');
    writeFileSync(path.join(dir, 'b.ts'), 'export {}');
    await expect.poll(() => fired, { timeout: 5_000 }).toBe(1);
  });
});
