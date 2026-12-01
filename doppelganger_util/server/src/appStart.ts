import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fillRun, readyPort, resolveCommand, type Ports, type RunOutput } from '@doppelganger/adapters';
import { isAnswering, killTree, PortTaken } from './miniApp';

// Starts a project from what its Run adapter says (vault/Specs/Adapters.md), instead of from a
// layout fixed for every project. Each start step is run as an argument list, with no shell, in
// its own folder inside the project, with only the environment the step lists and a short list
// Doppelgänger passes on. Ports are the ones Doppelgänger chose.

export interface StartOptions {
  projectDir: string;
  run: RunOutput;
  ports: Ports;
  /** Prefixes the project's log lines. */
  name: string;
  /** False when a port is already taken: fail instead of using whatever answers there. */
  reuse?: boolean;
  /** Keys the person supplied (such as SUPABASE_KEY), passed to the project and nothing else. */
  env?: Record<string, string>;
  log?: (message: string) => void;
}

const INHERITED = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'COMSPEC', 'PATHEXT'];

export async function startFromRun(options: StartOptions): Promise<() => void> {
  const log = options.log ?? console.log;
  const reuse = options.reuse ?? true;
  const run = fillRun(options.run, options.ports);
  const root = realpathSync.native(options.projectDir);
  const children: ChildProcess[] = [];
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    process.off('exit', stop);
    for (const child of children) killTree(child);
  };

  try {
    for (const step of run.start) {
      const port = readyPort(step);
      if (port !== null && (await isAnswering(port))) {
        if (!reuse) throw new PortTaken(`Port ${port} is taken by a process Doppelgänger did not start, so ${options.name} cannot start. Stop it and try again.`);
        log(`${step.name} is already on port ${port}, using it`);
        continue;
      }
      const cwd = path.resolve(root, step.cwd);
      const inside = existsSync(cwd) && statSync(cwd).isDirectory() && (realpathSync.native(cwd) === root || realpathSync.native(cwd).startsWith(root + path.sep));
      if (!inside) throw new Error(`${options.name}'s ${step.name} step runs in ${step.cwd}, which is not a folder inside the project`);
      const env: Record<string, string> = {};
      for (const key of INHERITED) if (process.env[key] !== undefined) env[key] = process.env[key]!;
      children.push(launch(`${options.name} ${step.name}`, step.argv, { cwd, env: { ...env, ...(options.env ?? {}), ...(step.env ?? {}) }, log }));
    }
  } catch (error) {
    stop();
    throw error;
  }
  process.once('exit', stop);
  return stop;
}

function launch(name: string, argv: string[], options: { cwd: string; env: Record<string, string>; log: (message: string) => void }): ChildProcess {
  // `node`, `npm` and `npx` are started as this Node and its npm, which also works on Windows with no shell.
  const [command, ...rest] = resolveCommand(argv);
  const child = spawn(command, rest, { cwd: options.cwd, env: options.env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
  const forward = (chunk: Buffer) => {
    for (const line of chunk.toString().split(/\r?\n/)) if (line.trim()) options.log(`[${name}] ${line}`);
  };
  child.stdout?.on('data', forward);
  child.stderr?.on('data', forward);
  child.on('error', (error) => options.log(`[${name}] could not start: ${error.message}`));
  child.on('exit', (code) => {
    if (code) options.log(`[${name}] stopped with code ${code}`);
  });
  return child;
}
