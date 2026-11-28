import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { NOT_ACTIONS } from '@doppelganger/extractor';
import { isTestFile } from './adaptation';

// The accuracy table for an imported project (vault/Specs/Import Spec.md, and the one in
// vault/Specs/Adapter Trial lab1-todoApp.md): what the app has, counted straight from its code with
// a small count of its own that does not use the adapters, against what each adapter found. These
// counts are approximate and say how they were made. A person reads the gap, and the adapter's own
// word for it when it is not working.

const SKIPPED = new Set(['node_modules', '.git', '.expo', '.doppelganger', 'dist', 'build', 'coverage', '.next', 'out']);
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const SCHEMA_FILE = /\.(sql|prisma)$/;
const MAX_FILES = 20_000;

export interface AppCounts {
  routes: number;
  tests: number;
  actions: number;
  tables: number;
}

/** How each number is counted, in words, so no one mistakes it for an exact one. */
export const METHODS = {
  routes: 'each `app`, `router` or `…Router` `.get`, `.post`, `.put`, `.patch` or `.delete` call with a path, outside tests',
  tests: 'each `it(` and `test(` (and `.only`, `.skip`) in test files; an `it.each` counts once however many it makes',
  actions: 'each JSX handler prop such as `onPress={` or `onClick={`, in .tsx and .jsx files outside tests, leaving out typing and scrolling events',
  tables: 'each `CREATE TABLE` in a .sql file, each `mongoose.model(` call, and each `model` in a .prisma file',
} as const;

function walk(dir: string, visit: (relative: string, text: () => string) => void) {
  let seen = 0;
  const go = (folder: string, rel: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (SKIPPED.has(entry.name) || entry.isSymbolicLink()) continue;
      const relative = rel ? `${rel}/${entry.name}` : entry.name;
      const abs = path.join(folder, entry.name);
      if (entry.isDirectory()) go(abs, relative);
      else if ((SOURCE.test(entry.name) || SCHEMA_FILE.test(entry.name)) && ++seen <= MAX_FILES && statSync(abs).size < 2_000_000) visit(relative, () => readFileSync(abs, 'utf8'));
    }
  };
  go(dir, '');
}

const ROUTE = /\b(?:app|router|[A-Za-z]*Router)\.(?:get|post|put|patch|delete)\(\s*['"`/]/g;
const TEST = /\b(?:it|test)(?:\.(?:only|skip|todo|concurrent|each))?\s*\(/g;
const HANDLER = /\bon[A-Z][A-Za-z]*=\{/g;
const TABLE = /\bCREATE\s+TABLE\b/gi;
const MONGOOSE_MODEL = /\bmongoose\s*\.\s*model\s*[<(]/g;
const PRISMA_MODEL = /^\s*model\s+\w+\s*\{/gm;

export function countApp(projectDir: string): AppCounts {
  const counts: AppCounts = { routes: 0, tests: 0, actions: 0, tables: 0 };
  walk(projectDir, (relative, text) => {
    const body = text();
    if (relative.endsWith('.sql')) return void (counts.tables += body.match(TABLE)?.length ?? 0);
    if (relative.endsWith('.prisma')) return void (counts.tables += body.match(PRISMA_MODEL)?.length ?? 0);
    if (isTestFile(relative)) return void (counts.tests += body.match(TEST)?.length ?? 0);
    counts.tables += body.match(MONGOOSE_MODEL)?.length ?? 0;
    counts.routes += body.match(ROUTE)?.length ?? 0;
    if (/\.(tsx|jsx)$/.test(relative)) {
      for (const match of body.match(HANDLER) ?? []) if (!NOT_ACTIONS.has(match.slice(0, -2))) counts.actions++;
    }
  });
  return counts;
}

export interface AccuracyRow {
  what: 'routes' | 'tests' | 'actions' | 'tables';
  appHas: number;
  /** What its adapter found, or null when the adapter has no good output. */
  found: number | null;
  /** found as a percentage of appHas, or null. Can pass 100: the counts are approximate. */
  percent: number | null;
  method: string;
  /** The adapter's status, and its reason when it is not working. */
  adapter: { type: string; status: string; reason?: string };
}

export interface AdapterFacts {
  /** What the Run adapter says the app needs (names only), so the page can ask the person for them. */
  needs?: import('@doppelganger/adapters').Need[];
  routes?: number;
  tests?: number;
  actions?: number;
  tables?: number;
  statuses: { type: string; status: string; reason?: string }[];
}

const ADAPTER = { routes: 'routes', tests: 'tests', actions: 'interactions', tables: 'database-schema' } as const;

export function accuracyReport(projectDir: string, facts: AdapterFacts): AccuracyRow[] {
  const app = countApp(projectDir);
  return (['routes', 'actions', 'tests', 'tables'] as const).flatMap((what) => {
    const type = ADAPTER[what];
    const status = facts.statuses.find((each) => each.type === type) ?? { type, status: 'missing', reason: `the project lists no ${type} adapter` };
    const found = facts[what] ?? null;
    // A kind the app has none of, and no adapter for, is not worth a row.
    if (app[what] === 0 && status.status === 'missing') return [];
    return [{ what, appHas: app[what], found, percent: found === null || app[what] === 0 ? null : Math.round((found / app[what]) * 100), method: METHODS[what], adapter: status }];
  });
}
