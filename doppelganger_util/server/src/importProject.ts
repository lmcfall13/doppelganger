import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ProjectError, slugify } from './projects';

// Imports an existing project from a GitHub URL (vault/Specs/Import Spec.md): clones it into
// projects/<slug>/, keeps it out of git, and records what it was when it arrived, so that
// what the agent changes afterwards can be checked against it. Nothing here reads the
// project's code: that is the adapters' job.

const run = promisify(execFile);

export interface ImportRecord {
  source: string;
  commit: string;
  importedAt: string;
  /** SHA-256 of every file as it arrived (after Doppelgänger's own .gitignore block), by path. */
  files: Record<string, string>;
}

/** The start of an imported project's folder name. The root package.json excludes `projects/imported-*` from its workspaces. */
export const IMPORTED = 'imported-';
export const OWN_DIR = '.doppelganger';
export const IMPORT_FILE = 'import.json';
export const IGNORE_BEGIN = '# BEGIN doppelganger-import: imported code stays out of git until this block is removed';
export const IGNORE_END = '# END doppelganger-import';

/** Never part of what the project is: installed packages, caches, git's own files and ours. */
const SKIPPED = new Set(['node_modules', '.expo', '.git', OWN_DIR]);
const MAX_FILES = 20_000;
const MAX_BYTES = 300 * 1024 * 1024;
const CLONE_TIMEOUT_MS = 5 * 60_000;

export interface ImportOptions {
  url: string;
  projectsDir: string;
  /** Folder names already used, which the new folder's name must avoid. */
  taken: Set<string>;
  /** Accept `file://` and local paths as the source. For tests only. */
  allowLocal?: boolean;
  now?: () => Date;
}

/** `https://github.com/owner/repo` (with or without .git or a trailing slash), and the repo's name. */
export function parseSource(url: string, allowLocal = false): { url: string; name: string } {
  const text = url.trim();
  const github = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(text);
  if (github) return { url: `https://github.com/${github[1]}/${github[2]}.git`, name: github[2] };
  if (allowLocal && (text.startsWith('file://') || path.isAbsolute(text))) return { url: text, name: path.basename(text.replace(/^file:\/\//, '')).replace(/\.git$/, '') };
  throw new ProjectError(400, 'Paste the address of a GitHub repository, like https://github.com/owner/repo');
}

export async function importProject(options: ImportOptions): Promise<{ slug: string; name: string; dir: string; record: ImportRecord }> {
  const source = parseSource(options.url, options.allowLocal);
  const name = slugify(source.name);
  if (!name) throw new ProjectError(400, `${source.name} can't be made into a folder name`);
  // `imported-` is how the repo's root package.json keeps an imported project out of the shared install:
  // it excludes `projects/imported-*`. An import has its own packages, and two projects can both have a `server`.
  const base = `${IMPORTED}${name}`;
  let slug = base;
  for (let n = 2; options.taken.has(slug); n++) slug = `${base}-${n}`;

  mkdirSync(options.projectsDir, { recursive: true });
  const dir = path.join(options.projectsDir, slug);
  // Cloned beside its destination and moved in only when complete, so a failure leaves nothing behind.
  const staging = path.join(options.projectsDir, `.import-${randomBytes(6).toString('hex')}`);
  try {
    const commit = await clone(source.url, staging, options.allowLocal === true);
    rmSync(path.join(staging, '.git'), { recursive: true, force: true });
    keepOutOfGit(staging);
    const files = hashFiles(staging);
    const record: ImportRecord = { source: source.url, commit, importedAt: (options.now ?? (() => new Date()))().toISOString(), files };
    mkdirSync(path.join(staging, OWN_DIR), { recursive: true });
    writeFileSync(path.join(staging, OWN_DIR, IMPORT_FILE), JSON.stringify(record, null, 2) + '\n');
    if (existsSync(dir)) throw new ProjectError(409, `${slug} already exists`);
    renameSync(staging, dir);
    return { slug, name: source.name, dir, record };
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

async function clone(url: string, into: string, allowLocal: boolean): Promise<string> {
  // An argument list and no shell, no prompts for passwords, and none of the repository's hooks.
  const args = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', `protocol.file.allow=${allowLocal ? 'always' : 'never'}`, 'clone', '--depth', '1', '--no-tags', '--quiet', '--', url, into];
  const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'true' };
  try {
    await run('git', args, { env, timeout: CLONE_TIMEOUT_MS, maxBuffer: 1024 * 1024 });
    const { stdout } = await run('git', ['-C', into, 'rev-parse', 'HEAD'], { env, timeout: 30_000 });
    return stdout.trim();
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim().split('\n').slice(-2).join(' ') ?? '';
    throw new ProjectError(502, `Could not clone ${url}${stderr ? `: ${stderr}` : ''}`);
  }
}

/** Adds a block to the project's own .gitignore (or makes one), so its rules are kept and the whole project is ignored. */
function keepOutOfGit(dir: string) {
  const file = path.join(dir, '.gitignore');
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const lead = existing === '' || existing.endsWith('\n') ? existing : existing + '\n';
  writeFileSync(file, `${lead}${IGNORE_BEGIN}\n*\n${IGNORE_END}\n`);
}

/** Every file's hash, by path with `/`. Links are hashed by what they point at, and never followed. */
export function hashFiles(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  let count = 0;
  let bytes = 0;
  const walk = (folder: string, relative: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (SKIPPED.has(entry.name)) continue;
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const abs = path.join(folder, entry.name);
      const stat = lstatSync(abs);
      if (stat.isDirectory()) {
        walk(abs, rel);
        continue;
      }
      if (++count > MAX_FILES) throw new ProjectError(413, `The project has more than ${MAX_FILES} files`);
      bytes += stat.size;
      if (bytes > MAX_BYTES) throw new ProjectError(413, `The project is larger than ${Math.round(MAX_BYTES / 1024 / 1024)} MB`);
      files[rel] = createHash('sha256').update(stat.isSymbolicLink() ? `link:${readlinkSync(abs)}` : readFileSync(abs)).digest('hex');
    }
  };
  walk(dir, '');
  return files;
}

export function readImportRecord(projectDir: string): ImportRecord | null {
  const file = path.join(projectDir, OWN_DIR, IMPORT_FILE);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as ImportRecord;
  } catch {
    return null;
  }
}
