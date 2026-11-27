import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** A git repository with the given files, committed. */
/** Made in the system's temporary folder; the caller removes `path.dirname(dir)`. */
export function makeRepo(files: Record<string, string>, name = 'Lab One App') {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'dg-src-')), name);
  mkdirSync(dir);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  }
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'one');
  return { dir, commit: git('rev-parse', 'HEAD') };
}

