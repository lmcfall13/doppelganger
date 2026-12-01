import { mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';
import { contractName, type AdapterType } from '../src/contracts';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) remove(dir);
});

/**
 * Removes a folder. Windows keeps a folder busy for a moment after a process that ran in it is
 * stopped, and refuses to remove it meanwhile, so it is tried again for a few seconds.
 */
export function remove(dir: string) {
  for (let tries = 0; ; tries++) {
    try {
      return rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      if (tries >= 50 || !['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

/** A throwaway project folder with the given files (path to text). */
export function makeProject(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-adapters-'));
  made.push(dir);
  writeFiles(dir, files);
  return dir;
}

export function writeFiles(dir: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
}

export function writeManifest(dir: string, adapters: Record<string, unknown>[]) {
  mkdirSync(path.join(dir, '.doppelganger'), { recursive: true });
  writeFileSync(path.join(dir, '.doppelganger', 'adapters.json'), JSON.stringify({ adapters }));
}

/** A manifest entry for an adapter file written under .doppelganger/. */
export function entryFor(type: AdapterType, entry: string, more: Record<string, unknown> = {}) {
  return { type, entry, contract: contractName(type), status: 'exact', ...more };
}

/** The smallest output each type accepts. */
export const MINIMAL: Record<AdapterType, Record<string, unknown>> = {
  run: { install: [], start: [], web: null, needs: [] },
  graph: { graph: { root: 'projects/x', packages: ['server'], nodes: {}, calls: {}, unresolved: {} } },
  routes: { routes: [], unresolved: [] },
  interactions: { interactions: [] },
  screens: { screens: { screens: [], unlisted: [], problems: [] } },
  'table-use': { tables: {} },
  'database-schema': { tables: [] },
  'database-rows': { columns: ['id'], rows: [[1]], total: 1 },
  tests: { tests: { tests: [], unnumbered: [], duplicates: [], unstructured: [] }, searched: ['**/*.test.ts in server: none'] },
  'test-results': { results: [] },
};

/** Adapter source that prints `fields` with the type's contract line. */
export function printing(type: AdapterType, fields: Record<string, unknown> = MINIMAL[type]): string {
  return `process.stdout.write(JSON.stringify({ contract: ${JSON.stringify(contractName(type))}, ...${JSON.stringify(fields)} }));\n`;
}

/** Adapter source that loads the kit, as a project's own adapters do, and prints what `read` (an expression using `kit`) gives. */
export function withKit(read: string): string {
  return `const kit = await import(process.env.DG_KIT);\nawait kit.main(() => ${read});\n`;
}

/**
 * Makes `link` lead to `target`. A link to a folder is a junction on Windows, which anyone may
 * make there; elsewhere it is an ordinary symbolic link.
 */
export function linkTo(target: string, link: string) {
  symlinkSync(target, link, statSync(target).isDirectory() ? 'junction' : 'file');
}

/** Whether this machine lets us make a link to a file. Windows does not, without Developer Mode or administrator rights. */
export const canLinkFiles: boolean = (() => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-link-'));
  try {
    writeFileSync(path.join(dir, 'a'), '');
    symlinkSync(path.join(dir, 'a'), path.join(dir, 'b'));
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();
