import { execFile } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { resolveCommand } from '@doppelganger/adapters';
import { PROJECT_LAYOUT } from '@doppelganger/extractor';
import { ensureProject, type Database } from './store/db';

// The projects Doppelgänger works on. Each one is a folder in projects/, beside
// doppelganger_util/ in the repo, and they all have the to-do app's layout (mobile/,
// server/, shared/). Finding them is a scan of that folder, so a project a teammate
// commits shows up on its own. What the code can't say, such as a project's description,
// is in Doppelgänger's database, under the folder's name (vault/Decisions/0031).

export interface ProjectInfo {
  /** The folder's name, and the project's id in the database. */
  slug: string;
  name: string;
  description: string;
  /** Relative to the repo root, with /: `projects/todo-app`. */
  root: string;
  /** When it was last opened, or null. */
  opened: string | null;
}

export class ProjectError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ProjectsOptions {
  repoRoot: string;
  /** Absolute. */
  projectsDir: string;
  /** The folder a new project is copied from. */
  templateDir: string;
  db: Database;
  /** Links a new project's packages into the repo's install. Defaults to npm install at the root; tests pass a stand-in. */
  install?: (repoRoot: string) => Promise<void>;
}

/** Text files in the template whose placeholders are filled in when a project is made. */
const FILLED = /\.(json|ts|tsx|md)$/;

export function createProjects(options: ProjectsOptions) {
  const { db, projectsDir } = options;
  const rowOf = (slug: string) =>
    db.prepare('SELECT name, description, opened FROM project WHERE id = ?').get(slug) as { name: string; description: string; opened: string | null } | undefined;

  /** Every project in projects/, by name: a folder with a phone app, or with adapters, or that was imported. A folder seen for the first time gets a row. */
  function list(): ProjectInfo[] {
    if (!existsSync(projectsDir)) return [];
    return readdirSync(projectsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && isProject(path.join(projectsDir, entry.name)))
      .map((entry) => read(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  function read(slug: string): ProjectInfo {
    if (!rowOf(slug)) ensureProject(db, slug, appName(path.join(projectsDir, slug)) ?? importedName(path.join(projectsDir, slug)) ?? slug);
    const row = rowOf(slug)!;
    return {
      slug,
      name: row.name,
      description: row.description,
      root: path.relative(options.repoRoot, path.join(projectsDir, slug)).split(path.sep).join('/'),
      opened: row.opened,
    };
  }

  function get(slug: string): ProjectInfo {
    const project = list().find((candidate) => candidate.slug === slug);
    if (!project) throw new ProjectError(404, `No project called ${slug} in ${path.relative(options.repoRoot, projectsDir)}/`);
    return project;
  }

  /**
   * Makes a project from the template, in a folder named after it. The name is made unique
   * by a number at the end, for the folder and for its package names alike, so two
   * projects never share either. Its packages are linked into the repo's install before it
   * is returned.
   */
  async function create(input: { name: string; description?: string }): Promise<ProjectInfo> {
    const name = input.name.trim();
    const base = slugify(name);
    if (!base) throw new ProjectError(400, 'Give the project a name with at least one letter or number');
    const taken = takenNames();
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;

    const dir = path.join(projectsDir, slug);
    cpSync(options.templateDir, dir, { recursive: true });
    const description = input.description?.trim() ?? '';
    for (const file of filesIn(dir)) {
      if (!FILLED.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      const filled = text.replaceAll('__SLUG__', slug).replaceAll('__NAME__', jsonSafe(name)).replaceAll('__DESCRIPTION__', jsonSafe(description));
      if (filled !== text) writeFileSync(file, filled);
    }
    ensureProject(db, slug, name);
    db.prepare('UPDATE project SET name = ?, description = ? WHERE id = ?').run(name, description, slug);
    await install(dir);
    return read(slug);
  }

  /** Folder names, and the npm scopes their packages use (the to-do app's is `todo`). */
  function takenNames(): Set<string> {
    const taken = new Set<string>();
    if (!existsSync(projectsDir)) return taken;
    for (const entry of readdirSync(projectsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      taken.add(entry.name);
      for (const pkg of ['mobile', 'server', 'shared']) {
        const file = path.join(projectsDir, entry.name, pkg, 'package.json');
        const scope = existsSync(file) ? /^@([^/]+)\//.exec(JSON.parse(readFileSync(file, 'utf8')).name ?? '')?.[1] : undefined;
        if (scope) taken.add(scope);
      }
    }
    return taken;
  }

  // Each project has its own install, in its own folder. One runs at a time, as an install is heavy.
  let installing: Promise<void> = Promise.resolve();
  function install(dir: string): Promise<void> {
    const next = installing.then(() => (options.install ?? npmInstall)(dir));
    installing = next.catch(() => undefined);
    return next;
  }

  return {
    list,
    get,
    create,
    /** Gives a project that was just imported its row, named after it. */
    adopt(slug: string, name: string): ProjectInfo {
      ensureProject(db, slug, name);
      return read(slug);
    },
    /** Records that the project was opened now. */
    opened(slug: string) {
      db.prepare('UPDATE project SET opened = ? WHERE id = ?').run(new Date().toISOString(), slug);
    },
    setDescription(slug: string, description: string) {
      get(slug);
      db.prepare('UPDATE project SET description = ? WHERE id = ?').run(description.trim(), slug);
      return read(slug);
    },
  };
}

export type Projects = ReturnType<typeof createProjects>;

/** A folder is a project if it has a phone app laid out like the to-do app's, or adapters, or was imported. */
function isProject(dir: string): boolean {
  return [path.join(PROJECT_LAYOUT.client, 'package.json'), path.join('.doppelganger', 'adapters.json'), path.join('.doppelganger', 'import.json')].some((file) => existsSync(path.join(dir, file)));
}

/** An imported project's name: the repository's, from where it was cloned. */
function importedName(dir: string): string | null {
  try {
    const source = (JSON.parse(readFileSync(path.join(dir, '.doppelganger', 'import.json'), 'utf8')) as { source?: string }).source;
    return source ? path.basename(source).replace(/\.git$/, '') : null;
  } catch {
    return null;
  }
}

/** The app's name in its Expo config, if it has one. */
function appName(dir: string): string | null {
  const file = path.join(dir, PROJECT_LAYOUT.client, 'app.json');
  if (!existsSync(file)) return null;
  try {
    const name = JSON.parse(readFileSync(file, 'utf8')).expo?.name;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  } catch {
    return null;
  }
}

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? filesIn(file) : [file];
  });
}

/** Text that can go inside a JSON string, as the template's app.json has the name in one. */
function jsonSafe(text: string): string {
  return JSON.stringify(text).slice(1, -1);
}

/** Installs a project made from the template, in its own folder: the same step its Run adapter lists. */
function npmInstall(projectDir: string): Promise<void> {
  const [command, ...rest] = resolveCommand(['npm', 'install', '--prefer-offline', '--no-audit', '--no-fund']);
  return new Promise((resolve, reject) => {
    execFile(
      command,
      rest,
      { cwd: projectDir, timeout: 900_000, maxBuffer: 16 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (error) reject(new ProjectError(500, `npm install failed: ${stderr.trim().split('\n').slice(-3).join(' ') || error.message}`));
        else resolve();
      },
    );
  });
}

/** "Habit tracker!" → "habit-tracker". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}
