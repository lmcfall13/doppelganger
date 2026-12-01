import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkOutput, type AdapterType, type OutputOf } from './contracts';
import { fingerprintFiles } from './glob';
import { readManifest, resolveEntry, type ManifestEntry } from './manifest';

// Finds a project's adapters, runs them and checks what they output. This is the only way
// Doppelgänger reads a project (vault/Decisions/0041). An adapter is a file in the project's
// own .doppelganger/ folder, run as its own `node` process: the to-do app's as much as an
// imported app's. It prints one JSON document, which is checked against its type's contract.
// Code that adapters share (the extractor, the test runners, the SQLite readers) is the kit,
// which an adapter loads from the address in DG_KIT.

/** The kit's address, as an adapter imports it. */
export const KIT_URL = pathToFileURL(fileURLToPath(new URL('./kit/index.ts', import.meta.url))).href;

/** Lets an adapter load the kit, which is TypeScript. */
function tsxLoader(): string {
  return import.meta.resolve('tsx');
}

export type AdapterResult<T extends AdapterType = AdapterType> =
  | { status: 'ok'; type: T; output: OutputOf[T]; ranAt: number; ms: number }
  /** The adapter says it cannot read this exactly (in the manifest, or when it ran). */
  | { status: 'unavailable'; type: T; reason: string }
  /** The project lists no adapter of this type, or lists none that can be run. */
  | { status: 'missing'; type: T; reason: string }
  /** It could not be run, or exited with an error, or printed something that is not JSON. */
  | { status: 'failed'; type: T; message: string }
  | { status: 'timeout'; type: T; message: string }
  /** It printed JSON that does not match the contract. The output is not used. */
  | { status: 'invalid'; type: T; problems: string[] };

export interface AdapterHubOptions {
  /** Absolute path of the project's folder. Adapters run with it as their working folder. */
  projectDir: string;
  /** Time allowed for one run. Default 120 seconds, as for tests. */
  timeoutMs?: number;
  /** The most an adapter may print. Default 32 MB. */
  maxOutputBytes?: number;
  /**
   * The keys the person gave for this project, asked for by name. An adapter gets only the ones
   * its adapters.json entry lists under `needs` (a database address, say), and nothing else of
   * Doppelgänger's reaches it.
   */
  keys?: (names: string[]) => Record<string, string>;
  /** How many adapters run at once. Each is its own process, and reading code takes memory. Default 3. */
  atOnce?: number;
  log?: (message: string) => void;
}

/** What an adapter's process is allowed to inherit. Doppelgänger's own keys are not on the list. */
const INHERITED_ENV = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'COMSPEC', 'PATHEXT'];

const STDERR_KEPT = 4000;

/**
 * What went wrong, from what an adapter wrote to stderr: the line that names the error, and the first place it points to.
 * A stack's last lines are only frames, so the last lines are not what to show.
 */
export function explainStderr(stderr: string): string {
  const lines = stderr.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return '';
  // A line that starts with the error's name (`TypeError: …`, `Error [ERR_X]: …`) is the error; failing that, any line that mentions one.
  let at = lines.findIndex((line) => /^[A-Za-z]*Error(?: \[[^\]]+\])?:/.test(line));
  if (at === -1) at = lines.findIndex((line) => !line.startsWith('at ') && !/^throw\b/.test(line) && (/\b[A-Za-z]*Error\b.*:/.test(line) || /\bERR_[A-Z_]+\b/.test(line)));
  if (at === -1) return lines.at(-1)!.slice(0, 300);
  const where = lines.slice(at + 1).find((line) => line.startsWith('at '));
  const message = lines[at].length > 300 ? `${lines[at].slice(0, 300)}…` : lines[at];
  return where ? `${message} (${where.slice(0, 160)})` : message;
}

export function createAdapterHub(options: AdapterHubOptions) {
  const { projectDir } = options;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const maxOutputBytes = options.maxOutputBytes ?? 32 * 1024 * 1024;
  const log = options.log ?? (() => undefined);

  const last = new Map<AdapterType, AdapterResult>();
  const cache = new Map<string, { fingerprint: string; result: AdapterResult }>();
  const inFlight = new Map<string, Promise<AdapterResult>>();

  function entryFor(type: AdapterType): { ok: true; entry: ManifestEntry } | { ok: false; result: AdapterResult } {
    const read = readManifest(projectDir);
    if (!read.ok) {
      const reason = read.missing ? 'This project has no adapters yet' : `adapters.json can't be used: ${read.problems.join('; ')}`;
      return { ok: false, result: read.missing ? { status: 'missing', type, reason } : { status: 'failed', type, message: reason } };
    }
    const entry = read.manifest.adapters.find((item) => item.type === type);
    if (!entry) return { ok: false, result: { status: 'missing', type, reason: `This project lists no ${type} adapter` } };
    if (entry.status === 'unavailable') return { ok: false, result: { status: 'unavailable', type, reason: entry.reason ?? 'no reason given' } };
    return { ok: true, entry };
  }

  /** What the output depends on: the adapter itself, its settings, its arguments and the files it reads. Null means do not cache. */
  function fingerprint(entry: ManifestEntry, args: string[]): string | null {
    if (!entry.reads || entry.reads.length === 0) return null;
    const files = fingerprintFiles(projectDir, entry.reads);
    if (files === null) return null;
    let code = entry.entry ?? '';
    const resolved = resolveEntry(projectDir, entry.entry ?? '');
    if (resolved.ok) {
      const stat = statSync(resolved.file);
      code += `:${stat.size}:${stat.mtimeMs}`;
    }
    return createHash('sha256').update(JSON.stringify([code, entry.settings ?? {}, args, files])).digest('hex');
  }

  async function execute(entry: ManifestEntry, args: string[]): Promise<AdapterResult> {
    const type = entry.type;
    const started = Date.now();
    let raw: unknown;

    const resolved = resolveEntry(projectDir, entry.entry ?? '');
    if (!resolved.ok) return { status: 'failed', type, message: resolved.why };
    const spawned = await limited(() => runProcess(resolved.file, args, entry));
    if (spawned.kind === 'timeout') return { status: 'timeout', type, message: `${type} took longer than ${Math.round((entry.timeoutMs ?? timeoutMs) / 1000)} seconds and was stopped` };
    if (spawned.kind === 'failed') return { status: 'failed', type, message: spawned.message };
    try {
      raw = JSON.parse(spawned.stdout);
    } catch {
      return { status: 'failed', type, message: `${type} did not print one JSON document: ${spawned.stdout.slice(0, 120).replace(/\s+/g, ' ')}` };
    }

    const checked = checkOutput(type, raw);
    if (!checked.ok) return { status: 'invalid', type, problems: checked.problems };
    if (checked.unavailable) return { status: 'unavailable', type, reason: checked.unavailable };
    return { status: 'ok', type, output: raw as never, ranAt: Date.now(), ms: Date.now() - started };
  }

  type Spawned = { kind: 'ok'; stdout: string } | { kind: 'failed'; message: string } | { kind: 'timeout' };

  // At most `atOnce` adapter processes at a time; the rest wait their turn.
  const atOnce = Math.max(1, options.atOnce ?? 3);
  let running = 0;
  const waiting: (() => void)[] = [];
  async function limited<T>(work: () => Promise<T>): Promise<T> {
    if (running >= atOnce) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await work();
    } finally {
      running--;
      waiting.shift()?.();
    }
  }

  function runProcess(file: string, args: string[], entry: ManifestEntry): Promise<Spawned> {
    return new Promise((resolve) => {
      const env: Record<string, string> = {};
      for (const name of INHERITED_ENV) if (process.env[name] !== undefined) env[name] = process.env[name]!;
      // Only the keys this adapter's entry names, and only if the person gave them.
      Object.assign(env, entry.needs?.length ? (options.keys?.(entry.needs) ?? {}) : {}, {
        DG_PROJECT_DIR: projectDir,
        DG_ADAPTER_TYPE: entry.type,
        DG_ADAPTER_SETTINGS: JSON.stringify(entry.settings ?? {}),
        DG_KIT: KIT_URL,
      });
      // No shell: the arguments reach the adapter exactly as given, so nothing in them can become a command.
      const child = spawn(process.execPath, ['--import', tsxLoader(), file, ...args], { cwd: projectDir, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      const out: Buffer[] = [];
      let size = 0;
      let stderr = '';
      let done = false;
      const finish = (value: Spawned) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        finish({ kind: 'timeout' });
      }, entry.timeoutMs ?? timeoutMs);
      child.stdout.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxOutputBytes) {
          child.kill('SIGKILL');
          finish({ kind: 'failed', message: `${entry.type} printed more than ${Math.round(maxOutputBytes / 1024 / 1024)} MB` });
          return;
        }
        out.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString()).slice(-STDERR_KEPT);
      });
      child.on('error', (error) => finish({ kind: 'failed', message: `${entry.type} could not be started: ${error.message}` }));
      child.on('close', (code, signal) => {
        if (code === 0) return finish({ kind: 'ok', stdout: Buffer.concat(out).toString('utf8').trim() });
        const why = signal ? `was stopped by ${signal}` : `exited with code ${code}`;
        finish({ kind: 'failed', message: `${entry.type} ${why}${explainStderr(stderr) ? `: ${explainStderr(stderr)}` : ''}` });
      });
    });
  }

  /**
   * Runs one adapter, or returns its last output when nothing it reads has changed. `args` go to the
   * adapter as command-line arguments (for example `--table todos --limit 50` for database-rows).
   */
  async function run<T extends AdapterType>(type: T, args: string[] = []): Promise<AdapterResult<T>> {
    const found = entryFor(type);
    if (!found.ok) {
      last.set(type, found.result);
      return found.result as AdapterResult<T>;
    }
    const key = `${type}\0${JSON.stringify(args)}`;
    const print = fingerprint(found.entry, args);
    const cached = cache.get(key);
    if (print !== null && cached?.fingerprint === print) {
      last.set(type, cached.result);
      return cached.result as AdapterResult<T>;
    }
    const pending = inFlight.get(key + (print ?? ''));
    if (pending) return (await pending) as AdapterResult<T>;

    const promise = execute(found.entry, args)
      .then((result) => {
        if (result.status === 'ok' && print !== null) cache.set(key, { fingerprint: print, result });
        else cache.delete(key);
        // An adapter that takes arguments is asked about one thing at a time, so only the plain
        // run is remembered as the type's current output.
        if (args.length === 0) last.set(type, result);
        if (result.status !== 'ok') log(`adapter ${type}: ${result.status} ${'message' in result ? result.message : 'reason' in result ? result.reason : result.problems.join('; ')}`);
        return result;
      })
      .finally(() => inFlight.delete(key + (print ?? '')));
    inFlight.set(key + (print ?? ''), promise);
    return (await promise) as AdapterResult<T>;
  }

  return {
    run,
    /** The last result of a plain run of this type, if any. */
    current<T extends AdapterType>(type: T): AdapterResult<T> | undefined {
      return last.get(type) as AdapterResult<T> | undefined;
    },
    /** The last output, only when it was a good one. */
    output<T extends AdapterType>(type: T): OutputOf[T] | undefined {
      const result = last.get(type);
      return result?.status === 'ok' ? (result.output as OutputOf[T]) : undefined;
    },
    /** Runs every adapter the project lists that takes no arguments. */
    async refresh(types?: AdapterType[]): Promise<void> {
      const read = readManifest(projectDir);
      const wanted = types ?? (read.ok ? read.manifest.adapters.map((item) => item.type).filter((type) => type !== 'database-rows' && type !== 'test-results') : []);
      await Promise.all(wanted.map((type) => run(type)));
    },
    /** Forgets cached outputs, so the next run goes to the adapter. */
    forget() {
      cache.clear();
    },
  };
}

export type AdapterHub = ReturnType<typeof createAdapterHub>;
