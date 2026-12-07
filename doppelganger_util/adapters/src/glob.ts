import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// A small glob, enough for `server/src/**/*.{ts,tsx}`: `**` is any folders, `*` is any characters
// but a slash, `?` is one character, and `{a,b}` is either. Used to tell when what an adapter
// reads has changed.

export function globToRegExp(glob: string): RegExp {
  let out = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          out += '(?:.*/)?';
        } else out += '.*';
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') {
      depth++;
      out += '(?:';
    } else if (c === '}' && depth > 0) {
      depth--;
      out += ')';
    } else if (c === ',' && depth > 0) out += '|';
    else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

const SKIP = new Set(['node_modules', '.git', '.expo', '.doppelganger']);
const MAX_FILES = 50_000;

/**
 * A hash of the names, sizes and times of every file under `dir` that matches one of the globs,
 * or null when there are too many to look at (so the caller does not cache).
 */
export function fingerprintFiles(dir: string, globs: string[]): string | null {
  const matchers = globs.map(globToRegExp);
  const hash = createHash('sha256');
  const found: string[] = [];
  let looked = 0;
  const walk = (folder: string, relative: string): boolean => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue;
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      if (++looked > MAX_FILES) return false;
      if (entry.isDirectory()) {
        if (!walk(path.join(folder, entry.name), rel)) return false;
      } else if (matchers.some((matcher) => matcher.test(rel))) {
        const stat = statSync(path.join(folder, entry.name));
        found.push(`${rel}:${stat.size}:${stat.mtimeMs}`);
      }
    }
    return true;
  };
  try {
    if (!walk(dir, '')) return null;
  } catch {
    return null;
  }
  for (const line of found.sort()) hash.update(line + '\n');
  return hash.digest('hex');
}

/**
 * The folders to watch so that a change to anything the globs match is noticed: each glob's
 * path up to its first wildcard (a glob with none names a file, so its folder), with folders
 * inside another listed folder left out. Relative to the project; `.` is the project itself.
 */
export function watchedFolders(globs: string[]): string[] {
  const folders = new Set<string>();
  for (const glob of globs) {
    const parts = glob.split('/');
    const fixed = parts.findIndex((part) => /[*?{]/.test(part));
    const kept = fixed === -1 ? parts.slice(0, -1) : parts.slice(0, fixed);
    folders.add(kept.join('/') || '.');
  }
  return [...folders]
    .filter((folder) => ![...folders].some((other) => other !== folder && (other === '.' || folder.startsWith(other + '/'))))
    .sort();
}
