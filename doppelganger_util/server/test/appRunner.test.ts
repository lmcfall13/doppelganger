import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAppRunner } from '../src/appRunner';
import { isAnswering, waitForFree } from '../src/miniApp';
import type { ProjectInfo } from '../src/projects';

// The app runner starts a project from its Run adapter. An import is opened before the agent has written that adapter, so
// nothing starts then, and `restart` starts it once the adapter is there.

const cleanup: (() => void)[] = [];
const runners: ReturnType<typeof createAppRunner>[] = [];
afterEach(() => {
  // What the runner started stays running unless it is stopped.
  for (const runner of runners.splice(0)) runner.stop();
  while (cleanup.length) cleanup.pop()!();
});

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

async function setup() {
  const repo = mkdtempSync(path.join(tmpdir(), 'dg-runner-'));
  const dir = path.join(repo, 'projects', 'imported-demo');
  mkdirSync(path.join(dir, '.doppelganger', 'adapters'), { recursive: true });
  writeFileSync(path.join(dir, 'server.js'), "require('net').createServer((s) => { s.on('error', () => {}); s.end('ok'); }).listen(Number(process.env.PORT));\n");
  const ports = { server: await freePort(), client: await freePort() };
  const logs: string[] = [];
  const runner = createAppRunner({ repoRoot: repo, ports, log: (line) => logs.push(line) });
  runners.push(runner);
  const project: ProjectInfo = { slug: 'imported-demo', name: 'Demo', description: '', root: 'projects/imported-demo', opened: null };
  cleanup.push(() => rmSync(repo, { recursive: true, force: true }));
  // The Run adapter the agent writes once it has read the project.
  const writeRunAdapter = () => {
    writeFileSync(
      path.join(dir, '.doppelganger', 'adapters', 'run.mjs'),
      `process.stdout.write(JSON.stringify({ contract: 'run@1', install: [], start: [{ name: 'server', cwd: '.', argv: [process.execPath, 'server.js'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } }], web: null, needs: [] }));\n`,
    );
    writeFileSync(path.join(dir, '.doppelganger', 'adapters.json'), JSON.stringify({ adapters: [{ type: 'run', entry: 'adapters/run.mjs', contract: 'run@1', status: 'exact' }] }));
  };
  return { runner, ports, logs, project, writeRunAdapter };
}

const until = async (check: () => Promise<boolean>, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
};

describe('opening an import before its Run adapter is written', () => {
  it('starts nothing, and says why in the log, but still opens it', async () => {
    const { runner, ports, logs, project } = await setup();
    await runner.open(project, true);
    expect(runner.active()?.slug).toBe('imported-demo');
    expect(await isAnswering(ports.server)).toBe(false);
    expect(logs.join('\n')).toContain('not starting Demo: its Run adapter');
  }, 30_000);
});

describe('restarting once the adapter is there', () => {
  it('starts the app that was not started', async () => {
    const { runner, ports, project, writeRunAdapter } = await setup();
    await runner.open(project, true);
    expect(await isAnswering(ports.server)).toBe(false);
    writeRunAdapter();
    await runner.restart(project);
    expect(await until(() => isAnswering(ports.server))).toBe(true);
    runner.restart(project).catch(() => undefined);
    await waitForFree(ports.server, 15_000).catch(() => undefined);
  }, 60_000);

  it('stops what is running and starts it again, and it still answers', async () => {
    const { runner, ports, logs, project, writeRunAdapter } = await setup();
    writeRunAdapter();
    await runner.open(project, true);
    expect(await until(() => isAnswering(ports.server))).toBe(true);
    await runner.restart(project);
    expect(logs.join('\n')).toContain('restarting Demo');
    expect(await until(() => isAnswering(ports.server))).toBe(true);
  }, 60_000);

  it('opens a project that is not the open one, instead of restarting something else', async () => {
    const { runner, project, writeRunAdapter, ports } = await setup();
    writeRunAdapter();
    await runner.restart(project);
    expect(runner.active()?.slug).toBe('imported-demo');
    expect(await until(() => isAnswering(ports.server))).toBe(true);
  }, 60_000);
});
