import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createGraphService } from '../src/graphService';
import { createHttpServer } from '../src/http';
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

async function listen(service: ReturnType<typeof createGraphService>, webDir: string) {
  const server = createHttpServer(service, webDir);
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

  it('serves the built page, and says how to build it when it is missing', async () => {
    const { service } = fakeService(path.join(tempDir(), 'graph.json'));
    const missing = await listen(service, tempDir());
    expect((await fetch(`${missing}/`)).status).toBe(503);

    const webDir = tempDir();
    writeFileSync(path.join(webDir, 'index.html'), '<title>Stack Overview</title>');
    writeFileSync(path.join(webDir, 'app.js'), 'console.log(1)');
    const base = await listen(service, webDir);
    expect(await (await fetch(`${base}/`)).text()).toContain('Stack Overview');
    expect((await fetch(`${base}/app.js`)).headers.get('content-type')).toContain('text/javascript');
    expect(await (await fetch(`${base}/no/such/page`)).text()).toContain('Stack Overview');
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
