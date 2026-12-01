import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RanFunction, TestResultsOutput, TestRunResult } from '../contracts';
import type { Helper } from './context';
import { parseTestArgs } from './testResults';

// Runs any project's own tests with its own Jest or Vitest, and says what happened to each and which
// of the app's functions it ran (vault/Specs/Adapters.md, "Test results"). The project's tests and
// its config are not touched: Doppelgänger writes a config of its own that extends the project's
// and adds the recorder, in a folder under .doppelganger/ that is removed afterwards. A project's
// Test results adapter calls it as `kit.runTests({ runner: 'jest' | 'vitest', cwd: 'client' })`.

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hooks');
const MAX_MESSAGE = 2_000;
const NUMBER = /^T\d{3}\b/;

export interface RunnerSettings {
  runner: 'jest' | 'vitest';
  /** The folders the tests run in, relative to the project: where the runner and its config are. One run in each. */
  cwds: string[];
  timeoutMs?: number;
  /**
   * When to record which functions each test ran. Recording makes a test many times slower.
   * `always` (the default), `never`, or a number: record only when that many tests or fewer are
   * asked for at once, so a few tests show what they ran and a whole suite still finishes quickly.
   */
  record: 'always' | 'never' | number;
}

const MAX_FOLDERS = 20;

/** `cwd: 'client'`, or `cwds: ['packages/a', 'packages/b']` for a project whose tests are in several packages. */
export function parseRunnerSettings(settings: Record<string, unknown>): RunnerSettings {
  if (settings.runner !== 'jest' && settings.runner !== 'vitest') throw new Error('settings.runner must be "jest" or "vitest"');
  let cwds: string[];
  if (settings.cwds !== undefined) {
    const list = settings.cwds;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_FOLDERS || !list.every((item) => typeof item === 'string' && item !== '')) {
      throw new Error(`settings.cwds must be a list of 1 to ${MAX_FOLDERS} folders, such as ["packages/a", "packages/b"]`);
    }
    cwds = [...new Set(list as string[])];
  } else if (typeof settings.cwd === 'string' && settings.cwd !== '') {
    cwds = [settings.cwd];
  } else {
    throw new Error('settings.cwd must be the folder the tests run in, such as "client" (or settings.cwds, a list of them)');
  }
  const timeoutMs = settings.timeoutMs;
  if (timeoutMs !== undefined && (typeof timeoutMs !== 'number' || !(timeoutMs >= 1000 && timeoutMs <= 3_600_000))) throw new Error('settings.timeoutMs must be between 1000 and 3600000');
  const record = settings.record ?? 'always';
  if (record !== 'always' && record !== 'never' && !(typeof record === 'number' && Number.isInteger(record) && record >= 1)) throw new Error('settings.record must be "always", "never", or the most tests to record at once (a whole number, 1 or more)');
  return { runner: settings.runner, cwds, record, ...(timeoutMs === undefined ? {} : { timeoutMs }) };
}

/** What a runner reports for one test, in the shape both Jest's and Vitest's JSON reports share. */
export interface ReportedTest {
  file: string;
  fullName: string;
  title: string;
  status: string;
  durationMs: number;
  message?: string;
}

/** What the recorder wrote for one test. */
export interface Recorded {
  testPath: string;
  name: string;
  ran: RanFunction[];
  unmapped: number;
  /** Why each function that could not be placed was not (at most five), for a person to read. */
  problems?: string[];
}

/** Vitest joins a test's names with " > " and Jest with a space; compared without the difference. */
export const normalizeName = (name: string): string => name.replace(/ > /g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Puts what the runner said beside what the recorder wrote. A test is matched by its file and its
 * whole name; two tests with the same name in one file are matched in the order they ran. A test the
 * recorder has nothing for says `unavailable`, and one it could place only in part says so in `ranNote`.
 */
export function joinResults(reported: ReportedTest[], recorded: Recorded[], replacedBy: (file: string) => string[]): TestRunResult[] {
  const queues = new Map<string, Recorded[]>();
  for (const record of recorded) {
    const key = `${record.testPath}\0${normalizeName(record.name)}`;
    queues.set(key, [...(queues.get(key) ?? []), record]);
  }
  return reported.map((test) => {
    const record = queues.get(`${test.file}\0${normalizeName(test.fullName)}`)?.shift();
    // What was placed exactly is listed. Entries the recorder could not place (usually the wrappers Babel puts
    // around async functions) are counted and said, so a list that may be incomplete is never passed off as whole.
    const placed = record?.ran ?? [];
    const unplaced = record?.unmapped ?? 0;
    const note = !record
      ? 'the recorder wrote nothing for this test'
      : unplaced > 0
        ? `${unplaced} function${unplaced === 1 ? '' : 's'} could not be placed exactly, so the list may be incomplete: ${(record.problems ?? []).slice(0, 2).join('; ')}`
        : undefined;
    const replaced = replacedBy(test.file);
    return {
      id: NUMBER.exec(test.title)?.[0] ?? null,
      name: test.fullName,
      file: test.file,
      status: test.status === 'passed' ? 'passed' : test.status === 'failed' ? 'failed' : 'skipped',
      durationMs: test.durationMs,
      ...(test.message ? { message: test.message } : {}),
      ran: record ? placed : 'unavailable',
      ...(note ? { ranNote: note } : {}),
      // True once any function is placed; false only when nothing ran at all; otherwise not known.
      testsApp: !record ? null : placed.length > 0 ? true : unplaced > 0 ? null : false,
      ...(replaced.length ? { replaced } : {}),
    };
  });
}

const MOCK = /\b(?:jest|vi)\.(?:mock|doMock)\(\s*(['"])(\.{1,2}\/[^'"]*)\1/g;
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];

/** The app's files a test file replaces with stand-ins, read from the literal paths in its `jest.mock` and `vi.mock` calls. */
export function findReplaced(projectDir: string, testFile: string): string[] {
  const abs = path.join(projectDir, testFile);
  let text: string;
  try {
    text = readFileSync(abs, 'utf8');
  } catch {
    return [];
  }
  const found = new Set<string>();
  for (const match of text.matchAll(MOCK)) {
    const base = path.resolve(path.dirname(abs), match[2]);
    for (const extension of EXTENSIONS) {
      const candidate = base + extension;
      if (existsSync(candidate) && statSync(candidate).isFile() && candidate.startsWith(projectDir + path.sep) && !candidate.split(path.sep).join('/').includes('/node_modules/')) {
        found.add(path.relative(projectDir, candidate).split(path.sep).join('/'));
        break;
      }
    }
  }
  return [...found].sort();
}

/** Where the project's own runner config is, or why it can't be extended. */
export function findConfig(cwd: string, runner: 'jest' | 'vitest'): { file: string | null } | { unavailable: string } {
  if (runner === 'jest') {
    try {
      if (JSON.parse(readFileSync(path.join(cwd, 'package.json'), 'utf8')).jest) return { file: null };
    } catch {
      // No readable package.json: its config, if any, is in a file.
    }
    for (const name of ['jest.config.js', 'jest.config.cjs', 'jest.config.json']) if (existsSync(path.join(cwd, name))) return { file: path.join(cwd, name) };
    for (const name of ['jest.config.ts', 'jest.config.mjs', 'jest.config.mts', 'jest.config.cts']) {
      if (existsSync(path.join(cwd, name))) return { unavailable: `${name} is a format this adapter can't extend (use jest.config.js or the "jest" key of package.json)` };
    }
    return { file: null };
  }
  for (const name of ['vitest.config.ts', 'vitest.config.mts', 'vitest.config.js', 'vitest.config.mjs', 'vitest.config.cts', 'vitest.config.cjs', 'vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']) {
    if (existsSync(path.join(cwd, name))) return { file: path.join(cwd, name) };
  }
  return { file: null };
}

function jestConfigSource(cwd: string, base: string | null, hook: string, hooksDirName: string): string {
  return `const path = require('path');
const root = ${JSON.stringify(cwd)};
const pkg = (() => { try { return require(path.join(root, 'package.json')); } catch { return {}; } })();
const base = pkg.jest ?? ${base ? `require(${JSON.stringify(base)})` : '{}'};
module.exports = {
  ...base,
  rootDir: root,
  // Doppelgänger's own files are not the project's code, so its transform (Babel, ts-jest) leaves them alone.
  transformIgnorePatterns: [${JSON.stringify(`/\\.doppelganger/${hooksDirName}/`)}, ...(base.transformIgnorePatterns ?? ['/node_modules/', '\\\\.pnp\\\\.[^\\\\/]+$'])],
  setupFilesAfterEnv: [...(base.setupFilesAfterEnv ?? []), ${JSON.stringify(hook)}],
};
`;
}

function vitestConfigSource(cwd: string, base: string | null, hook: string): string {
  return `import { mergeConfig } from 'vitest/config';
import { loadConfigFromFile } from 'vite';
const root = ${JSON.stringify(cwd)};
${base ? `const found = await loadConfigFromFile({ command: 'serve', mode: 'test' }, ${JSON.stringify(base)}, root);` : 'const found = null;'}
export default mergeConfig(found?.config ?? {}, { root, test: { setupFiles: [${JSON.stringify(hook)}] } });
`;
}

interface JsonReport {
  testResults?: { name?: string; assertionResults?: { title?: string; fullName?: string; status?: string; duration?: number | null; failureMessages?: string[] }[] }[];
}

export const testResultsRunner: Helper = async (context): Promise<TestResultsOutput | { unavailable: string }> => {
  const settings = parseRunnerSettings(context.settings);
  const ids = parseTestArgs(context.args);
  const projectDir = realpathSync.native(context.projectDir);
  const results: TestRunResult[] = [];
  // One run in each folder. If any of them can't be run, the whole answer is unavailable: results for some of a
  // project's packages, passed off as the project's, would mislead.
  for (const folder of settings.cwds) {
    const one = await runFolder(projectDir, folder, settings, ids);
    if ('unavailable' in one) return { unavailable: settings.cwds.length > 1 ? `${folder}: ${one.unavailable}` : one.unavailable };
    results.push(...one.results);
  }
  let all = results;
  if (ids !== 'all') {
    all = results.filter((result) => result.id !== null && ids.includes(result.id));
    // A number asked for that no report mentions was not run.
    for (const id of ids) if (!all.some((result) => result.id === id)) all.push({ id, name: id, file: settings.cwds[0], status: 'skipped', durationMs: 0, ran: 'unavailable', testsApp: null });
  }
  return { results: all.sort((a, b) => (a.id ?? '~').localeCompare(b.id ?? '~') || a.file.localeCompare(b.file) || a.name.localeCompare(b.name)) };
};

/** One folder's run, with its results already named from the project. */
async function runFolder(projectDir: string, folder: string, settings: RunnerSettings, ids: string[] | 'all'): Promise<{ results: TestRunResult[] } | { unavailable: string }> {
  // A large run is not recorded when the project says so: it would take many times longer.
  const recording = settings.record === 'always' || (settings.record !== 'never' && ids !== 'all' && ids.length <= settings.record);
  const notRecorded = recording ? undefined : settings.record === 'never' ? 'which functions ran is not recorded for this project' : `which functions ran is recorded only for ${settings.record} tests or fewer at once: ask for fewer to see it`;
  const cwd = path.resolve(projectDir, folder);
  if (!existsSync(cwd) || !statSync(cwd).isDirectory() || !(realpathSync.native(cwd) === projectDir || realpathSync.native(cwd).startsWith(projectDir + path.sep))) {
    return { unavailable: `${folder} is not a folder inside the project` };
  }
  const real = realpathSync.native(cwd);

  // The runner is the project's own: the nearest one its folder can reach.
  const require = createRequire(path.join(real, 'package.json'));
  let bin: string;
  try {
    bin = settings.runner === 'jest' ? require.resolve('jest/bin/jest') : path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
  } catch {
    return { unavailable: `${settings.runner} is not installed for ${folder}: install the project first` };
  }
  const config = findConfig(real, settings.runner);
  if ('unavailable' in config) return { unavailable: config.unavailable };
  let traceMapping: string;
  try {
    traceMapping = createRequire(import.meta.url).resolve('@jridgewell/trace-mapping');
  } catch {
    return { unavailable: "Doppelgänger's own source-map reader is missing, so which functions ran can't be recorded" };
  }

  // Everything Doppelgänger writes goes in one folder under .doppelganger/, removed when the run ends.
  const hooksDirName = `hooks-${randomBytes(6).toString('hex')}`;
  // Inside the folder the runner is installed for, so the runner's own packages resolve from it.
  const ownDir = path.join(real, '.doppelganger');
  const madeOwnDir = !existsSync(ownDir);
  const work = path.join(ownDir, hooksDirName);
  mkdirSync(work, { recursive: true });
  try {
    copyFileSync(path.join(HOOKS, 'core.cjs'), path.join(work, 'core.cjs'));
    const hookName = settings.runner === 'jest' ? 'jest-hook.cjs' : 'vitest-hook.mjs';
    copyFileSync(path.join(HOOKS, hookName), path.join(work, hookName));
    const configFile = path.join(work, settings.runner === 'jest' ? 'config.cjs' : 'config.mjs');
    const hook = path.join(work, hookName);
    writeFileSync(configFile, settings.runner === 'jest' ? jestConfigSource(real, config.file, hook, hooksDirName) : vitestConfigSource(real, config.file, hook));
    const reportFile = path.join(work, 'report.json');
    const recordFile = path.join(work, 'records.jsonl');
    writeFileSync(recordFile, '');

    const filter = ids === 'all' ? [] : [settings.runner === 'jest' ? '--testNamePattern' : '-t', ids.join('|')];
    // Not recording: the project's own config, untouched, and no recorder loaded.
    const withConfig = recording ? (settings.runner === 'jest' ? ['-c', configFile] : ['--config', configFile]) : [];
    const args =
      settings.runner === 'jest'
        ? [bin, '--runInBand', '--ci', '--silent', '--json', `--outputFile=${reportFile}`, ...withConfig, ...filter]
        : [bin, 'run', ...withConfig, '--reporter=json', `--outputFile=${reportFile}`, ...filter];
    const outcome = await execute(args, real, { CI: '1', NO_COLOR: '1', DG_APP_ROOT: real, DG_OUT: recordFile, DG_TRACE_MAPPING: traceMapping }, settings.timeoutMs ?? 300_000);

    let report: JsonReport;
    try {
      report = JSON.parse(readFileSync(reportFile, 'utf8')) as JsonReport;
    } catch {
      const why = outcome.timedOut ? `${settings.runner} timed out` : `${settings.runner} gave no report${outcome.stderr ? `: ${outcome.stderr.split('\n').slice(-3).join(' | ')}` : ''}`;
      return { unavailable: why.slice(0, MAX_MESSAGE) };
    }

    const reported: ReportedTest[] = [];
    for (const file of report.testResults ?? []) {
      const rel = file.name ? path.relative(real, file.name).split(path.sep).join('/') : folder;
      for (const test of file.assertionResults ?? []) {
        reported.push({
          file: rel,
          fullName: test.fullName ?? test.title ?? '',
          title: test.title ?? '',
          status: test.status ?? 'skipped',
          durationMs: Math.round(test.duration ?? 0),
          ...(test.failureMessages?.length ? { message: test.failureMessages.join('\n').slice(0, MAX_MESSAGE) } : {}),
        });
      }
    }
    const recorded: Recorded[] = readFileSync(recordFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as Recorded];
        } catch {
          return [];
        }
      });
    const replaced = new Map<string, string[]>();
    const replacedBy = (file: string) => {
      if (!replaced.has(file)) replaced.set(file, findReplaced(real, file).map((found) => path.relative(projectDir, path.join(real, found)).split(path.sep).join('/')));
      return replaced.get(file)!;
    };

    // Reported by the project's own folders, so a file is `client/api/x.test.ts`, not `api/x.test.ts`.
    const inProject = (file: string) => path.relative(projectDir, path.join(real, file)).split(path.sep).join('/');
    const joined = joinResults(reported, recorded, replacedBy).map((result) => ({
      ...result,
      file: inProject(result.file),
      ...(Array.isArray(result.ran) ? { ran: result.ran.map((fn) => ({ ...fn, file: inProject(fn.file) })) } : {}),
      ...(notRecorded ? { ran: 'unavailable' as const, ranNote: notRecorded, testsApp: null } : {}),
    }));
    // With numbers asked for, the runner's own filter already ran only those; this keeps the others out of the answer.
    return { results: ids === 'all' ? joined : joined.filter((result) => result.id !== null && ids.includes(result.id)) };
  } finally {
    rmSync(work, { recursive: true, force: true });
    if (madeOwnDir) rmSync(ownDir, { recursive: true, force: true });
  }
}

/** An argument list and no shell; a trimmed environment; a time limit. */
function execute(args: string[], cwd: string, extra: Record<string, string>, timeoutMs: number): Promise<{ timedOut: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const env: Record<string, string> = {};
    for (const name of ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'COMSPEC', 'PATHEXT']) if (process.env[name] !== undefined) env[name] = process.env[name]!;
    const child = spawn(process.execPath, args, { cwd, env: { ...env, ...extra }, shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stderr.on('data', (chunk: Buffer) => void (stderr = (stderr + chunk.toString()).slice(-4000)));
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ timedOut, stderr: error.message });
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ timedOut, stderr: stderr.trim() });
    });
  });
}
