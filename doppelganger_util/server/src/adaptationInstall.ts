import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { resolveCommand, type CommandStep } from '@doppelganger/adapters';
import { OWN_DIR } from './importProject';

// Installs an imported project in its own folder, by the steps its Run adapter lists
// (vault/Decisions/0041: one environment per project, and installing it is part of the adaptation).
// This runs the project's own install scripts on this machine, which the person's Approve says.

export interface StepResult {
  cwd: string;
  argv: string[];
  exitCode: number | null;
  ms: number;
  /** The end of what it printed, for a person to read if it failed. */
  tail: string;
  timedOut?: boolean;
}

export interface InstallResult {
  ok: boolean;
  steps: StepResult[];
  /** Why it stopped, when it did not finish. */
  stopped?: string;
}

/** What an install may inherit. Doppelgänger's keys are not on the list. */
const INHERITED = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'COMSPEC', 'PATHEXT'];
const TAIL = 4000;
const MAX_STEPS = 20;

export async function runInstall(projectDir: string, steps: CommandStep[], options: { timeoutMs?: number; env?: Record<string, string> } = {}): Promise<InstallResult> {
  const timeoutMs = options.timeoutMs ?? 15 * 60_000;
  if (steps.length > MAX_STEPS) return { ok: false, steps: [], stopped: `The Run adapter lists ${steps.length} install steps; the most allowed is ${MAX_STEPS}` };
  const root = realpathSync.native(projectDir);
  const results: StepResult[] = [];
  for (const step of steps) {
    const cwd = path.resolve(root, step.cwd);
    // A folder that leads outside the project (by `..` or a link) is not somewhere to install.
    const inside = existsSync(cwd) && statSync(cwd).isDirectory() && (realpathSync.native(cwd) === root || realpathSync.native(cwd).startsWith(root + path.sep));
    if (!inside) return finish(projectDir, { ok: false, steps: results, stopped: `${step.cwd} is not a folder inside the project` });
    const result = await runStep(cwd, step, timeoutMs, options.env ?? {});
    results.push({ ...result, cwd: step.cwd });
    if (result.exitCode !== 0) return finish(projectDir, { ok: false, steps: results, stopped: `${step.argv.join(' ')} ${result.timedOut ? `took longer than ${Math.round(timeoutMs / 1000)} seconds` : `exited with code ${result.exitCode}`}` });
  }
  return finish(projectDir, { ok: true, steps: results });
}

/** What the last install did, or null if none has run. */
export function readInstall(projectDir: string): InstallResult | null {
  try {
    return JSON.parse(readFileSync(path.join(projectDir, OWN_DIR, 'install.json'), 'utf8')) as InstallResult;
  } catch {
    return null;
  }
}

function finish(projectDir: string, result: InstallResult): InstallResult {
  mkdirSync(path.join(projectDir, OWN_DIR), { recursive: true });
  writeFileSync(path.join(projectDir, OWN_DIR, 'install.json'), JSON.stringify(result, null, 2) + '\n');
  return result;
}

function runStep(cwd: string, step: CommandStep, timeoutMs: number, extra: Record<string, string>): Promise<Omit<StepResult, 'cwd'>> {
  return new Promise((resolve) => {
    const env: Record<string, string> = {};
    for (const name of INHERITED) if (process.env[name] !== undefined) env[name] = process.env[name]!;
    // No shell, so an argument can't become a command; and no prompts, which nobody would answer.
    Object.assign(env, { CI: '1', ...extra });
    const started = Date.now();
    let tail = '';
    let timedOut = false;
    // `node`, `npm` and `npx` are started as this Node and its npm, which also works on Windows with no shell.
    const [command, ...rest] = resolveCommand(step.argv);
    const child = spawn(command, rest, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = (chunk: Buffer) => void (tail = (tail + chunk.toString()).slice(-TAIL));
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    const done = (exitCode: number | null, why = '') => {
      clearTimeout(timer);
      resolve({ argv: step.argv, exitCode, ms: Date.now() - started, tail: (tail + why).trim(), ...(timedOut ? { timedOut } : {}) });
    };
    child.on('error', (error) => done(null, `could not start ${step.argv[0]}: ${error.message}`));
    child.on('close', (code) => done(code));
  });
}
