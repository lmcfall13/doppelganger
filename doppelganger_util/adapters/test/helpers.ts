import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';
import { contractName, type AdapterType } from '../src/contracts';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A throwaway project folder with the given files (path to text). */
export function makeProject(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-adapters-'));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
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
  graph: { graph: { root: 'projects/x', packages: ['server'], nodes: {}, calls: {}, next: {}, unresolved: {} } },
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

/** The kit an adapter script imports. A throwaway project is not under the repo, so its scripts name the kit by path. */
export const KIT = new URL('../kit/index.mjs', import.meta.url).href;

/**
 * Writes an adapter script under the project that calls one of the shared helpers with the manifest's settings
 * (`databaseSchemaSqlite`, `databaseRowsSqlite`, `testResultsRunner`), and gives its manifest entry.
 */
export function helperEntry(dir: string, type: AdapterType, helper: string, more: Record<string, unknown> = {}) {
  mkdirSync(path.join(dir, '.doppelganger', 'adapters'), { recursive: true });
  writeFileSync(path.join(dir, '.doppelganger', 'adapters', `${type}.mjs`), `import { adapt } from '${KIT}';\nawait adapt((context, { helpers }) => helpers.${helper}(context));\n`);
  return entryFor(type, `adapters/${type}.mjs`, more);
}
