import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from '@doppelganger/extractor';
import { createAdapterHub, fillPorts, fillRun, readyPort, type RunOutput } from '../src';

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

describe("the to-do app's own Run adapter", () => {
  const projectDir = path.join(repoRoot, 'projects', 'todo-app');
  const output = async () => {
    const result = await createAdapterHub({ projectDir }).run('run');
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    return result.output;
  };

  it('starts the server with tsx watch and the phone app with Expo', async () => {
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

  it('installs its own packages, in its own folder, and lists what the code reads from the environment', async () => {
    const run = await output();
    expect(run.install).toEqual([{ cwd: '.', argv: ['npm', 'install'] }]);
    expect(run.needs.find((need) => need.name === 'DB_FILE')).toMatchObject({ fallback: true, where: 'server/src/index.ts' });
    expect(run.needs.map((need) => need.name)).not.toContain('PORT');
  });
});
