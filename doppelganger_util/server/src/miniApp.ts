import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';

// Starts the real app next to the graph server, so `npm run dg` is the one
// command. Nothing here changes the app: both parts run with their usual settings.
// An app built in Doppelganger has no server yet, so only its client starts.

export interface MiniAppOptions {
  repoRoot: string;
  /** The app's folder, relative to repoRoot. */
  root: string;
  /** Leave out for an app with no server. */
  server?: { port: number; /** Relative to root. */ dbFile: string };
  clientPort: number;
  /** Relative to root. Empty when the client is the root itself. */
  client: string;
  /** Prefixes this app's log lines. */
  name?: string;
  /** False when a port is already taken: fail instead of using whatever answers there. */
  reuse?: boolean;
  log?: (message: string) => void;
}

export class PortTaken extends Error {}

export async function startMiniApp(options: MiniAppOptions): Promise<() => void> {
  const log = options.log ?? console.log;
  const appRoot = path.join(options.repoRoot, options.root);
  const modules = path.join(options.repoRoot, 'node_modules');
  const children: ChildProcess[] = [];
  const name = options.name ?? 'todo';
  const reuse = options.reuse ?? true;
  const taken = async (port: number, what: string) => {
    if (!(await isAnswering(port))) return false;
    if (!reuse) throw new PortTaken(`Port ${port} is taken by a process Doppelganger did not start, so ${name} cannot start. Stop it and try again.`);
    log(`${what} is already on port ${port}, using it`);
    return true;
  };

  if (options.server && !(await taken(options.server.port, "the mini-app's server"))) {
    children.push(
      run(`${name} server`, [path.join(modules, 'tsx', 'dist', 'cli.mjs'), 'watch', 'src/index.ts'], {
        cwd: path.join(appRoot, 'server'),
        env: { PORT: String(options.server.port), DB_FILE: path.join(appRoot, options.server.dbFile) },
        log,
      }),
    );
  }

  if (!(await taken(options.clientPort, 'the mini-app'))) {
    children.push(
      run(`${name} app`, [expoCli(path.join(appRoot, options.client), modules), 'start', '--port', String(options.clientPort), '--offline'], {
        cwd: path.join(appRoot, options.client),
        env: { BROWSER: 'none', PORT: undefined },
        log,
      }),
    );
  }

  let stopped = false;
  const onSignal = () => {
    stop();
    process.exit(0);
  };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    process.off('exit', stop);
    for (const signal of signals) process.off(signal, onSignal);
    for (const child of children) killTree(child);
  };
  process.once('exit', stop);
  for (const signal of signals) process.once(signal, onSignal);
  return stop;
}

/**
 * The Expo CLI the app installed: the nearest node_modules above its folder, as Node would
 * find it. An app built in Doppelganger lives outside the repo with its own; the to-do app
 * uses the repo's.
 */
function expoCli(dir: string, fallback: string): string {
  for (let at = dir; ; at = path.dirname(at)) {
    const cli = path.join(at, 'node_modules', 'expo', 'bin', 'cli');
    if (existsSync(cli)) return cli;
    if (path.dirname(at) === at) return path.join(fallback, 'expo', 'bin', 'cli');
  }
}

/** Resolves once nothing answers on the port, or false after the timeout. */
export async function waitForFree(port: number, timeoutMs = 15_000): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!(await isAnswering(port))) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

function run(
  name: string,
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined>; log: (message: string) => void },
): ChildProcess {
  const child = spawn(process.execPath, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const forward = (chunk: Buffer) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) options.log(`[${name}] ${line}`);
    }
  };
  child.stdout?.on('data', forward);
  child.stderr?.on('data', forward);
  child.on('error', (error) => options.log(`[${name}] could not start: ${error.message}`));
  child.on('exit', (code) => {
    if (code) options.log(`[${name}] stopped with code ${code}`);
  });
  return child;
}

// These commands start children of their own, so the whole tree has to go.
function killTree(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // Already gone.
  }
}

export function isAnswering(port: number): Promise<boolean> {
  const tryHost = (host: string) =>
    new Promise<boolean>((resolve) => {
      const socket = connect({ host, port });
      socket.setTimeout(500);
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.once('error', () => resolve(false));
    });
  return Promise.all([tryHost('127.0.0.1'), tryHost('::1')]).then((answers) => answers.some(Boolean));
}
