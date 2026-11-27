import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from '@doppelganger/extractor';
import { checkOutput, createAdapterHub, fillPorts, fillRun, readyPort, stockAdapters, type RunOutput } from '../src';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

describe('ports', () => {
  const run: RunOutput = {
    install: [],
    start: [
      { name: 'server', cwd: 'server', argv: ['node', 'x.js', '--port={serverPort}'], env: { PORT: '{serverPort}', API: 'http://localhost:{serverPort}' }, ready: { port: '{serverPort}' } },
      { name: 'web', cwd: 'web', argv: ['node', 'y.js'], ready: { url: 'http://localhost:{clientPort}/health' } },
    ],
    web: { url: 'http://localhost:{clientPort}' },
    needs: [],
  };

  it('fills the ports into arguments, environment, ready checks and the page address', () => {
    const filled = fillRun(run, { server: 3000, client: 8081 });
    expect(filled.start[0]).toMatchObject({ argv: ['node', 'x.js', '--port=3000'], env: { PORT: '3000', API: 'http://localhost:3000' }, ready: { port: '3000' } });
    expect(filled.start[1].ready).toEqual({ url: 'http://localhost:8081/health' });
    expect(filled.web).toEqual({ url: 'http://localhost:8081' });
    expect(run.start[0].argv[2]).toBe('--port={serverPort}');
  });

  it('says which port a step listens on, once filled in', () => {
    const filled = fillRun(run, { server: 3000, client: 8081 });
    expect(filled.start.map(readyPort)).toEqual([3000, 8081]);
    expect(readyPort({ name: 'x', cwd: '.', argv: ['a'], ready: { url: 'https://example.com/' } })).toBeNull();
    expect(readyPort({ name: 'x', cwd: '.', argv: ['a'], ready: { url: 'not a url' } })).toBeNull();
    expect(readyPort({ name: 'x', cwd: '.', argv: ['a'], ready: { port: '{serverPort}' } })).toBeNull();
  });

  it('fills every occurrence', () => {
    expect(fillPorts('{serverPort}-{serverPort}-{clientPort}', { server: 1, client: 2 })).toBe('1-1-2');
  });
});

describe('the stock Run adapter, on the to-do app', () => {
  const projectDir = path.join(repoRoot, 'projects', 'todo-app');
  const output = async () => {
    const result = await createAdapterHub({ projectDir, stock: stockAdapters }).run('run');
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    return result.output;
  };

  it('starts the server with tsx watch and the phone app with Expo, as the app runner always did', async () => {
    const run = await output();
    const [server, mobile] = run.start;
    expect(server).toMatchObject({ name: 'server', cwd: 'server', env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } });
    expect(server.argv[0]).toBe(process.execPath);
    expect(server.argv.slice(2)).toEqual(['watch', 'src/index.ts']);
    expect(existsSync(server.argv[1])).toBe(true);
    expect(mobile).toMatchObject({ name: 'mobile', cwd: 'mobile', env: { BROWSER: 'none', EXPO_PUBLIC_API_URL: 'http://localhost:{serverPort}' }, ready: { port: '{clientPort}' } });
    expect(mobile.argv.slice(2)).toEqual(['start', '--port', '{clientPort}', '--offline']);
    expect(existsSync(mobile.argv[1])).toBe(true);
    expect(run.web).toEqual({ url: 'http://localhost:{clientPort}' });
  });

  it('says it has no install of its own, and lists what the code reads from the environment', async () => {
    const run = await output();
    expect(run.install).toEqual([]);
    expect(run.problems?.[0]).toContain("repo's root install");
    expect(run.needs.find((need) => need.name === 'DB_FILE')).toMatchObject({ fallback: true, where: 'server/src/index.ts' });
    expect(run.needs.map((need) => need.name)).not.toContain('PORT');
  });
});

describe('what the stock Run adapter reads from the environment', () => {
  function project(files: Record<string, string>) {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-run-'));
    cleanup.push(dir);
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), text);
    }
    return dir;
  }
  const read = async (files: Record<string, string>) => {
    const dir = project({ 'server/src/index.ts': 'export {}', ...files });
    const output = (await stockAdapters.run({ projectDir: dir, settings: {}, args: [] })) as RunOutput;
    expect(checkOutput('run', { contract: 'run@1', ...output })).toEqual({ ok: true });
    return output;
  };

  it('names each variable once, says which have a fallback in the code, and where it is read', async () => {
    const run = await read({
      'server/src/config.ts': "export const a = process.env.JWT_SECRET;\nexport const b = process.env.LOG ?? 'info';\nexport const c = process.env['DB_URL'] || 'x';\n",
      'server/src/other.ts': "export const d = process.env.JWT_SECRET ?? 'dev';\n",
    });
    expect(run.needs).toEqual([
      { name: 'DB_URL', why: 'read in server/src/config.ts', where: 'server/src/config.ts', fallback: true },
      // Read twice, once with a fallback and once without: not safe to start without it.
      { name: 'JWT_SECRET', why: 'read in server/src/config.ts', where: 'server/src/config.ts', fallback: false },
      { name: 'LOG', why: 'read in server/src/config.ts', where: 'server/src/config.ts', fallback: true },
    ]);
  });

  it('leaves out what Doppelgänger sets, and test files', async () => {
    const run = await read({
      'server/src/index.ts': 'const p = process.env.PORT; const e = process.env.EXPO_PUBLIC_API_URL;',
      'server/src/__tests__/a.ts': 'process.env.ONLY_IN_TESTS',
      'server/src/b.test.ts': 'process.env.ALSO_ONLY_IN_TESTS',
    });
    expect(run.needs).toEqual([]);
  });

  it('says when a variable is read by a computed name, instead of pretending to list them all', async () => {
    const run = await read({ 'server/src/env.ts': 'export const get = (name: string) => process.env[name];' });
    expect(run.problems?.join('\n')).toContain('server/src/env.ts reads the environment by a computed name');
  });

  it('has no phone app step when there is no phone app, and no web page', async () => {
    const run = await read({});
    expect(run.start.map((step) => step.name)).toEqual(['server']);
    expect(run.web).toBeNull();
  });
});
