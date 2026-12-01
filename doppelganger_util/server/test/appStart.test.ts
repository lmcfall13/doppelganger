import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { RunOutput } from '@doppelganger/adapters';
import { startFromRun } from '../src/appStart';
import { isAnswering, PortTaken, waitForFree } from '../src/miniApp';
import { linkFolder } from './helpers/links';

// A project is started from what its Run adapter says. These use tiny node servers, not the real apps.

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const SERVER = `require('net').createServer((s) => { s.on('error', () => {}); s.end(process.env.WHO ?? ''); }).listen(Number(process.env.PORT), () => require('fs').appendFileSync('started.log', process.env.PORT + '\\n'));`;

function project(files: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-start-'));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ 'server.js': SERVER, ...files })) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

const run = (over: Partial<RunOutput> = {}, env: Record<string, string> = {}): RunOutput => ({
  install: [],
  start: [{ name: 'server', cwd: '.', argv: [process.execPath, 'server.js'], env: { PORT: '{serverPort}', ...env }, ready: { port: '{serverPort}' } }],
  web: null,
  needs: [],
  ...over,
});

async function until(check: () => Promise<boolean>, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

describe('startFromRun', () => {
  it('starts each step on the ports Doppelgänger chose, and stops them all', async () => {
    const [server, client] = [await freePort(), await freePort()];
    const dir = project({ 'web.js': SERVER });
    const start = run({
      start: [
        { name: 'server', cwd: '.', argv: [process.execPath, 'server.js'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } },
        { name: 'web', cwd: '.', argv: [process.execPath, 'web.js'], env: { PORT: '{clientPort}', WHO: 'web-on-{clientPort}' }, ready: { url: 'http://localhost:{clientPort}' } },
      ],
    });
    const stop = await startFromRun({ projectDir: dir, run: start, ports: { server, client }, name: 'demo', log: () => {} });
    expect(await until(async () => (await isAnswering(server)) && (await isAnswering(client)))).toBe(true);
    stop();
    expect(await waitForFree(server, 10_000)).toBe(true);
    expect(await waitForFree(client, 10_000)).toBe(true);
  }, 30_000);

  it('uses what already answers on the port, when allowed, and starts nothing', async () => {
    const port = await freePort();
    const holder = createServer().listen(port);
    cleanup.push(() => holder.close());
    await until(() => isAnswering(port));
    const logs: string[] = [];
    const dir = project();
    const stop = await startFromRun({ projectDir: dir, run: run(), ports: { server: port, client: 0 }, name: 'demo', reuse: true, log: (line) => logs.push(line) });
    expect(logs.join('\n')).toContain(`already on port ${port}, using it`);
    stop();
  });

  it('refuses a taken port when it may not use it, and leaves nothing running', async () => {
    const [taken, free] = [await freePort(), await freePort()];
    const holder = createServer().listen(taken);
    cleanup.push(() => holder.close());
    await until(() => isAnswering(taken));
    const dir = project({ 'web.js': SERVER });
    const start = run({
      start: [
        { name: 'web', cwd: '.', argv: [process.execPath, 'web.js'], env: { PORT: '{clientPort}' }, ready: { port: '{clientPort}' } },
        { name: 'server', cwd: '.', argv: [process.execPath, 'server.js'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } },
      ],
    });
    await expect(startFromRun({ projectDir: dir, run: start, ports: { server: taken, client: free }, name: 'demo', reuse: false, log: () => {} })).rejects.toThrow(PortTaken);
    // The step that came first was stopped again.
    expect(await waitForFree(free, 10_000)).toBe(true);
  }, 30_000);

  it('runs each step in its own folder, inside the project', async () => {
    const port = await freePort();
    const dir = project({ 'api/server.js': SERVER });
    const start = run({ start: [{ name: 'api', cwd: 'api', argv: [process.execPath, 'server.js'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } }] });
    const stop = await startFromRun({ projectDir: dir, run: start, ports: { server: port, client: 0 }, name: 'demo', log: () => {} });
    expect(await until(() => isAnswering(port))).toBe(true);
    stop();
    await waitForFree(port, 10_000);
  }, 30_000);

  it('starts a step written as node with this Node, wherever PATH leads', async () => {
    const port = await freePort();
    const dir = project({ 'which.js': `require('fs').writeFileSync('which', process.execPath);\n${SERVER}` });
    const start = run({ start: [{ name: 'server', cwd: '.', argv: ['node', 'which.js'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } }] });
    // With nothing on PATH, it can only start if `node` is not looked up there.
    const before = process.env.PATH;
    const nowhere = mkdtempSync(path.join(tmpdir(), 'dg-no-path-'));
    cleanup.push(() => rmSync(nowhere, { recursive: true, force: true }));
    process.env.PATH = nowhere;
    let stop: () => void;
    try {
      stop = await startFromRun({ projectDir: dir, run: start, ports: { server: port, client: 0 }, name: 'demo', log: () => {} });
    } finally {
      process.env.PATH = before;
    }
    expect(await until(() => isAnswering(port))).toBe(true);
    expect(readFileSync(path.join(dir, 'which'), 'utf8')).toBe(process.execPath);
    stop();
    await waitForFree(port, 10_000);
  }, 30_000);

  it.each(['..', '../elsewhere', 'missing'])('refuses the folder %s', async (cwd) => {
    const dir = project();
    const start = run({ start: [{ name: 'x', cwd, argv: [process.execPath, '-e', "require('fs').writeFileSync('../pwned','')"], ready: { port: '1' } }] });
    await expect(startFromRun({ projectDir: dir, run: start, ports: { server: 1, client: 1 }, name: 'demo', log: () => {} })).rejects.toThrow(/not a folder inside the project/);
  });

  it('refuses a folder that is a link out of the project', async () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'dg-out-'));
    cleanup.push(() => rmSync(outside, { recursive: true, force: true }));
    const dir = project();
    linkFolder(outside, path.join(dir, 'link'));
    const start = run({ start: [{ name: 'x', cwd: 'link', argv: [process.execPath, '-e', ''], ready: { port: '1' } }] });
    await expect(startFromRun({ projectDir: dir, run: start, ports: { server: 1, client: 1 }, name: 'demo', log: () => {} })).rejects.toThrow(/not a folder inside the project/);
  });

  it('passes on only a short list of Doppelgänger\'s environment, the keys the person gave, and the step\'s own', async () => {
    const port = await freePort();
    const dir = project({ 'env.js': `const net = require('net'); net.createServer((s) => { s.on('error', () => {}); s.end(JSON.stringify([process.env.DG_TEST_SECRET ?? null, process.env.SUPABASE_KEY, process.env.STEP])); }).listen(Number(process.env.PORT));` });
    process.env.DG_TEST_SECRET = 'must-not-leak';
    cleanup.push(() => void delete process.env.DG_TEST_SECRET);
    const start = run({ start: [{ name: 'env', cwd: '.', argv: [process.execPath, 'env.js'], env: { PORT: '{serverPort}', STEP: 'own' }, ready: { port: '{serverPort}' } }] });
    const stop = await startFromRun({ projectDir: dir, run: start, ports: { server: port, client: 0 }, name: 'demo', env: { SUPABASE_KEY: 'given' }, log: () => {} });
    expect(await until(() => isAnswering(port))).toBe(true);
    const body = await new Promise<string>((resolve) => {
      let text = '';
      const socket = connect(port, '127.0.0.1');
      socket.on('error', () => {});
      socket.on('data', (chunk: Buffer) => (text += chunk));
      socket.on('close', () => resolve(text));
    });
    expect(JSON.parse(body)).toEqual([null, 'given', 'own']);
    stop();
    await waitForFree(port, 10_000);
  }, 30_000);

  it('reports a command that can not start, and goes on', async () => {
    const logs: string[] = [];
    const dir = project();
    const stop = await startFromRun({ projectDir: dir, run: run({ start: [{ name: 'x', cwd: '.', argv: ['definitely-not-a-command-xyz'], ready: { port: '1' } }] }), ports: { server: 1, client: 1 }, name: 'demo', log: (line) => logs.push(line) });
    await until(async () => logs.some((line) => line.includes('could not start')));
    expect(logs.join('\n')).toContain('[demo x] could not start');
    stop();
  });
});
