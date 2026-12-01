import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ADAPTER_TYPES, isAdapterType, type AdapterType } from '@doppelganger/adapters';
import { isApproved } from './adaptationPlan';
import { hashFiles, OWN_DIR, readImportRecord } from './importProject';

// What the agent did to an imported project, and whether that stayed within the rules
// (vault/Specs/Import Spec.md): it writes adapters under .doppelganger/, and may change test files
// (numbering them, adding headers) and nothing else. Every change is logged with log_change, and
// the log is checked against the files.

export const LOG_FILE = 'adaptation-log.json';

export interface Change {
  id: number;
  at: string;
  adapter: AdapterType;
  /** Files touched, relative to the project, with `/`. */
  files: string[];
  reason: string;
}

export class AdaptationError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A test file by where it is and what it is called, in any package. */
export function isTestFile(file: string): boolean {
  return /(^|\/)(__tests__|__mocks__|tests?)\//.test(file) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
}

const logPath = (projectDir: string) => path.join(projectDir, OWN_DIR, LOG_FILE);

export function readLog(projectDir: string): Change[] {
  if (!existsSync(logPath(projectDir))) return [];
  try {
    return (JSON.parse(readFileSync(logPath(projectDir), 'utf8')) as { changes: Change[] }).changes;
  } catch {
    return [];
  }
}

/** The path as the project sees it (`a/b.ts`), or null when it isn't a file path inside the project. */
function normalize(projectDir: string, file: string): string | null {
  if (!file || path.isAbsolute(file) || file.includes('\0')) return null;
  const resolved = path.resolve(projectDir, file);
  if (!resolved.startsWith(projectDir + path.sep)) return null;
  return path.relative(projectDir, resolved).split(path.sep).join('/');
}

export function logChange(projectDir: string, input: { adapter: unknown; files: unknown; reason: unknown }, now: () => Date = () => new Date()): Change {
  if (!readImportRecord(projectDir)) throw new AdaptationError(409, 'This project was not imported, so there is no adaptation to log');
  if (!isAdapterType(input.adapter)) throw new AdaptationError(400, `adapter must be one of ${ADAPTER_TYPES.join(', ')}`);
  if (typeof input.reason !== 'string' || input.reason.trim() === '') throw new AdaptationError(400, 'Say why, in one line');
  if (!Array.isArray(input.files) || input.files.length === 0 || !input.files.every((file) => typeof file === 'string')) throw new AdaptationError(400, 'files must be a list of the files you touched');
  const files: string[] = [];
  for (const file of input.files as string[]) {
    const clean = normalize(projectDir, file);
    if (!clean) throw new AdaptationError(400, `${file} is not a file inside the project`);
    if (!files.includes(clean)) files.push(clean);
  }
  const changes = readLog(projectDir);
  const change: Change = { id: changes.length + 1, at: now().toISOString(), adapter: input.adapter, files, reason: input.reason.trim() };
  mkdirSync(path.dirname(logPath(projectDir)), { recursive: true });
  writeFileSync(logPath(projectDir), JSON.stringify({ changes: [...changes, change] }, null, 2) + '\n');
  return change;
}

export interface AdaptationCheck {
  /** True when nothing is wrong: no unlogged change, no logged file that didn't change, and nothing changed outside tests. */
  ok: boolean;
  /** Files of the project that are different from when it was imported: changed, added or removed. */
  changed: string[];
  /** Changed files no log entry mentions. */
  unlogged: string[];
  /** Files a log entry mentions that are not different, apart from adapter files. */
  loggedButUnchanged: string[];
  /** Changed files that are not test files: the app's own code must not change. */
  outsideTests: string[];
}

/** Checks the log against the files, as they are now against as they arrived. */
export function checkAdaptation(projectDir: string): AdaptationCheck {
  const record = readImportRecord(projectDir);
  if (!record) throw new AdaptationError(409, 'This project was not imported, so there is no adaptation to check');
  const now = hashFiles(projectDir);
  const changed = [...new Set([...Object.keys(record.files), ...Object.keys(now)])].filter((file) => record.files[file] !== now[file]).sort();
  const logged = new Set(readLog(projectDir).flatMap((change) => change.files));
  const own = (file: string) => file === OWN_DIR || file.startsWith(`${OWN_DIR}/`);
  const unlogged = changed.filter((file) => !logged.has(file));
  const loggedButUnchanged = [...logged].filter((file) => !own(file) && !changed.includes(file)).sort();
  const outsideTests = changed.filter((file) => !isTestFile(file));
  return { ok: unlogged.length === 0 && loggedButUnchanged.length === 0 && outsideTests.length === 0, changed, unlogged, loggedButUnchanged, outsideTests };
}

/**
 * Whether an agent may change a file while a project is being imported: it returns why not, or null.
 * Adapters live in .doppelganger/adapters/ and are listed in .doppelganger/adapters.json; everything
 * else in .doppelganger/ is written only by Doppelgänger; the app's own files may not change, except
 * test files. A link is followed, so a file that is only a way out of the project can't be written.
 * Nothing may be written until the person has approved the plan. These limits hold only while the
 * import runs (`importRunning`): once it is finished, the project is worked on like any other.
 */
export function createImportGuard(projectDir: string, approved: () => boolean = () => isApproved(projectDir)): (file: string) => string | null {
  const root = realpathSync.native(projectDir);
  return (file) => {
    if (!approved()) return 'Propose the plan with propose_adaptation first, and wait for the person to approve it. You may read the project, but not change it, until then';
    const absolute = path.resolve(projectDir, file);
    let target = absolute;
    // The file may not exist yet: the folder it would be made in is what has to be inside the project.
    let probe = absolute;
    while (!existsSync(probe) && path.dirname(probe) !== probe) probe = path.dirname(probe);
    if (existsSync(probe)) target = path.join(realpathSync.native(probe), path.relative(probe, absolute));
    if (target !== root && !target.startsWith(root + path.sep)) return `${file} is outside the project`;
    const relative = path.relative(root, target).split(path.sep).join('/');
    if (relative === OWN_DIR || relative.startsWith(`${OWN_DIR}/`)) {
      const name = relative.slice(OWN_DIR.length + 1);
      // In Doppelgänger's folder the agent writes the adapters and their list, and nothing else. The import's
      // records (the plan, the change log, what the tests did before and after, that it is finished) are
      // written only by Doppelgänger, through its tools, so they can't be made to say what didn't happen.
      if (name === 'adapters.json' || name.startsWith('adapters/')) return null;
      return `${OWN_DIR}/${name} is written only by Doppelgänger. Adapters go in ${OWN_DIR}/adapters/ and are listed in ${OWN_DIR}/adapters.json; use log_change, check_tests and finish_adaptation for the rest`;
    }
    if (isTestFile(relative)) return null;
    return `${relative} is part of the app. In an imported project you may write adapters under ${OWN_DIR}/ and change test files (numbering them, adding headers), and nothing else: adapters read the app as it is`;
  };
}
